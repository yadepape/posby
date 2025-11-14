module.exports = (sequelize, DataTypes) => {
  const Inventory = sequelize.define('Inventory', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    minQuantity: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      validate: {
        min: 0
      },
      comment: 'Seuil d\'alerte de stock bas'
    },
    maxQuantity: {
      type: DataTypes.INTEGER,
      comment: 'Quantité maximale recommandée'
    },
    unit: {
      type: DataTypes.STRING,
      defaultValue: 'pièce',
      comment: 'Unité de mesure (pièce, kg, litre, etc.)'
    },
    location: {
      type: DataTypes.STRING,
      comment: 'Emplacement de stockage'
    },
    supplier: {
      type: DataTypes.STRING,
      comment: 'Fournisseur principal'
    },
    supplierCode: {
      type: DataTypes.STRING,
      comment: 'Code produit chez le fournisseur'
    },
    lastRestockDate: {
      type: DataTypes.DATE,
      comment: 'Date du dernier réapprovisionnement'
    },
    lastRestockQuantity: {
      type: DataTypes.INTEGER,
      comment: 'Quantité du dernier réapprovisionnement'
    },
    averageConsumption: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      comment: 'Consommation moyenne par jour'
    },
    expirationDate: {
      type: DataTypes.DATE,
      comment: 'Date d\'expiration pour les produits périssables'
    },
    batchNumber: {
      type: DataTypes.STRING,
      comment: 'Numéro de lot'
    },
    cost: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      },
      comment: 'Coût unitaire d\'achat'
    },
    totalValue: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      },
      comment: 'Valeur totale du stock (quantité × coût)'
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    },
    notes: {
      type: DataTypes.TEXT,
      comment: 'Notes sur le stock'
    }
  }, {
    tableName: 'inventory',
    timestamps: true,
    indexes: [
      {
        fields: ['productId'],
        unique: true
      },
      {
        fields: ['quantity']
      },
      {
        fields: ['minQuantity']
      },
      {
        fields: ['isActive']
      },
      {
        fields: ['expirationDate']
      },
      {
        fields: ['supplier']
      }
    ],
    hooks: {
      beforeSave: (inventory) => {
        // Calculer la valeur totale du stock
        inventory.totalValue = parseFloat(inventory.quantity) * parseFloat(inventory.cost || 0);
      }
    }
  });

  Inventory.associate = (models) => {
    Inventory.belongsTo(models.Product, {
      foreignKey: 'productId',
      as: 'product'
    });
  };

  // Méthodes d'instance
  Inventory.prototype.isLowStock = function() {
    return this.quantity <= this.minQuantity;
  };

  Inventory.prototype.isOutOfStock = function() {
    return this.quantity === 0;
  };

  Inventory.prototype.isExpiringSoon = function(days = 7) {
    if (!this.expirationDate) return false;
    
    const today = new Date();
    const expirationDate = new Date(this.expirationDate);
    const daysUntilExpiration = Math.ceil((expirationDate - today) / (1000 * 60 * 60 * 24));
    
    return daysUntilExpiration <= days && daysUntilExpiration >= 0;
  };

  Inventory.prototype.isExpired = function() {
    if (!this.expirationDate) return false;
    
    return new Date() > new Date(this.expirationDate);
  };

  Inventory.prototype.getDaysUntilExpiration = function() {
    if (!this.expirationDate) return null;
    
    const today = new Date();
    const expirationDate = new Date(this.expirationDate);
    return Math.ceil((expirationDate - today) / (1000 * 60 * 60 * 24));
  };

  Inventory.prototype.getEstimatedDaysRemaining = function() {
    if (this.averageConsumption <= 0) return null;
    
    return Math.floor(this.quantity / this.averageConsumption);
  };

  Inventory.prototype.addStock = function(quantity, cost = null) {
    this.quantity += quantity;
    this.lastRestockDate = new Date();
    this.lastRestockQuantity = quantity;
    
    if (cost !== null) {
      // Calculer le coût moyen pondéré
      const currentValue = parseFloat(this.totalValue || 0);
      const newValue = quantity * cost;
      const totalQuantity = this.quantity;
      
      if (totalQuantity > 0) {
        this.cost = (currentValue + newValue) / totalQuantity;
      }
    }
    
    return this.save();
  };

  Inventory.prototype.removeStock = function(quantity) {
    if (quantity > this.quantity) {
      throw new Error('Quantité insuffisante en stock');
    }
    
    this.quantity -= quantity;
    return this.save();
  };

  Inventory.prototype.getStockStatus = function() {
    if (this.isExpired()) return 'expired';
    if (this.isOutOfStock()) return 'out_of_stock';
    if (this.isLowStock()) return 'low_stock';
    if (this.isExpiringSoon()) return 'expiring_soon';
    return 'normal';
  };

  Inventory.prototype.getStockStatusText = function() {
    const status = this.getStockStatus();
    const statusTexts = {
      expired: 'Expiré',
      out_of_stock: 'Rupture de stock',
      low_stock: 'Stock faible',
      expiring_soon: 'Expire bientôt',
      normal: 'Normal'
    };
    
    return statusTexts[status] || 'Inconnu';
  };

  return Inventory;
};
