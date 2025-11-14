const express = require('express');
const { Op } = require('sequelize');
const { Order, OrderItem, Product, Payment, User, Category } = require('../models');
const { authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// @desc    Rapport des ventes
// @route   GET /api/reports/sales
// @access  Private (Admin/Manager)
const getSalesReport = async (req, res, next) => {
  try {
    const { 
      startDate, 
      endDate, 
      groupBy = 'day',
      waiterId,
      categoryId 
    } = req.query;

    const where = {
      status: 'paid'
    };

    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    // Filtre par serveur
    if (waiterId) where.waiterId = waiterId;

    const include = [
      {
        model: OrderItem,
        as: 'items',
        include: [
          {
            model: Product,
            as: 'product',
            include: categoryId ? [
              {
                model: Category,
                as: 'category',
                where: { id: categoryId }
              }
            ] : []
          }
        ]
      },
      {
        model: Payment,
        as: 'payments',
        where: { status: 'completed' }
      }
    ];

    const orders = await Order.findAll({
      where,
      include,
      order: [['createdAt', 'ASC']]
    });

    // Calculer les statistiques
    const totalRevenue = orders.reduce((sum, order) => sum + parseFloat(order.total), 0);
    const totalOrders = orders.length;
    const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    // Grouper par période
    const salesByPeriod = {};
    orders.forEach(order => {
      let periodKey;
      const date = new Date(order.createdAt);
      
      switch (groupBy) {
        case 'hour':
          periodKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:00`;
          break;
        case 'day':
          periodKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
          break;
        case 'week':
          const weekStart = new Date(date);
          weekStart.setDate(date.getDate() - date.getDay());
          periodKey = `${weekStart.getFullYear()}-W${Math.ceil((weekStart.getTime() - new Date(weekStart.getFullYear(), 0, 1).getTime()) / (7 * 24 * 60 * 60 * 1000))}`;
          break;
        case 'month':
          periodKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          break;
        default:
          periodKey = date.toISOString().split('T')[0];
      }

      if (!salesByPeriod[periodKey]) {
        salesByPeriod[periodKey] = {
          period: periodKey,
          revenue: 0,
          orders: 0,
          items: 0
        };
      }

      salesByPeriod[periodKey].revenue += parseFloat(order.total);
      salesByPeriod[periodKey].orders += 1;
      salesByPeriod[periodKey].items += order.items.length;
    });

    res.json({
      success: true,
      data: {
        summary: {
          totalRevenue,
          totalOrders,
          averageOrderValue,
          period: {
            start: startDate,
            end: endDate
          }
        },
        salesByPeriod: Object.values(salesByPeriod).sort((a, b) => a.period.localeCompare(b.period))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rapport des produits les plus vendus
// @route   GET /api/reports/top-products
// @access  Private (Admin/Manager)
const getTopProductsReport = async (req, res, next) => {
  try {
    const { 
      startDate, 
      endDate, 
      limit = 10,
      categoryId 
    } = req.query;

    const where = {};
    
    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const productWhere = {};
    if (categoryId) productWhere.categoryId = categoryId;

    const topProducts = await OrderItem.findAll({
      attributes: [
        'productId',
        [require('sequelize').fn('SUM', require('sequelize').col('quantity')), 'totalQuantity'],
        [require('sequelize').fn('SUM', require('sequelize').literal('quantity * price')), 'totalRevenue'],
        [require('sequelize').fn('COUNT', require('sequelize').col('OrderItem.id')), 'orderCount']
      ],
      where,
      include: [
        {
          model: Product,
          as: 'product',
          where: productWhere,
          include: [
            {
              model: Category,
              as: 'category',
              attributes: ['id', 'name', 'color']
            }
          ]
        },
        {
          model: Order,
          as: 'order',
          where: { status: 'paid' },
          attributes: []
        }
      ],
      group: ['productId', 'product.id', 'product.category.id'],
      order: [[require('sequelize').literal('totalQuantity'), 'DESC']],
      limit: parseInt(limit)
    });

    res.json({
      success: true,
      data: {
        topProducts: topProducts.map(item => ({
          product: item.product,
          totalQuantity: parseInt(item.dataValues.totalQuantity),
          totalRevenue: parseFloat(item.dataValues.totalRevenue),
          orderCount: parseInt(item.dataValues.orderCount),
          averagePrice: parseFloat(item.dataValues.totalRevenue) / parseInt(item.dataValues.totalQuantity)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rapport des performances des serveurs
// @route   GET /api/reports/waiters
// @access  Private (Admin/Manager)
const getWaitersReport = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const where = {
      status: 'paid'
    };

    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const waiterStats = await Order.findAll({
      attributes: [
        'waiterId',
        [require('sequelize').fn('COUNT', require('sequelize').col('Order.id')), 'totalOrders'],
        [require('sequelize').fn('SUM', require('sequelize').col('total')), 'totalRevenue'],
        [require('sequelize').fn('AVG', require('sequelize').col('total')), 'averageOrderValue']
      ],
      where,
      include: [
        {
          model: User,
          as: 'waiter',
          attributes: ['id', 'firstName', 'lastName', 'email']
        }
      ],
      group: ['waiterId', 'waiter.id'],
      order: [[require('sequelize').literal('totalRevenue'), 'DESC']]
    });

    res.json({
      success: true,
      data: {
        waiterStats: waiterStats.map(stat => ({
          waiter: stat.waiter,
          totalOrders: parseInt(stat.dataValues.totalOrders),
          totalRevenue: parseFloat(stat.dataValues.totalRevenue),
          averageOrderValue: parseFloat(stat.dataValues.averageOrderValue)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rapport des méthodes de paiement
// @route   GET /api/reports/payments
// @access  Private (Admin/Manager)
const getPaymentsReport = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const where = {
      status: 'completed'
    };

    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const paymentStats = await Payment.findAll({
      attributes: [
        'method',
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'count'],
        [require('sequelize').fn('SUM', require('sequelize').col('amount')), 'totalAmount'],
        [require('sequelize').fn('SUM', require('sequelize').col('tipAmount')), 'totalTips']
      ],
      where,
      group: ['method'],
      order: [[require('sequelize').literal('totalAmount'), 'DESC']]
    });

    const totalAmount = await Payment.sum('amount', { where }) || 0;
    const totalTips = await Payment.sum('tipAmount', { where }) || 0;

    res.json({
      success: true,
      data: {
        summary: {
          totalAmount: parseFloat(totalAmount),
          totalTips: parseFloat(totalTips)
        },
        paymentMethods: paymentStats.map(stat => ({
          method: stat.method,
          count: parseInt(stat.dataValues.count),
          totalAmount: parseFloat(stat.dataValues.totalAmount),
          totalTips: parseFloat(stat.dataValues.totalTips || 0),
          percentage: (parseFloat(stat.dataValues.totalAmount) / totalAmount * 100).toFixed(2)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rapport des catégories
// @route   GET /api/reports/categories
// @access  Private (Admin/Manager)
const getCategoriesReport = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const where = {};
    
    // Filtre par date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const categoryStats = await OrderItem.findAll({
      attributes: [
        [require('sequelize').fn('SUM', require('sequelize').col('quantity')), 'totalQuantity'],
        [require('sequelize').fn('SUM', require('sequelize').literal('quantity * price')), 'totalRevenue'],
        [require('sequelize').fn('COUNT', require('sequelize').col('OrderItem.id')), 'orderCount']
      ],
      where,
      include: [
        {
          model: Product,
          as: 'product',
          attributes: [],
          include: [
            {
              model: Category,
              as: 'category',
              attributes: ['id', 'name', 'color']
            }
          ]
        },
        {
          model: Order,
          as: 'order',
          where: { status: 'paid' },
          attributes: []
        }
      ],
      group: ['product.category.id', 'product.category.name', 'product.category.color'],
      order: [[require('sequelize').literal('totalRevenue'), 'DESC']]
    });

    res.json({
      success: true,
      data: {
        categoryStats: categoryStats.map(stat => ({
          category: stat.product.category,
          totalQuantity: parseInt(stat.dataValues.totalQuantity),
          totalRevenue: parseFloat(stat.dataValues.totalRevenue),
          orderCount: parseInt(stat.dataValues.orderCount)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Rapport de performance quotidienne
// @route   GET /api/reports/daily-performance
// @access  Private (Admin/Manager)
const getDailyPerformanceReport = async (req, res, next) => {
  try {
    const { date = new Date().toISOString().split('T')[0] } = req.query;

    const startOfDay = new Date(`${date}T00:00:00.000Z`);
    const endOfDay = new Date(`${date}T23:59:59.999Z`);

    const where = {
      createdAt: {
        [Op.between]: [startOfDay, endOfDay]
      }
    };

    // Commandes par statut
    const ordersByStatus = await Order.findAll({
      attributes: [
        'status',
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'count']
      ],
      where,
      group: ['status']
    });

    // Ventes par heure
    const salesByHour = await Order.findAll({
      attributes: [
        [require('sequelize').fn('EXTRACT', require('sequelize').literal('HOUR FROM "createdAt"')), 'hour'],
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'orders'],
        [require('sequelize').fn('SUM', require('sequelize').col('total')), 'revenue']
      ],
      where: {
        ...where,
        status: 'paid'
      },
      group: [require('sequelize').fn('EXTRACT', require('sequelize').literal('HOUR FROM "createdAt"'))],
      order: [[require('sequelize').fn('EXTRACT', require('sequelize').literal('HOUR FROM "createdAt"')), 'ASC']]
    });

    // Statistiques générales
    const totalOrders = await Order.count({ where });
    const paidOrders = await Order.count({ where: { ...where, status: 'paid' } });
    const totalRevenue = await Order.sum('total', { where: { ...where, status: 'paid' } }) || 0;

    res.json({
      success: true,
      data: {
        date,
        summary: {
          totalOrders,
          paidOrders,
          totalRevenue: parseFloat(totalRevenue),
          averageOrderValue: paidOrders > 0 ? parseFloat(totalRevenue) / paidOrders : 0
        },
        ordersByStatus: ordersByStatus.map(stat => ({
          status: stat.status,
          count: parseInt(stat.dataValues.count)
        })),
        salesByHour: salesByHour.map(stat => ({
          hour: parseInt(stat.dataValues.hour),
          orders: parseInt(stat.dataValues.orders),
          revenue: parseFloat(stat.dataValues.revenue || 0)
        }))
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Tableau de bord exécutif
// @route   GET /api/reports/dashboard
// @access  Private (Admin/Manager)
const getDashboardReport = async (req, res, next) => {
  try {
    const today = new Date();
    const startOfToday = new Date(today.setHours(0, 0, 0, 0));
    const startOfWeek = new Date(today.setDate(today.getDate() - today.getDay()));
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    // Ventes du jour
    const todaySales = await Order.sum('total', {
      where: {
        status: 'paid',
        createdAt: { [Op.gte]: startOfToday }
      }
    }) || 0;

    // Ventes de la semaine
    const weekSales = await Order.sum('total', {
      where: {
        status: 'paid',
        createdAt: { [Op.gte]: startOfWeek }
      }
    }) || 0;

    // Ventes du mois
    const monthSales = await Order.sum('total', {
      where: {
        status: 'paid',
        createdAt: { [Op.gte]: startOfMonth }
      }
    }) || 0;

    // Commandes en cours
    const activeOrders = await Order.count({
      where: {
        status: ['pending', 'confirmed', 'preparing', 'ready']
      }
    });

    // Tables occupées
    const { Table } = require('../models');
    const occupiedTables = await Table.count({
      where: { status: 'occupied' }
    });

    // Alertes de stock
    const { Inventory } = require('../models');
    const lowStockAlerts = await Inventory.count({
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

    res.json({
      success: true,
      data: {
        sales: {
          today: parseFloat(todaySales),
          week: parseFloat(weekSales),
          month: parseFloat(monthSales)
        },
        operations: {
          activeOrders,
          occupiedTables,
          lowStockAlerts
        },
        timestamp: new Date()
      }
    });

  } catch (error) {
    next(error);
  }
};

// Routes
router.get('/sales', authorize('admin', 'manager'), getSalesReport);
router.get('/top-products', authorize('admin', 'manager'), getTopProductsReport);
router.get('/waiters', authorize('admin', 'manager'), getWaitersReport);
router.get('/payments', authorize('admin', 'manager'), getPaymentsReport);
router.get('/categories', authorize('admin', 'manager'), getCategoriesReport);
router.get('/daily-performance', authorize('admin', 'manager'), getDailyPerformanceReport);
router.get('/dashboard', authorize('admin', 'manager'), getDashboardReport);

module.exports = router;
