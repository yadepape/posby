const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const { Payment, Order, User } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const createPaymentSchema = Joi.object({
  orderId: Joi.string().uuid().required(),
  amount: Joi.number().min(0).required(),
  method: Joi.string().valid('cash', 'card', 'mobile', 'check', 'voucher', 'split').required(),
  tipAmount: Joi.number().min(0).default(0),
  changeAmount: Joi.number().min(0).default(0),
  cardLast4: Joi.string().length(4).optional(),
  cardBrand: Joi.string().optional(),
  transactionId: Joi.string().optional(),
  notes: Joi.string().optional()
});

const updatePaymentSchema = Joi.object({
  status: Joi.string().valid('pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled').optional(),
  failureReason: Joi.string().optional(),
  refundReason: Joi.string().optional(),
  notes: Joi.string().optional()
});

// @desc    Obtenir tous les paiements
// @route   GET /api/payments
// @access  Private (Admin/Manager/Cashier)
const getPayments = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      method,
      orderId,
      startDate,
      endDate,
      minAmount,
      maxAmount
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Filtres
    if (status) where.status = status;
    if (method) where.method = method;
    if (orderId) where.orderId = orderId;

    // Filtre par montant
    if (minAmount || maxAmount) {
      where.amount = {};
      if (minAmount) where.amount[Op.gte] = parseFloat(minAmount);
      if (maxAmount) where.amount[Op.lte] = parseFloat(maxAmount);
    }

    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const { count, rows: payments } = await Payment.findAndCountAll({
      where,
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'orderNumber', 'total']
        },
        {
          model: User,
          as: 'processor',
          attributes: ['id', 'firstName', 'lastName']
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    res.json({
      success: true,
      data: {
        payments,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        }
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir un paiement par ID
// @route   GET /api/payments/:id
// @access  Private
const getPaymentById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await Payment.findByPk(id, {
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'orderNumber', 'total', 'customerName']
        },
        {
          model: User,
          as: 'processor',
          attributes: ['id', 'firstName', 'lastName', 'role']
        }
      ]
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Paiement non trouvé'
      });
    }

    res.json({
      success: true,
      data: { payment }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Créer un nouveau paiement
// @route   POST /api/payments
// @access  Private
const createPayment = async (req, res, next) => {
  try {
    // Validation des données
    const { error, value } = createPaymentSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: 'Données invalides',
        errors: error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message
        }))
      });
    }

    // Vérifier que la commande existe
    const order = await Order.findByPk(value.orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Commande non trouvée'
      });
    }

    // Vérifier que la commande n'est pas déjà payée
    if (order.status === 'paid') {
      return res.status(400).json({
        success: false,
        message: 'Cette commande est déjà payée'
      });
    }

    // Calculer le montant total des paiements existants
    const existingPayments = await Payment.sum('amount', {
      where: {
        orderId: value.orderId,
        status: ['completed', 'processing']
      }
    }) || 0;

    const totalPaid = parseFloat(existingPayments) + parseFloat(value.amount);
    
    if (totalPaid > parseFloat(order.total)) {
      return res.status(400).json({
        success: false,
        message: 'Le montant total des paiements dépasse le total de la commande'
      });
    }

    // Générer un numéro de reçu
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const receiptCount = await Payment.count({
      where: {
        createdAt: {
          [Op.gte]: new Date().setHours(0, 0, 0, 0)
        }
      }
    });
    const receiptNumber = `REC-${today}-${String(receiptCount + 1).padStart(4, '0')}`;

    // Créer le paiement
    const payment = await Payment.create({
      ...value,
      processedBy: req.user.id,
      receiptNumber,
      reference: `PAY-${Date.now()}`,
      status: value.method === 'cash' ? 'completed' : 'processing'
    });

    // Marquer la commande comme payée si le montant total est atteint
    if (totalPaid >= parseFloat(order.total)) {
      await order.update({ status: 'paid' });
    }

    // Recharger avec les relations
    const createdPayment = await Payment.findByPk(payment.id, {
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'orderNumber', 'total']
        },
        {
          model: User,
          as: 'processor',
          attributes: ['id', 'firstName', 'lastName']
        }
      ]
    });

    // Émettre un événement WebSocket
    if (req.app.get('io')) {
      req.app.get('io').emit('paymentProcessed', {
        payment: createdPayment,
        orderId: order.id,
        message: `Paiement de ${value.amount}€ traité pour la commande #${order.orderNumber}`
      });
    }

    res.status(201).json({
      success: true,
      message: 'Paiement créé avec succès',
      data: { payment: createdPayment }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour un paiement
// @route   PUT /api/payments/:id
// @access  Private (Admin/Manager)
const updatePayment = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updatePaymentSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: 'Données invalides',
        errors: error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message
        }))
      });
    }

    const payment = await Payment.findByPk(id);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Paiement non trouvé'
      });
    }

    // Gérer les changements de statut spéciaux
    if (value.status) {
      if (value.status === 'completed') {
        value.processedAt = new Date();
      } else if (value.status === 'failed') {
        value.processedAt = new Date();
      } else if (value.status === 'refunded') {
        value.refundedAt = new Date();
      }
    }

    // Mettre à jour le paiement
    await payment.update(value);

    // Recharger avec les relations
    const updatedPayment = await Payment.findByPk(id, {
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'orderNumber', 'total']
        },
        {
          model: User,
          as: 'processor',
          attributes: ['id', 'firstName', 'lastName']
        }
      ]
    });

    res.json({
      success: true,
      message: 'Paiement mis à jour avec succès',
      data: { payment: updatedPayment }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rembourser un paiement
// @route   POST /api/payments/:id/refund
// @access  Private (Admin/Manager)
const refundPayment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason) {
      return res.status(400).json({
        success: false,
        message: 'Raison du remboursement requise'
      });
    }

    const payment = await Payment.findByPk(id);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Paiement non trouvé'
      });
    }

    if (!payment.canBeRefunded()) {
      return res.status(400).json({
        success: false,
        message: 'Ce paiement ne peut pas être remboursé'
      });
    }

    // Effectuer le remboursement
    await payment.refund(reason);

    res.json({
      success: true,
      message: 'Paiement remboursé avec succès',
      data: { payment }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les statistiques des paiements
// @route   GET /api/payments/stats
// @access  Private (Admin/Manager)
const getPaymentStats = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    
    const where = { status: 'completed' };
    
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    // Statistiques par méthode de paiement
    const paymentsByMethod = await Payment.findAll({
      attributes: [
        'method',
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'count'],
        [require('sequelize').fn('SUM', require('sequelize').col('amount')), 'total']
      ],
      where,
      group: ['method']
    });

    // Total des paiements
    const totalAmount = await Payment.sum('amount', { where }) || 0;
    const totalCount = await Payment.count({ where });

    // Paiements du jour
    const todayStart = new Date().setHours(0, 0, 0, 0);
    const todayAmount = await Payment.sum('amount', {
      where: {
        ...where,
        createdAt: { [Op.gte]: todayStart }
      }
    }) || 0;

    res.json({
      success: true,
      data: {
        totalAmount: parseFloat(totalAmount),
        totalCount,
        todayAmount: parseFloat(todayAmount),
        byMethod: paymentsByMethod.map(p => ({
          method: p.method,
          count: parseInt(p.dataValues.count),
          total: parseFloat(p.dataValues.total || 0)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Générer un reçu PDF
// @route   GET /api/payments/:id/receipt
// @access  Private
const generateReceipt = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await Payment.findByPk(id, {
      include: [
        {
          model: Order,
          as: 'order',
          include: [
            {
              model: require('../models').OrderItem,
              as: 'items',
              include: [
                {
                  model: require('../models').Product,
                  as: 'product',
                  attributes: ['name']
                }
              ]
            }
          ]
        }
      ]
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Paiement non trouvé'
      });
    }

    // Générer le PDF du reçu (implémentation simplifiée)
    const receiptData = payment.generateReceiptData();
    
    res.json({
      success: true,
      message: 'Reçu généré avec succès',
      data: { 
        receipt: receiptData,
        downloadUrl: `/api/payments/${id}/receipt/download`
      }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', authorize('admin', 'manager', 'cashier'), getPayments);
router.get('/stats', authorize('admin', 'manager'), getPaymentStats);
router.get('/:id', getPaymentById);
router.get('/:id/receipt', generateReceipt);
router.post('/', createPayment);
router.put('/:id', authorize('admin', 'manager'), updatePayment);
router.post('/:id/refund', authorize('admin', 'manager'), refundPayment);

module.exports = router;
