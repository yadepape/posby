module.exports = (sequelize, DataTypes) => {
  const Product = sequelize.define('Product', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [2, 200]
      }
    },
    description: {
      type: DataTypes.TEXT
    },
    price: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: {
        min: 0
      }
    },
    cost: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    image: {
      type: DataTypes.STRING
    },
    sku: {
      type: DataTypes.STRING,
      unique: true
    },
    barcode: {
      type: DataTypes.STRING
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    },
    isAvailable: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    },
    preparationTime: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      comment: 'Temps de préparation en minutes'
    },
    calories: {
      type: DataTypes.INTEGER
    },
    allergens: {
      type: DataTypes.JSON,
      defaultValue: []
    },
    ingredients: {
      type: DataTypes.JSON,
      defaultValue: []
    },
    variants: {
      type: DataTypes.JSON,
      defaultValue: [],
      comment: 'Tailles, options, etc.'
    },
    tags: {
      type: DataTypes.JSON,
      defaultValue: [],
      comment: 'végétarien, épicé, etc.'
    },
    sortOrder: {
      type: DataTypes.INTEGER,
      defaultValue: 0
    }
  }, {
    tableName: 'products',
    timestamps: true,
    indexes: [
      {
        fields: ['name']
      },
      {
        fields: ['categoryId']
      },
      {
        fields: ['isActive']
      },
      {
        fields: ['isAvailable']
      },
      {
        fields: ['sku']
      },
      {
        fields: ['price']
      }
    ]
  });

  Product.associate = (models) => {
    Product.belongsTo(models.Category, {
      foreignKey: 'categoryId',
      as: 'category'
    });
    
    Product.hasMany(models.OrderItem, {
      foreignKey: 'productId',
      as: 'orderItems'
    });
    
    Product.hasOne(models.Inventory, {
      foreignKey: 'productId',
      as: 'inventory'
    });
  };

  // Méthodes d'instance
  Product.prototype.calculateMargin = function() {
    if (this.cost > 0) {
      return ((this.price - this.cost) / this.price * 100).toFixed(2);
    }
    return 0;
  };

  Product.prototype.isInStock = function() {
    return this.inventory && this.inventory.quantity > 0;
  };

  return Product;
};
