const jwt = require('jsonwebtoken');
const { User } = require('../models');

// Middleware d'authentification pour Socket.IO
const authenticateSocket = async (socket, next) => {
  try {
    const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
    
    if (!token) {
      return next(new Error('Token d\'authentification requis'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findByPk(decoded.userId);
    
    if (!user || !user.isActive) {
      return next(new Error('Utilisateur non trouvé ou inactif'));
    }

    socket.user = user;
    next();
  } catch (error) {
    next(new Error('Token invalide'));
  }
};

module.exports = (io) => {
  // Middleware d'authentification
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const user = socket.user;
    console.log(`👤 Utilisateur connecté: ${user.getFullName()} (${user.role})`);

    // Rejoindre des salles basées sur le rôle
    socket.join(`role:${user.role}`);
    socket.join(`user:${user.id}`);

    // Les chefs rejoignent la salle cuisine
    if (user.role === 'chef') {
      socket.join('kitchen');
    }

    // Les managers et admins rejoignent la salle management
    if (['admin', 'manager'].includes(user.role)) {
      socket.join('management');
    }

    // Événement de connexion réussie
    socket.emit('connected', {
      message: 'Connexion WebSocket établie',
      user: {
        id: user.id,
        name: user.getFullName(),
        role: user.role
      }
    });

    // Gestion des commandes
    socket.on('joinOrderRoom', (orderId) => {
      socket.join(`order:${orderId}`);
      console.log(`📋 ${user.getFullName()} a rejoint la salle de commande ${orderId}`);
    });

    socket.on('leaveOrderRoom', (orderId) => {
      socket.leave(`order:${orderId}`);
      console.log(`📋 ${user.getFullName()} a quitté la salle de commande ${orderId}`);
    });

    // Gestion des tables
    socket.on('joinTableRoom', (tableId) => {
      socket.join(`table:${tableId}`);
      console.log(`🪑 ${user.getFullName()} surveille la table ${tableId}`);
    });

    socket.on('leaveTableRoom', (tableId) => {
      socket.leave(`table:${tableId}`);
      console.log(`🪑 ${user.getFullName()} ne surveille plus la table ${tableId}`);
    });

    // Mise à jour du statut d'une commande
    socket.on('updateOrderStatus', async (data) => {
      try {
        const { orderId, status, itemId } = data;
        
        // Vérifier les permissions
        if (user.role === 'chef' && !['preparing', 'ready'].includes(status)) {
          socket.emit('error', { message: 'Permission refusée pour ce statut' });
          return;
        }

        // Émettre la mise à jour à tous les clients concernés
        io.to(`order:${orderId}`).emit('orderStatusUpdated', {
          orderId,
          status,
          itemId,
          updatedBy: {
            id: user.id,
            name: user.getFullName(),
            role: user.role
          },
          timestamp: new Date()
        });

        // Notifier la cuisine si nécessaire
        if (status === 'confirmed') {
          io.to('kitchen').emit('newOrderForKitchen', {
            orderId,
            message: `Nouvelle commande #${orderId} à préparer`,
            priority: data.priority || 'normal'
          });
        }

        // Notifier les serveurs si la commande est prête
        if (status === 'ready') {
          io.to('role:waiter').emit('orderReady', {
            orderId,
            message: `Commande #${orderId} prête à servir`,
            tableId: data.tableId
          });
        }

      } catch (error) {
        socket.emit('error', { message: 'Erreur lors de la mise à jour du statut' });
      }
    });

    // Notification de nouvelle commande
    socket.on('newOrder', (orderData) => {
      // Notifier tous les utilisateurs sauf l'expéditeur
      socket.broadcast.emit('orderCreated', {
        order: orderData,
        createdBy: {
          id: user.id,
          name: user.getFullName(),
          role: user.role
        }
      });

      // Notifier spécifiquement la cuisine
      io.to('kitchen').emit('newOrderForKitchen', {
        order: orderData,
        message: `Nouvelle commande #${orderData.orderNumber}`
      });
    });

    // Alerte de commande en retard
    socket.on('orderOverdue', (orderData) => {
      // Notifier le management
      io.to('management').emit('orderOverdue', {
        order: orderData,
        message: `Commande #${orderData.orderNumber} en retard`
      });

      // Notifier le serveur responsable
      io.to(`user:${orderData.waiterId}`).emit('orderOverdue', {
        order: orderData,
        message: `Votre commande #${orderData.orderNumber} est en retard`
      });
    });

    // Gestion des paiements
    socket.on('paymentProcessed', (paymentData) => {
      io.to(`order:${paymentData.orderId}`).emit('paymentCompleted', {
        payment: paymentData,
        processedBy: {
          id: user.id,
          name: user.getFullName(),
          role: user.role
        }
      });
    });

    // Alertes de stock
    socket.on('lowStockAlert', (inventoryData) => {
      // Notifier le management
      io.to('management').emit('lowStockAlert', {
        product: inventoryData,
        message: `Stock faible: ${inventoryData.productName}`,
        level: inventoryData.quantity
      });
    });

    // Messages de chat/communication
    socket.on('sendMessage', (messageData) => {
      const { to, message, type = 'general' } = messageData;
      
      const messagePayload = {
        from: {
          id: user.id,
          name: user.getFullName(),
          role: user.role
        },
        message,
        type,
        timestamp: new Date()
      };

      if (to === 'kitchen') {
        io.to('kitchen').emit('newMessage', messagePayload);
      } else if (to === 'management') {
        io.to('management').emit('newMessage', messagePayload);
      } else if (to.startsWith('user:')) {
        io.to(to).emit('newMessage', messagePayload);
      } else {
        // Message général à tous
        io.emit('newMessage', messagePayload);
      }
    });

    // Notification de présence
    socket.on('updatePresence', (status) => {
      socket.broadcast.emit('userPresenceUpdated', {
        userId: user.id,
        name: user.getFullName(),
        role: user.role,
        status, // 'online', 'busy', 'away', 'offline'
        timestamp: new Date()
      });
    });

    // Événements de déconnexion
    socket.on('disconnect', (reason) => {
      console.log(`👋 ${user.getFullName()} déconnecté: ${reason}`);
      
      // Notifier les autres utilisateurs
      socket.broadcast.emit('userDisconnected', {
        userId: user.id,
        name: user.getFullName(),
        role: user.role,
        reason,
        timestamp: new Date()
      });
    });

    // Gestion des erreurs
    socket.on('error', (error) => {
      console.error(`❌ Erreur WebSocket pour ${user.getFullName()}:`, error);
    });

    // Ping/Pong pour maintenir la connexion
    socket.on('ping', () => {
      socket.emit('pong', { timestamp: new Date() });
    });

    // Événement de test
    socket.on('test', (data) => {
      socket.emit('testResponse', {
        message: 'Test réussi',
        data,
        user: user.getFullName(),
        timestamp: new Date()
      });
    });
  });

  // Fonctions utilitaires pour émettre des événements depuis l'extérieur
  io.notifyOrderCreated = (orderData) => {
    io.emit('orderCreated', orderData);
    io.to('kitchen').emit('newOrderForKitchen', orderData);
  };

  io.notifyOrderUpdated = (orderData) => {
    io.emit('orderUpdated', orderData);
    io.to(`order:${orderData.order.id}`).emit('orderStatusUpdated', orderData);
  };

  io.notifyPaymentCompleted = (paymentData) => {
    io.to(`order:${paymentData.orderId}`).emit('paymentCompleted', paymentData);
  };

  io.notifyLowStock = (inventoryData) => {
    io.to('management').emit('lowStockAlert', inventoryData);
  };

  io.notifyTableStatusChanged = (tableData) => {
    io.emit('tableStatusChanged', tableData);
    io.to(`table:${tableData.id}`).emit('tableUpdated', tableData);
  };

  // Statistiques de connexion
  setInterval(() => {
    const connectedUsers = [];
    io.sockets.sockets.forEach((socket) => {
      if (socket.user) {
        connectedUsers.push({
          id: socket.user.id,
          name: socket.user.getFullName(),
          role: socket.user.role,
          connectedAt: socket.handshake.time
        });
      }
    });

    io.to('management').emit('connectedUsersUpdate', {
      count: connectedUsers.length,
      users: connectedUsers,
      timestamp: new Date()
    });
  }, 30000); // Toutes les 30 secondes

  console.log('🔌 Serveur WebSocket configuré et prêt');
};
