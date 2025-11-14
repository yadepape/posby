module.exports = (sequelize, DataTypes) => {
  const Order = sequelize.define('Order', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    orderNumber: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    status: {
      type: DataTypes.ENUM('pending', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'cancelled'),
      defaultValue: 'pending'
    },
    type: {
      type: DataTypes.ENUM('dine_in', 'takeaway', 'delivery'),
      defaultValue: 'dine_in'
    },
    customerName: {
      type: DataTypes.STRING
    },
    customerPhone: {
      type: DataTypes.STRING
    },
    customerEmail: {
      type: DataTypes.STRING,
      validate: {
        isEmail: true
      }
    },
    subtotal: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    taxAmount: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    discountAmount: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    tipAmount: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    total: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    notes: {
      type: DataTypes.TEXT,
      comment: 'Instructions spéciales'
    },
    estimatedTime: {
      type: DataTypes.INTEGER,
      comment: 'Temps estimé en minutes'
    },
    actualTime: {
      type: DataTypes.INTEGER,
      comment: 'Temps réel de préparation en minutes'
    },
    priority: {
      type: DataTypes.ENUM('low', 'normal', 'high', 'urgent'),
      defaultValue: 'normal'
    },
    source: {
      type: DataTypes.ENUM('pos', 'online', 'phone', 'mobile_app'),
      defaultValue: 'pos'
    },
    deliveryAddress: {
      type: DataTypes.JSON,
      comment: 'Adresse de livraison pour les commandes delivery'
    },
    scheduledFor: {
      type: DataTypes.DATE,
      comment: 'Heure programmée pour la commande'
    },
    completedAt: {
      type: DataTypes.DATE
    },
    cancelledAt: {
      type: DataTypes.DATE
    },
    cancellationReason: {
      type: DataTypes.STRING
    }
  }, {
    tableName: 'orders',
    timestamps: true,
    indexes: [
      {
        fields: ['orderNumber'],
        unique: true
      },
      {
        fields: ['status']
      },
      {
        fields: ['type']
      },
      {
        fields: ['waiterId']
      },
      {
        fields: ['tableId']
      },
      {
        fields: ['createdAt']
      },
      {
        fields: ['priority']
      }
    ],
    hooks: {
      beforeCreate: async (order) => {
        if (!order.orderNumber) {
          const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          const count = await Order.count({
            where: {
              createdAt: {
                [sequelize.Sequelize.Op.gte]: new Date().setHours(0, 0, 0, 0)
              }
            }
          });
          order.orderNumber = `${today}-${String(count + 1).padStart(4, '0')}`;
        }
      }
    }
  });

  Order.associate = (models) => {
    Order.belongsTo(models.User, {
      foreignKey: 'waiterId',
      as: 'waiter'
    });
    
    Order.belongsTo(models.Table, {
      foreignKey: 'tableId',
      as: 'table'
    });
    
    Order.hasMany(models.OrderItem, {
      foreignKey: 'orderId',
      as: 'items'
    });
    
    Order.hasMany(models.Payment, {
      foreignKey: 'orderId',
      as: 'payments'
    });
  };

  // Méthodes d'instance
  Order.prototype.calculateTotals = function() {
    // Cette méthode sera appelée après le chargement des items
    if (this.items && this.items.length > 0) {
      this.subtotal = this.items.reduce((sum, item) => {
        return sum + (parseFloat(item.price) * item.quantity);
      }, 0);
      
      this.total = parseFloat(this.subtotal) + parseFloat(this.taxAmount) + parseFloat(this.tipAmount) - parseFloat(this.discountAmount);
    }
  };

  Order.prototype.canBeCancelled = function() {
    return ['pending', 'confirmed'].includes(this.status);
  };

  Order.prototype.canBeModified = function() {
    return ['pending', 'confirmed'].includes(this.status);
  };

  Order.prototype.getEstimatedCompletionTime = function() {
    if (this.estimatedTime && this.createdAt) {
      return new Date(this.createdAt.getTime() + (this.estimatedTime * 60000));
    }
    return null;
  };

  Order.prototype.isOverdue = function() {
    const estimatedCompletion = this.getEstimatedCompletionTime();
    return estimatedCompletion && new Date() > estimatedCompletion && !['served', 'paid', 'cancelled'].includes(this.status);
  };

  return Order;
};
