const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const { User } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Schémas de validation
const updateUserSchema = Joi.object({
  firstName: Joi.string().min(2).max(50).optional(),
  lastName: Joi.string().min(2).max(50).optional(),
  email: Joi.string().email().optional(),
  role: Joi.string().valid('admin', 'manager', 'waiter', 'chef', 'cashier').optional(),
  phone: Joi.string().optional(),
  isActive: Joi.boolean().optional(),
  avatar: Joi.string().optional(),
  permissions: Joi.object().optional()
});

// @desc    Obtenir tous les utilisateurs
// @route   GET /api/users
// @access  Private (Admin/Manager)
const getUsers = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      role,
      isActive,
      search,
      sortBy = 'firstName',
      sortOrder = 'ASC'
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Filtres
    if (role) where.role = role;
    if (isActive !== undefined) where.isActive = isActive === 'true';

    // Recherche
    if (search) {
      where[Op.or] = [
        { firstName: { [Op.iLike]: `%${search}%` } },
        { lastName: { [Op.iLike]: `%${search}%` } },
        { email: { [Op.iLike]: `%${search}%` } }
      ];
    }

    const { count, rows: users } = await User.findAndCountAll({
      where,
      attributes: { exclude: ['password'] },
      order: [[sortBy, sortOrder.toUpperCase()]],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    res.json({
      success: true,
      data: {
        users,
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

// @desc    Obtenir un utilisateur par ID
// @route   GET /api/users/:id
// @access  Private (Admin/Manager)
const getUserById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findByPk(id, {
      attributes: { exclude: ['password'] }
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Utilisateur non trouvé'
      });
    }

    res.json({
      success: true,
      data: { user }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour un utilisateur
// @route   PUT /api/users/:id
// @access  Private (Admin/Manager)
const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validation des données
    const { error, value } = updateUserSchema.validate(req.body);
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

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Utilisateur non trouvé'
      });
    }

    // Vérifier les permissions
    if (req.user.role === 'manager' && user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Vous ne pouvez pas modifier un administrateur'
      });
    }

    // Vérifier l'unicité de l'email si modifié
    if (value.email && value.email !== user.email) {
      const existingUser = await User.findOne({ 
        where: { 
          email: value.email,
          id: { [Op.ne]: id }
        } 
      });
      if (existingUser) {
        return res.status(409).json({
          success: false,
          message: 'Un utilisateur avec cet email existe déjà'
        });
      }
    }

    // Mettre à jour l'utilisateur
    await user.update(value);

    // Retourner l'utilisateur mis à jour sans le mot de passe
    const updatedUser = await User.findByPk(id, {
      attributes: { exclude: ['password'] }
    });

    res.json({
      success: true,
      message: 'Utilisateur mis à jour avec succès',
      data: { user: updatedUser }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Désactiver un utilisateur
// @route   DELETE /api/users/:id
// @access  Private (Admin)
const deactivateUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Utilisateur non trouvé'
      });
    }

    // Empêcher la désactivation du dernier admin
    if (user.role === 'admin') {
      const adminCount = await User.count({
        where: { role: 'admin', isActive: true }
      });
      
      if (adminCount <= 1) {
        return res.status(400).json({
          success: false,
          message: 'Impossible de désactiver le dernier administrateur'
        });
      }
    }

    // Désactiver l'utilisateur
    await user.update({ isActive: false });

    res.json({
      success: true,
      message: 'Utilisateur désactivé avec succès'
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les statistiques des utilisateurs
// @route   GET /api/users/stats
// @access  Private (Admin/Manager)
const getUserStats = async (req, res, next) => {
  try {
    const stats = await User.findAll({
      attributes: [
        'role',
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'count']
      ],
      where: { isActive: true },
      group: ['role']
    });

    const totalUsers = await User.count({ where: { isActive: true } });
    const activeToday = await User.count({
      where: {
        isActive: true,
        lastLogin: {
          [Op.gte]: new Date().setHours(0, 0, 0, 0)
        }
      }
    });

    res.json({
      success: true,
      data: {
        totalUsers,
        activeToday,
        byRole: stats.reduce((acc, stat) => {
          acc[stat.role] = parseInt(stat.dataValues.count);
          return acc;
        }, {})
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Obtenir les utilisateurs actifs
// @route   GET /api/users/active
// @access  Private
const getActiveUsers = async (req, res, next) => {
  try {
    const users = await User.findAll({
      where: { 
        isActive: true,
        lastLogin: {
          [Op.gte]: new Date(Date.now() - 24 * 60 * 60 * 1000) // Dernières 24h
        }
      },
      attributes: ['id', 'firstName', 'lastName', 'role', 'lastLogin'],
      order: [['lastLogin', 'DESC']]
    });

    res.json({
      success: true,
      data: { users }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Mettre à jour son propre profil
// @route   PUT /api/users/profile
// @access  Private
const updateProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;

    // Schéma de validation pour le profil personnel
    const profileSchema = Joi.object({
      firstName: Joi.string().min(2).max(50).optional(),
      lastName: Joi.string().min(2).max(50).optional(),
      phone: Joi.string().optional(),
      avatar: Joi.string().optional()
    });

    const { error, value } = profileSchema.validate(req.body);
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

    const user = await User.findByPk(userId);
    await user.update(value);

    const updatedUser = await User.findByPk(userId, {
      attributes: { exclude: ['password'] }
    });

    res.json({
      success: true,
      message: 'Profil mis à jour avec succès',
      data: { user: updatedUser }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/', authorize('admin', 'manager'), getUsers);
router.get('/stats', authorize('admin', 'manager'), getUserStats);
router.get('/active', getActiveUsers);
router.get('/:id', authorize('admin', 'manager'), getUserById);
router.put('/profile', updateProfile);
router.put('/:id', authorize('admin', 'manager'), updateUser);
router.delete('/:id', authorize('admin'), deactivateUser);

module.exports = router;
