module.exports = (sequelize, DataTypes) => {
  const Payment = sequelize.define('Payment', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: {
        min: 0
      }
    },
    method: {
      type: DataTypes.ENUM('cash', 'card', 'mobile', 'check', 'voucher', 'split'),
      allowNull: false
    },
    status: {
      type: DataTypes.ENUM('pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled'),
      defaultValue: 'pending'
    },
    transactionId: {
      type: DataTypes.STRING,
      comment: 'ID de transaction du processeur de paiement'
    },
    reference: {
      type: DataTypes.STRING,
      comment: 'Référence interne du paiement'
    },
    cardLast4: {
      type: DataTypes.STRING(4),
      comment: 'Derniers 4 chiffres de la carte'
    },
    cardBrand: {
      type: DataTypes.STRING,
      comment: 'Marque de la carte (Visa, MasterCard, etc.)'
    },
    authorizationCode: {
      type: DataTypes.STRING,
      comment: 'Code d\'autorisation de la transaction'
    },
    receiptNumber: {
      type: DataTypes.STRING,
      comment: 'Numéro de reçu généré'
    },
    tipAmount: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      validate: {
        min: 0
      }
    },
    changeAmount: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0,
      comment: 'Monnaie rendue pour les paiements en espèces'
    },
    currency: {
      type: DataTypes.STRING(3),
      defaultValue: 'EUR'
    },
    exchangeRate: {
      type: DataTypes.DECIMAL(10, 4),
      defaultValue: 1.0000
    },
    notes: {
      type: DataTypes.TEXT,
      comment: 'Notes sur le paiement'
    },
    refundReason: {
      type: DataTypes.STRING,
      comment: 'Raison du remboursement'
    },
    refundedAt: {
      type: DataTypes.DATE
    },
    processedAt: {
      type: DataTypes.DATE
    },
    failureReason: {
      type: DataTypes.STRING,
      comment: 'Raison de l\'échec du paiement'
    },
    metadata: {
      type: DataTypes.JSON,
      defaultValue: {},
      comment: 'Métadonnées additionnelles du processeur de paiement'
    }
  }, {
    tableName: 'payments',
    timestamps: true,
    indexes: [
      {
        fields: ['orderId']
      },
      {
        fields: ['method']
      },
      {
        fields: ['status']
      },
      {
        fields: ['processedBy']
      },
      {
        fields: ['transactionId']
      },
      {
        fields: ['reference']
      },
      {
        fields: ['receiptNumber']
      },
      {
        fields: ['createdAt']
      }
    ]
  });

  Payment.associate = (models) => {
    Payment.belongsTo(models.Order, {
      foreignKey: 'orderId',
      as: 'order'
    });
    
    Payment.belongsTo(models.User, {
      foreignKey: 'processedBy',
      as: 'processor'
    });
  };

  // Méthodes d'instance
  Payment.prototype.getTotalAmount = function() {
    return parseFloat(this.amount) + parseFloat(this.tipAmount);
  };

  Payment.prototype.canBeRefunded = function() {
    return this.status === 'completed' && !this.refundedAt;
  };

  Payment.prototype.canBeCancelled = function() {
    return ['pending', 'processing'].includes(this.status);
  };

  Payment.prototype.markAsCompleted = function() {
    this.status = 'completed';
    this.processedAt = new Date();
    return this.save();
  };

  Payment.prototype.markAsFailed = function(reason) {
    this.status = 'failed';
    this.failureReason = reason;
    this.processedAt = new Date();
    return this.save();
  };

  Payment.prototype.refund = function(reason) {
    this.status = 'refunded';
    this.refundReason = reason;
    this.refundedAt = new Date();
    return this.save();
  };

  Payment.prototype.getDisplayMethod = function() {
    const methods = {
      cash: 'Espèces',
      card: 'Carte bancaire',
      mobile: 'Paiement mobile',
      check: 'Chèque',
      voucher: 'Bon/Ticket',
      split: 'Paiement partagé'
    };
    
    return methods[this.method] || this.method;
  };

  Payment.prototype.getMaskedCardNumber = function() {
    if (this.cardLast4) {
      return `**** **** **** ${this.cardLast4}`;
    }
    return null;
  };

  Payment.prototype.generateReceiptData = function() {
    return {
      id: this.id,
      receiptNumber: this.receiptNumber,
      amount: this.amount,
      tipAmount: this.tipAmount,
      totalAmount: this.getTotalAmount(),
      method: this.getDisplayMethod(),
      cardInfo: this.getMaskedCardNumber(),
      transactionId: this.transactionId,
      processedAt: this.processedAt,
      currency: this.currency
    };
  };

  return Payment;
};
