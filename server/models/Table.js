module.exports = (sequelize, DataTypes) => {
  const Table = sequelize.define('Table', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    number: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: {
        notEmpty: true
      }
    },
    name: {
      type: DataTypes.STRING,
      comment: 'Nom personnalisé de la table'
    },
    capacity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 4,
      validate: {
        min: 1,
        max: 20
      }
    },
    status: {
      type: DataTypes.ENUM('available', 'occupied', 'reserved', 'cleaning', 'out_of_order'),
      defaultValue: 'available'
    },
    location: {
      type: DataTypes.STRING,
      comment: 'Zone du restaurant (terrasse, salle principale, etc.)'
    },
    shape: {
      type: DataTypes.ENUM('round', 'square', 'rectangle'),
      defaultValue: 'square'
    },
    position: {
      type: DataTypes.JSON,
      defaultValue: { x: 0, y: 0 },
      comment: 'Position sur le plan du restaurant'
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    },
    notes: {
      type: DataTypes.TEXT,
      comment: 'Notes spéciales (vue, accessibilité, etc.)'
    },
    qrCode: {
      type: DataTypes.STRING,
      comment: 'Code QR pour commande en ligne'
    }
  }, {
    tableName: 'tables',
    timestamps: true,
    indexes: [
      {
        fields: ['number'],
        unique: true
      },
      {
        fields: ['status']
      },
      {
        fields: ['isActive']
      },
      {
        fields: ['location']
      }
    ]
  });

  Table.associate = (models) => {
    Table.hasMany(models.Order, {
      foreignKey: 'tableId',
      as: 'orders'
    });
  };

  // Méthodes d'instance
  Table.prototype.isAvailable = function() {
    return this.status === 'available' && this.isActive;
  };

  Table.prototype.getCurrentOrder = async function() {
    const Order = sequelize.models.Order;
    return await Order.findOne({
      where: {
        tableId: this.id,
        status: ['pending', 'confirmed', 'preparing', 'ready']
      },
      order: [['createdAt', 'DESC']]
    });
  };

  Table.prototype.getDisplayName = function() {
    return this.name || `Table ${this.number}`;
  };

  return Table;
};
