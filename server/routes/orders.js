const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const { Order, OrderItem, Product, Table, User, Payment } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const createOrderSchema = Joi.object({
  tableId: Joi.string().uuid().optional(),
  type: Joi.string().valid('dine_in', 'takeaway', 'delivery').default('dine_in'),
  customerName: Joi.string().optional(),
  customerPhone: Joi.string().optional(),
  customerEmail: Joi.string().email().optional(),
  notes: Joi.string().optional(),
  priority: Joi.string().valid('low', 'normal', 'high', 'urgent').default('normal'),
  scheduledFor: Joi.date().optional(),
  deliveryAddress: Joi.object().optional(),
  items: Joi.array().items(
    Joi.object({
      productId: Joi.string().uuid().required(),
      quantity: Joi.number().integer().min(1).required(),
      price: Joi.number().min(0).optional(),
      notes: Joi.string().optional(),
      modifications: Joi.array().items(Joi.string()).optional(),
      variants: Joi.object().optional()
    })
  ).min(1).required()
});

const updateOrderSchema = Joi.object({
  status: Joi.string().valid('pending', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'cancelled').optional(),
  notes: Joi.string().optional(),
  priority: Joi.string().valid('low', 'normal', 'high', 'urgent').optional(),
  estimatedTime: Joi.number().integer().min(0).optional(),
  cancellationReason: Joi.string().optional()
});

const addItemSchema = Joi.object({
  productId: Joi.string().uuid().required(),
  quantity: Joi.number().integer().min(1).required(),
  price: Joi.number().min(0).optional(),
  notes: Joi.string().optional(),
  modifications: Joi.array().items(Joi.string()).optional(),
  variants: Joi.object().optional()
});

// @desc    Obtenir toutes les commandes
// @route   GET /api/orders
// @access  Private
const getOrders = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      type,
      tableId,
      waiterId,
      startDate,
      endDate,
      priority,
      search
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Filtres
    if (status) where.status = status;
    if (type) where.type = type;
    if (tableId) where.tableId = tableId;
    if (waiterId) where.waiterId = waiterId;
    if (priority) where.priority = priority;

    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    // Recherche
    if (search) {
      where[Op.or] = [
        { orderNumber: { [Op.iLike]: `%${search}%` } },
        { customerName: { [Op.iLike]: `%${search}%` } },
        { customerPhone: { [Op.iLike]: `%${search}%` } }
      ];
    }

    const { count, rows: orders } = await Order.findAndCountAll({
      where,
      include: [
        {
          model: OrderItem,
          as: 'items',
          include: [
            {
              model: Product,
              as: 'product',
              attributes: ['id', 'name', 'image']
            }
          ]
        },
        {
          model: Table,
          as: 'table',
          attributes: ['id', 'number', 'name']
        },
        {
          model: User,
          as: 'waiter',
          attributes: ['id', 'firstName', 'lastName']
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    // Calculer les totaux pour chaque commande
    orders.forEach(order => {
      order.calculateTotals();
    });

    res.json({
      success: true,
      data: {
        orders,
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

// @desc    Obtenir une commande par ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const order = await Order.findByPk(id, {
      include: [
        {
          model: OrderItem,
          as: 'items',
          include: [
            {
              model: Product,
              as: 'product'
            }
          ]
        },
        {
          model: Table,
          as: 'table'
        },
        {
          model: User,
          as: 'waiter',
          attributes: ['id', 'firstName', 'lastName', 'email']
        },
        {
          model: Payment,
          as: 'payments'
        }
      ]
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Commande non trouvée'
      });
    }

    // Calculer les totaux
    order.calculateTotals();

    res.json({
      success: true,
      data: { order }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Créer une nouvelle commande
// @route   POST /api/orders
// @access  Private
const createOrder = async (req, res, next) => {
  try {
    // Validation des données
    const { error, value } = createOrderSchema.validate(req.body);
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

    const { items, ...orderData } = value;
    
    // Ajouter l'ID du serveur
    orderData.waiterId = req.user.id;

    // Vérifier que la table existe et est disponible (si spécifiée)
    if (orderData.tableId) {
      const table = await Table.findByPk(orderData.tableId);
      if (!table) {
        return res.status(404).json({
          success: false,
          message: 'Table non trouvée'
        });
      }
    }

    // Vérifier que tous les produits existent
    const productIds = items.map(item => item.productId);
    const products = await Product.findAll({
      where: { id: productIds, isActive: true, isAvailable: true }
    });

    if (products.length !== productIds.length) {
      return res.status(400).json({
        success: false,
        message: 'Un ou plusieurs produits sont indisponibles'
      });
    }

    // Créer la commande
    const order = await Order.create(orderData);

    // Créer les items de commande
    const orderItems = [];
    let estimatedTime = 0;

    for (const itemData of items) {
      const product = products.find(p => p.id === itemData.productId);
      
      const orderItem = await OrderItem.create({
        orderId: order.id,
        productId: itemData.productId,
        quantity: itemData.quantity,
        price: itemData.price || product.price,
        originalPrice: product.price,
        notes: itemData.notes,
        modifications: itemData.modifications || [],
        variants: itemData.variants || {},
        preparationTime: product.preparationTime
      });

      orderItems.push(orderItem);
      estimatedTime += (product.preparationTime || 0) * itemData.quantity;
    }

    // Mettre à jour le temps estimé de la commande
    order.estimatedTime = Math.max(estimatedTime, 5); // Minimum 5 minutes
    await order.save();

    // Calculer les totaux
    const subtotal = orderItems.reduce((sum, item) => {
      return sum + (parseFloat(item.price) * item.quantity);
    }, 0);

    const taxRate = 0.20; // 20% TVA
    const taxAmount = subtotal * taxRate;
    const total = subtotal + taxAmount;

    order.subtotal = subtotal;
    order.taxAmount = taxAmount;
    order.total = total;
    await order.save();

    // Recharger la commande avec toutes les relations
    const createdOrder = await Order.findByPk(order.id, {
      include: [
        {
          model: OrderItem,
          as: 'items',
          include: [
            {
              model: Product,
              as: 'product',
              attributes: ['id', 'name', 'image']
            }
          ]
        },
        {
          model: Table,
          as: 'table',
          attributes: ['id', 'number', 'name']
        },
        {
          model: User,
          as: 'waiter',
          attributes: ['id', 'firstName', 'lastName']
        }
      ]
    });

    // Émettre un événement WebSocket pour notifier les autres utilisateurs
    req.app.get('io').emit('orderCreated', {
      order: createdOrder,
      message: `Nouvelle commande #${createdOrder.orderNumber}`
    });

    res.status(201).json({
      success: true,
      message: 'Commande créée avec succès',
      data: { order: createdOrder }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour une commande
// @route   PUT /api/orders/:id
// @access  Private
const updateOrder = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updateOrderSchema.validate(req.body);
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

    const order = await Order.findByPk(id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Commande non trouvée'
      });
    }

    // Vérifier les permissions
    if (req.user.role === 'waiter' && order.waiterId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Vous ne pouvez modifier que vos propres commandes'
      });
    }

    // Gérer les changements de statut spéciaux
    if (value.status) {
      if (value.status === 'cancelled') {
        order.cancelledAt = new Date();
        order.cancellationReason = value.cancellationReason || 'Annulée par l\'utilisateur';
      } else if (value.status === 'served') {
        order.completedAt = new Date();
      }
    }

    // Mettre à jour la commande
    await order.update(value);

    // Recharger avec les relations
    const updatedOrder = await Order.findByPk(id, {
      include: [
        {
          model: OrderItem,
          as: 'items',
          include: [
            {
              model: Product,
              as: 'product',
              attributes: ['id', 'name', 'image']
            }
          ]
        },
        {
          model: Table,
          as: 'table',
          attributes: ['id', 'number', 'name']
        },
        {
          model: User,
          as: 'waiter',
          attributes: ['id', 'firstName', 'lastName']
        }
      ]
    });

    // Émettre un événement WebSocket
    req.app.get('io').emit('orderUpdated', {
      order: updatedOrder,
      message: `Commande #${updatedOrder.orderNumber} mise à jour`
    });

    res.json({
      success: true,
      message: 'Commande mise à jour avec succès',
      data: { order: updatedOrder }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Ajouter un item à une commande
// @route   POST /api/orders/:id/items
// @access  Private
const addOrderItem = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = addItemSchema.validate(req.body);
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

    const order = await Order.findByPk(id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Commande non trouvée'
      });
    }

    // Vérifier que la commande peut être modifiée
    if (!order.canBeModified()) {
      return res.status(400).json({
        success: false,
        message: 'Cette commande ne peut plus être modifiée'
      });
    }

    // Vérifier que le produit existe
    const product = await Product.findByPk(value.productId);
    if (!product || !product.isActive || !product.isAvailable) {
      return res.status(404).json({
        success: false,
        message: 'Produit non disponible'
      });
    }

    // Créer l'item
    const orderItem = await OrderItem.create({
      orderId: order.id,
      productId: value.productId,
      quantity: value.quantity,
      price: value.price || product.price,
      originalPrice: product.price,
      notes: value.notes,
      modifications: value.modifications || [],
      variants: value.variants || {},
      preparationTime: product.preparationTime
    });

    // Recalculer les totaux de la commande
    const items = await OrderItem.findAll({ where: { orderId: order.id } });
    const subtotal = items.reduce((sum, item) => {
      return sum + (parseFloat(item.price) * item.quantity);
    }, 0);

    const taxRate = 0.20;
    const taxAmount = subtotal * taxRate;
    const total = subtotal + taxAmount;

    await order.update({
      subtotal,
      taxAmount,
      total
    });

    // Recharger l'item avec le produit
    const createdItem = await OrderItem.findByPk(orderItem.id, {
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'image']
        }
      ]
    });

    res.status(201).json({
      success: true,
      message: 'Item ajouté à la commande',
      data: { orderItem: createdItem }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Supprimer un item d'une commande
// @route   DELETE /api/orders/:id/items/:itemId
// @access  Private
const removeOrderItem = async (req, res, next) => {
  try {
    const { id, itemId } = req.params;

    const order = await Order.findByPk(id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Commande non trouvée'
      });
    }

    const orderItem = await OrderItem.findOne({
      where: { id: itemId, orderId: id }
    });

    if (!orderItem) {
      return res.status(404).json({
        success: false,
        message: 'Item non trouvé'
      });
    }

    // Vérifier que l'item peut être supprimé
    if (!orderItem.canBeCancelled()) {
      return res.status(400).json({
        success: false,
        message: 'Cet item ne peut plus être supprimé'
      });
    }

    await orderItem.destroy();

    // Recalculer les totaux
    const remainingItems = await OrderItem.findAll({ where: { orderId: order.id } });
    
    if (remainingItems.length === 0) {
      // Si plus d'items, annuler la commande
      await order.update({
        status: 'cancelled',
        cancelledAt: new Date(),
        cancellationReason: 'Tous les items ont été supprimés'
      });
    } else {
      const subtotal = remainingItems.reduce((sum, item) => {
        return sum + (parseFloat(item.price) * item.quantity);
      }, 0);

      const taxRate = 0.20;
      const taxAmount = subtotal * taxRate;
      const total = subtotal + taxAmount;

      await order.update({
        subtotal,
        taxAmount,
        total
      });
    }

    res.json({
      success: true,
      message: 'Item supprimé de la commande'
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les commandes en cours pour la cuisine
// @route   GET /api/orders/kitchen
// @access  Private (Chef)
const getKitchenOrders = async (req, res, next) => {
  try {
    const orders = await Order.findAll({
      where: {
        status: ['confirmed', 'preparing']
      },
      include: [
        {
          model: OrderItem,
          as: 'items',
          where: {
            status: ['confirmed', 'preparing']
          },
          include: [
            {
              model: Product,
              as: 'product',
              attributes: ['id', 'name', 'preparationTime']
            }
          ]
        },
        {
          model: Table,
          as: 'table',
          attributes: ['id', 'number', 'name']
        }
      ],
      order: [
        ['priority', 'DESC'],
        ['createdAt', 'ASC']
      ]
    });

    res.json({
      success: true,
      data: { orders }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', getOrders);
router.get('/kitchen', authorize('chef', 'admin', 'manager'), getKitchenOrders);
router.get('/:id', getOrderById);
router.post('/', createOrder);
router.put('/:id', updateOrder);
router.post('/:id/items', addOrderItem);
router.delete('/:id/items/:itemId', removeOrderItem);

module.exports = router;
