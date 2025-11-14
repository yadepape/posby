const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const { Product, Category, Inventory } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const createProductSchema = Joi.object({
  name: Joi.string().min(2).max(200).required(),
  description: Joi.string().optional(),
  price: Joi.number().min(0).required(),
  cost: Joi.number().min(0).optional(),
  categoryId: Joi.string().uuid().required(),
  image: Joi.string().optional(),
  sku: Joi.string().optional(),
  barcode: Joi.string().optional(),
  preparationTime: Joi.number().integer().min(0).default(0),
  calories: Joi.number().integer().min(0).optional(),
  allergens: Joi.array().items(Joi.string()).optional(),
  ingredients: Joi.array().items(Joi.string()).optional(),
  variants: Joi.array().optional(),
  tags: Joi.array().items(Joi.string()).optional(),
  isActive: Joi.boolean().default(true),
  isAvailable: Joi.boolean().default(true)
});

const updateProductSchema = Joi.object({
  name: Joi.string().min(2).max(200).optional(),
  description: Joi.string().optional(),
  price: Joi.number().min(0).optional(),
  cost: Joi.number().min(0).optional(),
  categoryId: Joi.string().uuid().optional(),
  image: Joi.string().optional(),
  sku: Joi.string().optional(),
  barcode: Joi.string().optional(),
  preparationTime: Joi.number().integer().min(0).optional(),
  calories: Joi.number().integer().min(0).optional(),
  allergens: Joi.array().items(Joi.string()).optional(),
  ingredients: Joi.array().items(Joi.string()).optional(),
  variants: Joi.array().optional(),
  tags: Joi.array().items(Joi.string()).optional(),
  isActive: Joi.boolean().optional(),
  isAvailable: Joi.boolean().optional(),
  sortOrder: Joi.number().integer().optional()
});

// @desc    Obtenir tous les produits
// @route   GET /api/products
// @access  Private
const getProducts = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      categoryId,
      isActive,
      isAvailable,
      search,
      sortBy = 'name',
      sortOrder = 'ASC',
      includeInventory = false
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Filtres
    if (categoryId) where.categoryId = categoryId;
    if (isActive !== undefined) where.isActive = isActive === 'true';
    if (isAvailable !== undefined) where.isAvailable = isAvailable === 'true';

    // Recherche
    if (search) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { description: { [Op.iLike]: `%${search}%` } },
        { sku: { [Op.iLike]: `%${search}%` } }
      ];
    }

    const include = [
      {
        model: Category,
        as: 'category',
        attributes: ['id', 'name', 'color']
      }
    ];

    if (includeInventory === 'true') {
      include.push({
        model: Inventory,
        as: 'inventory',
        required: false
      });
    }

    const { count, rows: products } = await Product.findAndCountAll({
      where,
      include,
      order: [[sortBy, sortOrder.toUpperCase()]],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    res.json({
      success: true,
      data: {
        products,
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

// @desc    Obtenir un produit par ID
// @route   GET /api/products/:id
// @access  Private
const getProductById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const product = await Product.findByPk(id, {
      include: [
        {
          model: Category,
          as: 'category'
        },
        {
          model: Inventory,
          as: 'inventory',
          required: false
        }
      ]
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produit non trouvé'
      });
    }

    res.json({
      success: true,
      data: { product }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Créer un nouveau produit
// @route   POST /api/products
// @access  Private (Admin/Manager)
const createProduct = async (req, res, next) => {
  try {
    // Validation des données
    const { error, value } = createProductSchema.validate(req.body);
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

    // Vérifier que la catégorie existe
    const category = await Category.findByPk(value.categoryId);
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Catégorie non trouvée'
      });
    }

    // Vérifier l'unicité du SKU si fourni
    if (value.sku) {
      const existingProduct = await Product.findOne({ where: { sku: value.sku } });
      if (existingProduct) {
        return res.status(409).json({
          success: false,
          message: 'Un produit avec ce SKU existe déjà'
        });
      }
    }

    // Créer le produit
    const product = await Product.create(value);

    // Créer l'entrée d'inventaire par défaut
    await Inventory.create({
      productId: product.id,
      quantity: 0,
      minQuantity: 5,
      unit: 'pièce'
    });

    // Recharger avec les relations
    const createdProduct = await Product.findByPk(product.id, {
      include: [
        {
          model: Category,
          as: 'category'
        },
        {
          model: Inventory,
          as: 'inventory'
        }
      ]
    });

    res.status(201).json({
      success: true,
      message: 'Produit créé avec succès',
      data: { product: createdProduct }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour un produit
// @route   PUT /api/products/:id
// @access  Private (Admin/Manager)
const updateProduct = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updateProductSchema.validate(req.body);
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

    const product = await Product.findByPk(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produit non trouvé'
      });
    }

    // Vérifier la catégorie si elle est modifiée
    if (value.categoryId && value.categoryId !== product.categoryId) {
      const category = await Category.findByPk(value.categoryId);
      if (!category) {
        return res.status(404).json({
          success: false,
          message: 'Catégorie non trouvée'
        });
      }
    }

    // Vérifier l'unicité du SKU si modifié
    if (value.sku && value.sku !== product.sku) {
      const existingProduct = await Product.findOne({ 
        where: { 
          sku: value.sku,
          id: { [Op.ne]: id }
        } 
      });
      if (existingProduct) {
        return res.status(409).json({
          success: false,
          message: 'Un produit avec ce SKU existe déjà'
        });
      }
    }

    // Mettre à jour le produit
    await product.update(value);

    // Recharger avec les relations
    const updatedProduct = await Product.findByPk(id, {
      include: [
        {
          model: Category,
          as: 'category'
        },
        {
          model: Inventory,
          as: 'inventory'
        }
      ]
    });

    res.json({
      success: true,
      message: 'Produit mis à jour avec succès',
      data: { product: updatedProduct }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Supprimer un produit
// @route   DELETE /api/products/:id
// @access  Private (Admin)
const deleteProduct = async (req, res, next) => {
  try {
    const { id } = req.params;

    const product = await Product.findByPk(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produit non trouvé'
      });
    }

    // Vérifier s'il y a des commandes en cours avec ce produit
    const { OrderItem } = require('../models');
    const activeOrderItems = await OrderItem.count({
      where: {
        productId: id,
        status: ['pending', 'confirmed', 'preparing']
      }
    });

    if (activeOrderItems > 0) {
      return res.status(400).json({
        success: false,
        message: 'Impossible de supprimer ce produit car il est utilisé dans des commandes en cours'
      });
    }

    // Supprimer le produit (soft delete en désactivant)
    await product.update({ isActive: false, isAvailable: false });

    res.json({
      success: true,
      message: 'Produit désactivé avec succès'
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les produits par catégorie
// @route   GET /api/products/category/:categoryId
// @access  Private
const getProductsByCategory = async (req, res, next) => {
  try {
    const { categoryId } = req.params;
    const { includeUnavailable = false } = req.query;

    const where = { 
      categoryId,
      isActive: true
    };

    if (includeUnavailable !== 'true') {
      where.isAvailable = true;
    }

    const products = await Product.findAll({
      where,
      include: [
        {
          model: Inventory,
          as: 'inventory',
          required: false
        }
      ],
      order: [['sortOrder', 'ASC'], ['name', 'ASC']]
    });

    res.json({
      success: true,
      data: { products }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rechercher des produits
// @route   GET /api/products/search
// @access  Private
const searchProducts = async (req, res, next) => {
  try {
    const { q, limit = 10 } = req.query;

    if (!q || q.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'La recherche doit contenir au moins 2 caractères'
      });
    }

    const products = await Product.findAll({
      where: {
        [Op.and]: [
          { isActive: true },
          {
            [Op.or]: [
              { name: { [Op.iLike]: `%${q}%` } },
              { description: { [Op.iLike]: `%${q}%` } },
              { sku: { [Op.iLike]: `%${q}%` } }
            ]
          }
        ]
      },
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'color']
        }
      ],
      limit: parseInt(limit),
      order: [['name', 'ASC']]
    });

    res.json({
      success: true,
      data: { products }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les produits populaires
// @route   GET /api/products/popular
// @access  Private
const getPopularProducts = async (req, res, next) => {
  try {
    const { limit = 10, days = 30 } = req.query;
    const { OrderItem } = require('../models');

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));

    const popularProducts = await Product.findAll({
      attributes: [
        'id', 'name', 'price', 'image',
        [require('sequelize').fn('COUNT', require('sequelize').col('orderItems.id')), 'orderCount'],
        [require('sequelize').fn('SUM', require('sequelize').col('orderItems.quantity')), 'totalQuantity']
      ],
      include: [
        {
          model: OrderItem,
          as: 'orderItems',
          attributes: [],
          where: {
            createdAt: {
              [Op.gte]: startDate
            }
          }
        },
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'color']
        }
      ],
      where: {
        isActive: true
      },
      group: ['Product.id', 'category.id'],
      order: [[require('sequelize').literal('orderCount'), 'DESC']],
      limit: parseInt(limit)
    });

    res.json({
      success: true,
      data: { products: popularProducts }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', getProducts);
router.get('/search', searchProducts);
router.get('/popular', getPopularProducts);
router.get('/category/:categoryId', getProductsByCategory);
router.get('/:id', getProductById);
router.post('/', authorize('admin', 'manager'), createProduct);
router.put('/:id', authorize('admin', 'manager'), updateProduct);
router.delete('/:id', authorize('admin'), deleteProduct);

module.exports = router;
