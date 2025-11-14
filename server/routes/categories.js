const express = require('express');
const Joi = require('joi');
const { Category, Product } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const createCategorySchema = Joi.object({
  name: Joi.string().min(2).max(100).required(),
  description: Joi.string().optional(),
  image: Joi.string().optional(),
  color: Joi.string().pattern(/^#[0-9A-F]{6}$/i).default('#007bff'),
  sortOrder: Joi.number().integer().default(0)
});

const updateCategorySchema = Joi.object({
  name: Joi.string().min(2).max(100).optional(),
  description: Joi.string().optional(),
  image: Joi.string().optional(),
  color: Joi.string().pattern(/^#[0-9A-F]{6}$/i).optional(),
  sortOrder: Joi.number().integer().optional(),
  isActive: Joi.boolean().optional()
});

// @desc    Obtenir toutes les catégories
// @route   GET /api/categories
// @access  Private
const getCategories = async (req, res, next) => {
  try {
    const { includeProducts = false, isActive } = req.query;
    
    const where = {};
    if (isActive !== undefined) where.isActive = isActive === 'true';

    const include = [];
    if (includeProducts === 'true') {
      include.push({
        model: Product,
        as: 'products',
        where: { isActive: true },
        required: false,
        attributes: ['id', 'name', 'price', 'image', 'isAvailable']
      });
    }

    const categories = await Category.findAll({
      where,
      include,
      order: [['sortOrder', 'ASC'], ['name', 'ASC']]
    });

    res.json({
      success: true,
      data: { categories }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir une catégorie par ID
// @route   GET /api/categories/:id
// @access  Private
const getCategoryById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const category = await Category.findByPk(id, {
      include: [
        {
          model: Product,
          as: 'products',
          where: { isActive: true },
          required: false,
          order: [['sortOrder', 'ASC'], ['name', 'ASC']]
        }
      ]
    });

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Catégorie non trouvée'
      });
    }

    res.json({
      success: true,
      data: { category }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Créer une nouvelle catégorie
// @route   POST /api/categories
// @access  Private (Admin/Manager)
const createCategory = async (req, res, next) => {
  try {
    // Validation des données
    const { error, value } = createCategorySchema.validate(req.body);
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

    // Vérifier l'unicité du nom
    const existingCategory = await Category.findOne({ where: { name: value.name } });
    if (existingCategory) {
      return res.status(409).json({
        success: false,
        message: 'Une catégorie avec ce nom existe déjà'
      });
    }

    // Créer la catégorie
    const category = await Category.create(value);

    res.status(201).json({
      success: true,
      message: 'Catégorie créée avec succès',
      data: { category }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour une catégorie
// @route   PUT /api/categories/:id
// @access  Private (Admin/Manager)
const updateCategory = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updateCategorySchema.validate(req.body);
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

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Catégorie non trouvée'
      });
    }

    // Vérifier l'unicité du nom si modifié
    if (value.name && value.name !== category.name) {
      const existingCategory = await Category.findOne({ 
        where: { 
          name: value.name,
          id: { [require('sequelize').Op.ne]: id }
        } 
      });
      if (existingCategory) {
        return res.status(409).json({
          success: false,
          message: 'Une catégorie avec ce nom existe déjà'
        });
      }
    }

    // Mettre à jour la catégorie
    await category.update(value);

    res.json({
      success: true,
      message: 'Catégorie mise à jour avec succès',
      data: { category }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Supprimer une catégorie
// @route   DELETE /api/categories/:id
// @access  Private (Admin)
const deleteCategory = async (req, res, next) => {
  try {
    const { id } = req.params;

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Catégorie non trouvée'
      });
    }

    // Vérifier s'il y a des produits dans cette catégorie
    const productCount = await Product.count({
      where: { categoryId: id, isActive: true }
    });

    if (productCount > 0) {
      return res.status(400).json({
        success: false,
        message: 'Impossible de supprimer cette catégorie car elle contient des produits actifs'
      });
    }

    // Désactiver la catégorie au lieu de la supprimer
    await category.update({ isActive: false });

    res.json({
      success: true,
      message: 'Catégorie désactivée avec succès'
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', getCategories);
router.get('/:id', getCategoryById);
router.post('/', authorize('admin', 'manager'), createCategory);
router.put('/:id', authorize('admin', 'manager'), updateCategory);
router.delete('/:id', authorize('admin'), deleteCategory);

module.exports = router;
