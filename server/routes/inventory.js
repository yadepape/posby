const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const { Inventory, Product } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const updateInventorySchema = Joi.object({
  quantity: Joi.number().integer().min(0).optional(),
  minQuantity: Joi.number().integer().min(0).optional(),
  maxQuantity: Joi.number().integer().min(0).optional(),
  unit: Joi.string().optional(),
  location: Joi.string().optional(),
  supplier: Joi.string().optional(),
  supplierCode: Joi.string().optional(),
  cost: Joi.number().min(0).optional(),
  expirationDate: Joi.date().optional(),
  batchNumber: Joi.string().optional(),
  notes: Joi.string().optional()
});

const adjustStockSchema = Joi.object({
  quantity: Joi.number().integer().required(),
  reason: Joi.string().required(),
  cost: Joi.number().min(0).optional()
});

// @desc    Obtenir tout l'inventaire
// @route   GET /api/inventory
// @access  Private (Admin/Manager)
const getInventory = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      location,
      supplier,
      lowStock = false,
      expiringSoon = false,
      search
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Filtres
    if (location) where.location = location;
    if (supplier) where.supplier = supplier;

    // Filtre stock faible
    if (lowStock === 'true') {
      where[Op.and] = [
        require('sequelize').where(
          require('sequelize').col('quantity'),
          Op.lte,
          require('sequelize').col('minQuantity')
        )
      ];
    }

    // Filtre expiration proche
    if (expiringSoon === 'true') {
      const sevenDaysFromNow = new Date();
      sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);
      
      where.expirationDate = {
        [Op.between]: [new Date(), sevenDaysFromNow]
      };
    }

    const include = [
      {
        model: Product,
        as: 'product',
        attributes: ['id', 'name', 'sku', 'image'],
        where: search ? {
          [Op.or]: [
            { name: { [Op.iLike]: `%${search}%` } },
            { sku: { [Op.iLike]: `%${search}%` } }
          ]
        } : undefined
      }
    ];

    const { count, rows: inventory } = await Inventory.findAndCountAll({
      where,
      include,
      order: [['updatedAt', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    // Ajouter les statuts calculés
    const inventoryWithStatus = inventory.map(item => ({
      ...item.toJSON(),
      status: item.getStockStatus(),
      statusText: item.getStockStatusText(),
      daysUntilExpiration: item.getDaysUntilExpiration(),
      estimatedDaysRemaining: item.getEstimatedDaysRemaining()
    }));

    res.json({
      success: true,
      data: {
        inventory: inventoryWithStatus,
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

// @desc    Obtenir un item d'inventaire par ID
// @route   GET /api/inventory/:id
// @access  Private (Admin/Manager)
const getInventoryById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const inventory = await Inventory.findByPk(id, {
      include: [
        {
          model: Product,
          as: 'product'
        }
      ]
    });

    if (!inventory) {
      return res.status(404).json({
        success: false,
        message: 'Item d\'inventaire non trouvé'
      });
    }

    const inventoryWithStatus = {
      ...inventory.toJSON(),
      status: inventory.getStockStatus(),
      statusText: inventory.getStockStatusText(),
      daysUntilExpiration: inventory.getDaysUntilExpiration(),
      estimatedDaysRemaining: inventory.getEstimatedDaysRemaining()
    };

    res.json({
      success: true,
      data: { inventory: inventoryWithStatus }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour un item d'inventaire
// @route   PUT /api/inventory/:id
// @access  Private (Admin/Manager)
const updateInventory = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updateInventorySchema.validate(req.body);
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

    const inventory = await Inventory.findByPk(id);
    if (!inventory) {
      return res.status(404).json({
        success: false,
        message: 'Item d\'inventaire non trouvé'
      });
    }

    // Mettre à jour l'inventaire
    await inventory.update(value);

    // Recharger avec les relations
    const updatedInventory = await Inventory.findByPk(id, {
      include: [
        {
          model: Product,
          as: 'product'
        }
      ]
    });

    // Vérifier les alertes
    if (updatedInventory.isLowStock() && req.app.get('io')) {
      req.app.get('io').emit('lowStockAlert', {
        productId: updatedInventory.productId,
        productName: updatedInventory.product.name,
        quantity: updatedInventory.quantity,
        minQuantity: updatedInventory.minQuantity,
        message: `Stock faible: ${updatedInventory.product.name} (${updatedInventory.quantity} restant)`
      });
    }

    res.json({
      success: true,
      message: 'Inventaire mis à jour avec succès',
      data: { inventory: updatedInventory }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Ajuster le stock (ajouter ou retirer)
// @route   POST /api/inventory/:id/adjust
// @access  Private (Admin/Manager)
const adjustStock = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = adjustStockSchema.validate(req.body);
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

    const inventory = await Inventory.findByPk(id, {
      include: [
        {
          model: Product,
          as: 'product'
        }
      ]
    });

    if (!inventory) {
      return res.status(404).json({
        success: false,
        message: 'Item d\'inventaire non trouvé'
      });
    }

    const { quantity, reason, cost } = value;
    const oldQuantity = inventory.quantity;

    try {
      if (quantity > 0) {
        // Ajouter du stock
        await inventory.addStock(quantity, cost);
      } else {
        // Retirer du stock
        await inventory.removeStock(Math.abs(quantity));
      }

      // Log de l'ajustement (vous pourriez créer une table d'historique)
      console.log(`Stock ajusté pour ${inventory.product.name}: ${oldQuantity} -> ${inventory.quantity} (${reason})`);

      res.json({
        success: true,
        message: 'Stock ajusté avec succès',
        data: { 
          inventory,
          adjustment: {
            oldQuantity,
            newQuantity: inventory.quantity,
            change: quantity,
            reason
          }
        }
      });

    } catch (adjustmentError) {
      return res.status(400).json({
        success: false,
        message: adjustmentError.message
      });
    }

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les alertes de stock
// @route   GET /api/inventory/alerts
// @access  Private (Admin/Manager)
const getStockAlerts = async (req, res, next) => {
  try {
    // Stock faible
    const lowStockItems = await Inventory.findAll({
      where: {
        [Op.and]: [
          require('sequelize').where(
            require('sequelize').col('quantity'),
            Op.lte,
            require('sequelize').col('minQuantity')
          )
        ]
      },
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'image']
        }
      ]
    });

    // Produits expirant bientôt
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);
    
    const expiringSoonItems = await Inventory.findAll({
      where: {
        expirationDate: {
          [Op.between]: [new Date(), sevenDaysFromNow]
        }
      },
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'image']
        }
      ]
    });

    // Produits expirés
    const expiredItems = await Inventory.findAll({
      where: {
        expirationDate: {
          [Op.lt]: new Date()
        }
      },
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'image']
        }
      ]
    });

    res.json({
      success: true,
      data: {
        lowStock: lowStockItems.map(item => ({
          ...item.toJSON(),
          status: item.getStockStatus(),
          statusText: item.getStockStatusText()
        })),
        expiringSoon: expiringSoonItems.map(item => ({
          ...item.toJSON(),
          daysUntilExpiration: item.getDaysUntilExpiration()
        })),
        expired: expiredItems.map(item => ({
          ...item.toJSON(),
          daysUntilExpiration: item.getDaysUntilExpiration()
        })),
        summary: {
          lowStockCount: lowStockItems.length,
          expiringSoonCount: expiringSoonItems.length,
          expiredCount: expiredItems.length
        }
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les statistiques d'inventaire
// @route   GET /api/inventory/stats
// @access  Private (Admin/Manager)
const getInventoryStats = async (req, res, next) => {
  try {
    const totalItems = await Inventory.count();
    const totalValue = await Inventory.sum('totalValue') || 0;
    
    const lowStockCount = await Inventory.count({
      where: {
        [Op.and]: [
          require('sequelize').where(
            require('sequelize').col('quantity'),
            Op.lte,
            require('sequelize').col('minQuantity')
          )
        ]
      }
    });

    const outOfStockCount = await Inventory.count({
      where: { quantity: 0 }
    });

    // Statistiques par fournisseur
    const supplierStats = await Inventory.findAll({
      attributes: [
        'supplier',
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'count'],
        [require('sequelize').fn('SUM', require('sequelize').col('totalValue')), 'totalValue']
      ],
      where: {
        supplier: { [Op.ne]: null }
      },
      group: ['supplier']
    });

    res.json({
      success: true,
      data: {
        totalItems,
        totalValue: parseFloat(totalValue),
        lowStockCount,
        outOfStockCount,
        supplierStats: supplierStats.map(stat => ({
          supplier: stat.supplier,
          count: parseInt(stat.dataValues.count),
          totalValue: parseFloat(stat.dataValues.totalValue || 0)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir l'historique des mouvements de stock
// @route   GET /api/inventory/:id/history
// @access  Private (Admin/Manager)
const getStockHistory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { page = 1, limit = 20 } = req.query;

    // Cette fonctionnalité nécessiterait une table d'historique des mouvements
    // Pour l'instant, on retourne un placeholder
    res.json({
      success: true,
      message: 'Fonctionnalité d\'historique à implémenter',
      data: {
        history: [],
        pagination: {
          currentPage: parseInt(page),
          totalPages: 0,
          totalItems: 0,
          itemsPerPage: parseInt(limit)
        }
      }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', authorize('admin', 'manager'), getInventory);
router.get('/alerts', authorize('admin', 'manager'), getStockAlerts);
router.get('/stats', authorize('admin', 'manager'), getInventoryStats);
router.get('/:id', authorize('admin', 'manager'), getInventoryById);
router.get('/:id/history', authorize('admin', 'manager'), getStockHistory);
router.put('/:id', authorize('admin', 'manager'), updateInventory);
router.post('/:id/adjust', authorize('admin', 'manager'), adjustStock);

module.exports = router;
