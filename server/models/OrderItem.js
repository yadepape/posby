module.exports = (sequelize, DataTypes) => {
  const OrderItem = sequelize.define('OrderItem', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      validate: {
        min: 1
      }
    },
    price: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: {
        min: 0
      }
    },
    originalPrice: {
      type: DataTypes.DECIMAL(10, 2),
      comment: 'Prix original avant modifications'
    },
    status: {
      type: DataTypes.ENUM('pending', 'confirmed', 'preparing', 'ready', 'served', 'cancelled'),
      defaultValue: 'pending'
    },
    notes: {
      type: DataTypes.TEXT,
      comment: 'Instructions spéciales pour cet item'
    },
    modifications: {
      type: DataTypes.JSON,
      defaultValue: [],
      comment: 'Modifications demandées (sans oignons, extra fromage, etc.)'
    },
    variants: {
      type: DataTypes.JSON,
      defaultValue: {},
      comment: 'Variantes sélectionnées (taille, cuisson, etc.)'
    },
    preparationTime: {
      type: DataTypes.INTEGER,
      comment: 'Temps de préparation estimé en minutes'
    },
    actualPreparationTime: {
      type: DataTypes.INTEGER,
      comment: 'Temps de préparation réel en minutes'
    },
    startedAt: {
      type: DataTypes.DATE,
      comment: 'Heure de début de préparation'
    },
    completedAt: {
      type: DataTypes.DATE,
      comment: 'Heure de fin de préparation'
    },
    servedAt: {
      type: DataTypes.DATE,
      comment: 'Heure de service'
    },
    cancelledAt: {
      type: DataTypes.DATE
    },
    cancellationReason: {
      type: DataTypes.STRING
    }
  }, {
    tableName: 'order_items',
    timestamps: true,
    indexes: [
      {
        fields: ['orderId']
      },
      {
        fields: ['productId']
      },
      {
        fields: ['status']
      },
      {
        fields: ['startedAt']
      },
      {
        fields: ['completedAt']
      }
    ]
  });

  OrderItem.associate = (models) => {
    OrderItem.belongsTo(models.Order, {
      foreignKey: 'orderId',
      as: 'order'
    });
    
    OrderItem.belongsTo(models.Product, {
      foreignKey: 'productId',
      as: 'product'
    });
  };

  // Méthodes d'instance
  OrderItem.prototype.getSubtotal = function() {
    return parseFloat(this.price) * this.quantity;
  };

  OrderItem.prototype.canBeCancelled = function() {
    return ['pending', 'confirmed'].includes(this.status);
  };

  OrderItem.prototype.canBeModified = function() {
    return ['pending', 'confirmed'].includes(this.status);
  };

  OrderItem.prototype.startPreparation = function() {
    this.status = 'preparing';
    this.startedAt = new Date();
    return this.save();
  };

  OrderItem.prototype.completePreparation = function() {
    this.status = 'ready';
    this.completedAt = new Date();
    
    if (this.startedAt) {
      this.actualPreparationTime = Math.round((this.completedAt - this.startedAt) / 60000);
    }
    
    return this.save();
  };

  OrderItem.prototype.serve = function() {
    this.status = 'served';
    this.servedAt = new Date();
    return this.save();
  };

  OrderItem.prototype.cancel = function(reason) {
    this.status = 'cancelled';
    this.cancelledAt = new Date();
    this.cancellationReason = reason;
    return this.save();
  };

  OrderItem.prototype.getDisplayName = function() {
    let name = this.product ? this.product.name : 'Produit inconnu';
    
    // Ajouter les variantes
    if (this.variants && Object.keys(this.variants).length > 0) {
      const variantStrings = Object.entries(this.variants).map(([key, value]) => `${key}: ${value}`);
      name += ` (${variantStrings.join(', ')})`;
    }
    
    return name;
  };

  OrderItem.prototype.getModificationsText = function() {
    if (!this.modifications || this.modifications.length === 0) {
      return '';
    }
    
    return this.modifications.join(', ');
  };

  return OrderItem;
};
