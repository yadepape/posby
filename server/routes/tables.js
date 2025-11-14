const express = require('express');
const Joi = require('joi');
const { Table, Order } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const createTableSchema = Joi.object({
  number: Joi.string().required(),
  name: Joi.string().optional(),
  capacity: Joi.number().integer().min(1).max(20).required(),
  location: Joi.string().optional(),
  shape: Joi.string().valid('round', 'square', 'rectangle').default('square'),
  position: Joi.object({
    x: Joi.number().default(0),
    y: Joi.number().default(0)
  }).default({ x: 0, y: 0 }),
  notes: Joi.string().optional()
});

const updateTableSchema = Joi.object({
  number: Joi.string().optional(),
  name: Joi.string().optional(),
  capacity: Joi.number().integer().min(1).max(20).optional(),
  status: Joi.string().valid('available', 'occupied', 'reserved', 'cleaning', 'out_of_order').optional(),
  location: Joi.string().optional(),
  shape: Joi.string().valid('round', 'square', 'rectangle').optional(),
  position: Joi.object({
    x: Joi.number(),
    y: Joi.number()
  }).optional(),
  notes: Joi.string().optional(),
  isActive: Joi.boolean().optional()
});

// @desc    Obtenir toutes les tables
// @route   GET /api/tables
// @access  Private
const getTables = async (req, res, next) => {
  try {
    const { status, location, includeOrders = false } = req.query;
    
    const where = {};
    if (status) where.status = status;
    if (location) where.location = location;

    const include = [];
    if (includeOrders === 'true') {
      include.push({
        model: Order,
        as: 'orders',
        where: {
          status: ['pending', 'confirmed', 'preparing', 'ready']
        },
        required: false
      });
    }

    const tables = await Table.findAll({
      where,
      include,
      order: [['number', 'ASC']]
    });

    res.json({
      success: true,
      data: { tables }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir une table par ID
// @route   GET /api/tables/:id
// @access  Private
const getTableById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const table = await Table.findByPk(id, {
      include: [
        {
          model: Order,
          as: 'orders',
          where: {
            status: ['pending', 'confirmed', 'preparing', 'ready', 'served']
          },
          required: false,
          limit: 10,
          order: [['createdAt', 'DESC']]
        }
      ]
    });

    if (!table) {
      return res.status(404).json({
        success: false,
        message: 'Table non trouvée'
      });
    }

    res.json({
      success: true,
      data: { table }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Créer une nouvelle table
// @route   POST /api/tables
// @access  Private (Admin/Manager)
const createTable = async (req, res, next) => {
  try {
    // Validation des données
    const { error, value } = createTableSchema.validate(req.body);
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

    // Vérifier l'unicité du numéro de table
    const existingTable = await Table.findOne({ where: { number: value.number } });
    if (existingTable) {
      return res.status(409).json({
        success: false,
        message: 'Une table avec ce numéro existe déjà'
      });
    }

    // Créer la table
    const table = await Table.create(value);

    res.status(201).json({
      success: true,
      message: 'Table créée avec succès',
      data: { table }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour une table
// @route   PUT /api/tables/:id
// @access  Private (Admin/Manager)
const updateTable = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updateTableSchema.validate(req.body);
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

    const table = await Table.findByPk(id);
    if (!table) {
      return res.status(404).json({
        success: false,
        message: 'Table non trouvée'
      });
    }

    // Vérifier l'unicité du numéro si modifié
    if (value.number && value.number !== table.number) {
      const existingTable = await Table.findOne({ 
        where: { 
          number: value.number,
          id: { [require('sequelize').Op.ne]: id }
        } 
      });
      if (existingTable) {
        return res.status(409).json({
          success: false,
          message: 'Une table avec ce numéro existe déjà'
        });
      }
    }

    // Mettre à jour la table
    await table.update(value);

    // Émettre un événement WebSocket si le statut change
    if (value.status && req.app.get('io')) {
      req.app.get('io').emit('tableStatusChanged', {
        id: table.id,
        number: table.number,
        status: value.status,
        timestamp: new Date()
      });
    }

    res.json({
      success: true,
      message: 'Table mise à jour avec succès',
      data: { table }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Supprimer une table
// @route   DELETE /api/tables/:id
// @access  Private (Admin)
const deleteTable = async (req, res, next) => {
  try {
    const { id } = req.params;

    const table = await Table.findByPk(id);
    if (!table) {
      return res.status(404).json({
        success: false,
        message: 'Table non trouvée'
      });
    }

    // Vérifier s'il y a des commandes actives
    const activeOrders = await Order.count({
      where: {
        tableId: id,
        status: ['pending', 'confirmed', 'preparing', 'ready']
      }
    });

    if (activeOrders > 0) {
      return res.status(400).json({
        success: false,
        message: 'Impossible de supprimer cette table car elle a des commandes en cours'
      });
    }

    // Désactiver la table au lieu de la supprimer
    await table.update({ isActive: false, status: 'out_of_order' });

    res.json({
      success: true,
      message: 'Table désactivée avec succès'
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir le statut de toutes les tables
// @route   GET /api/tables/status
// @access  Private
const getTablesStatus = async (req, res, next) => {
  try {
    const tables = await Table.findAll({
      where: { isActive: true },
      attributes: ['id', 'number', 'name', 'capacity', 'status', 'location'],
      include: [
        {
          model: Order,
          as: 'orders',
          where: {
            status: ['pending', 'confirmed', 'preparing', 'ready']
          },
          required: false,
          attributes: ['id', 'orderNumber', 'status', 'createdAt', 'estimatedTime']
        }
      ],
      order: [['number', 'ASC']]
    });

    // Calculer les statistiques
    const stats = {
      total: tables.length,
      available: tables.filter(t => t.status === 'available').length,
      occupied: tables.filter(t => t.status === 'occupied').length,
      reserved: tables.filter(t => t.status === 'reserved').length,
      cleaning: tables.filter(t => t.status === 'cleaning').length,
      outOfOrder: tables.filter(t => t.status === 'out_of_order').length
    };

    res.json({
      success: true,
      data: { 
        tables,
        stats
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Changer le statut d'une table
// @route   PATCH /api/tables/:id/status
// @access  Private
const updateTableStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !['available', 'occupied', 'reserved', 'cleaning', 'out_of_order'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Statut invalide'
      });
    }

    const table = await Table.findByPk(id);
    if (!table) {
      return res.status(404).json({
        success: false,
        message: 'Table non trouvée'
      });
    }

    const oldStatus = table.status;
    await table.update({ status });

    // Émettre un événement WebSocket
    if (req.app.get('io')) {
      req.app.get('io').emit('tableStatusChanged', {
        id: table.id,
        number: table.number,
        oldStatus,
        newStatus: status,
        updatedBy: {
          id: req.user.id,
          name: req.user.getFullName(),
          role: req.user.role
        },
        timestamp: new Date()
      });
    }

    res.json({
      success: true,
      message: 'Statut de la table mis à jour',
      data: { 
        table: {
          id: table.id,
          number: table.number,
          status: table.status
        }
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir la commande actuelle d'une table
// @route   GET /api/tables/:id/current-order
// @access  Private
const getCurrentOrder = async (req, res, next) => {
  try {
    const { id } = req.params;

    const table = await Table.findByPk(id);
    if (!table) {
      return res.status(404).json({
        success: false,
        message: 'Table non trouvée'
      });
    }

    const currentOrder = await table.getCurrentOrder();

    res.json({
      success: true,
      data: { 
        order: currentOrder,
        hasCurrentOrder: !!currentOrder
      }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', getTables);
router.get('/status', getTablesStatus);
router.get('/:id', getTableById);
router.get('/:id/current-order', getCurrentOrder);
router.post('/', authorize('admin', 'manager'), createTable);
router.put('/:id', authorize('admin', 'manager'), updateTable);
router.patch('/:id/status', updateTableStatus);
router.delete('/:id', authorize('admin'), deleteTable);

module.exports = router;
