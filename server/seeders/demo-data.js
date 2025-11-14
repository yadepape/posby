const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      // Créer des utilisateurs
      const users = [
        {
          id: uuidv4(),
          firstName: 'Admin',
          lastName: 'POSBI',
          email: 'admin@posbi.com',
          password: await bcrypt.hash('admin123', 12),
          role: 'admin',
          phone: '+33123456789',
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          firstName: 'Manager',
          lastName: 'Restaurant',
          email: 'manager@posbi.com',
          password: await bcrypt.hash('manager123', 12),
          role: 'manager',
          phone: '+33123456790',
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          firstName: 'Jean',
          lastName: 'Serveur',
          email: 'serveur@posbi.com',
          password: await bcrypt.hash('serveur123', 12),
          role: 'waiter',
          phone: '+33123456791',
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          firstName: 'Marie',
          lastName: 'Chef',
          email: 'chef@posbi.com',
          password: await bcrypt.hash('chef123', 12),
          role: 'chef',
          phone: '+33123456792',
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          firstName: 'Pierre',
          lastName: 'Caissier',
          email: 'caissier@posbi.com',
          password: await bcrypt.hash('caissier123', 12),
          role: 'cashier',
          phone: '+33123456793',
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      await queryInterface.bulkInsert('users', users, { transaction });

      // Créer des catégories
      const categories = [
        {
          id: uuidv4(),
          name: 'Entrées',
          description: 'Plats d\'entrée et amuse-bouches',
          color: '#FF6B6B',
          sortOrder: 1,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Plats Principaux',
          description: 'Plats de résistance',
          color: '#4ECDC4',
          sortOrder: 2,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Desserts',
          description: 'Desserts et douceurs',
          color: '#45B7D1',
          sortOrder: 3,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Boissons',
          description: 'Boissons chaudes et froides',
          color: '#F7DC6F',
          sortOrder: 4,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Vins',
          description: 'Carte des vins',
          color: '#BB8FCE',
          sortOrder: 5,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      await queryInterface.bulkInsert('categories', categories, { transaction });

      // Créer des produits
      const products = [
        // Entrées
        {
          id: uuidv4(),
          name: 'Salade César',
          description: 'Salade romaine, croûtons, parmesan, sauce César',
          price: 12.50,
          cost: 4.20,
          categoryId: categories[0].id,
          sku: 'ENT001',
          preparationTime: 10,
          calories: 280,
          allergens: JSON.stringify(['gluten', 'œufs', 'lait']),
          ingredients: JSON.stringify(['salade romaine', 'croûtons', 'parmesan', 'anchois', 'œuf']),
          tags: JSON.stringify(['végétarien']),
          isActive: true,
          isAvailable: true,
          sortOrder: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Soupe à l\'oignon',
          description: 'Soupe traditionnelle gratinée au fromage',
          price: 8.90,
          cost: 2.80,
          categoryId: categories[0].id,
          sku: 'ENT002',
          preparationTime: 15,
          calories: 320,
          allergens: JSON.stringify(['lait', 'gluten']),
          ingredients: JSON.stringify(['oignons', 'bouillon', 'gruyère', 'pain']),
          tags: JSON.stringify(['végétarien', 'réconfortant']),
          isActive: true,
          isAvailable: true,
          sortOrder: 2,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        // Plats principaux
        {
          id: uuidv4(),
          name: 'Steak Frites',
          description: 'Entrecôte grillée avec frites maison',
          price: 24.90,
          cost: 12.50,
          categoryId: categories[1].id,
          sku: 'PLAT001',
          preparationTime: 20,
          calories: 650,
          allergens: JSON.stringify([]),
          ingredients: JSON.stringify(['entrecôte', 'pommes de terre', 'beurre', 'herbes']),
          tags: JSON.stringify(['viande', 'grillé']),
          variants: JSON.stringify([
            { name: 'Cuisson', options: ['Saignant', 'À point', 'Bien cuit'] }
          ]),
          isActive: true,
          isAvailable: true,
          sortOrder: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Saumon Grillé',
          description: 'Filet de saumon grillé, légumes de saison',
          price: 22.50,
          cost: 11.20,
          categoryId: categories[1].id,
          sku: 'PLAT002',
          preparationTime: 18,
          calories: 420,
          allergens: JSON.stringify(['poisson']),
          ingredients: JSON.stringify(['saumon', 'courgettes', 'brocolis', 'citron']),
          tags: JSON.stringify(['poisson', 'healthy']),
          isActive: true,
          isAvailable: true,
          sortOrder: 2,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        // Desserts
        {
          id: uuidv4(),
          name: 'Tiramisu',
          description: 'Tiramisu traditionnel au café',
          price: 7.50,
          cost: 2.10,
          categoryId: categories[2].id,
          sku: 'DESS001',
          preparationTime: 5,
          calories: 380,
          allergens: JSON.stringify(['œufs', 'lait', 'gluten']),
          ingredients: JSON.stringify(['mascarpone', 'café', 'biscuits', 'cacao']),
          tags: JSON.stringify(['italien', 'café']),
          isActive: true,
          isAvailable: true,
          sortOrder: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        // Boissons
        {
          id: uuidv4(),
          name: 'Café Espresso',
          description: 'Café espresso italien',
          price: 2.50,
          cost: 0.30,
          categoryId: categories[3].id,
          sku: 'BOIS001',
          preparationTime: 2,
          calories: 5,
          allergens: JSON.stringify([]),
          ingredients: JSON.stringify(['café arabica']),
          tags: JSON.stringify(['chaud', 'caféine']),
          isActive: true,
          isAvailable: true,
          sortOrder: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: uuidv4(),
          name: 'Eau Minérale',
          description: 'Bouteille d\'eau minérale 50cl',
          price: 3.50,
          cost: 0.80,
          categoryId: categories[3].id,
          sku: 'BOIS002',
          preparationTime: 1,
          calories: 0,
          allergens: JSON.stringify([]),
          ingredients: JSON.stringify(['eau minérale']),
          tags: JSON.stringify(['sans alcool']),
          variants: JSON.stringify([
            { name: 'Type', options: ['Plate', 'Gazeuse'] }
          ]),
          isActive: true,
          isAvailable: true,
          sortOrder: 2,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        // Vins
        {
          id: uuidv4(),
          name: 'Bordeaux Rouge',
          description: 'Vin rouge de Bordeaux, millésime 2020',
          price: 28.00,
          cost: 12.00,
          categoryId: categories[4].id,
          sku: 'VIN001',
          preparationTime: 2,
          calories: 125,
          allergens: JSON.stringify(['sulfites']),
          ingredients: JSON.stringify(['raisin', 'sulfites']),
          tags: JSON.stringify(['alcool', 'rouge']),
          variants: JSON.stringify([
            { name: 'Format', options: ['Verre', 'Bouteille'] }
          ]),
          isActive: true,
          isAvailable: true,
          sortOrder: 1,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      await queryInterface.bulkInsert('products', products, { transaction });

      // Créer des tables
      const tables = [];
      for (let i = 1; i <= 20; i++) {
        tables.push({
          id: uuidv4(),
          number: i.toString(),
          name: `Table ${i}`,
          capacity: i <= 10 ? 4 : i <= 15 ? 6 : 8,
          status: 'available',
          location: i <= 10 ? 'Salle principale' : i <= 15 ? 'Terrasse' : 'Salon privé',
          shape: i % 3 === 0 ? 'round' : 'square',
          position: JSON.stringify({ x: (i % 5) * 100, y: Math.floor(i / 5) * 100 }),
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
      }

      await queryInterface.bulkInsert('tables', tables, { transaction });

      // Créer des entrées d'inventaire pour chaque produit
      const inventory = products.map(product => ({
        id: uuidv4(),
        productId: product.id,
        quantity: Math.floor(Math.random() * 100) + 10, // Entre 10 et 110
        minQuantity: 5,
        maxQuantity: 200,
        unit: 'pièce',
        location: 'Stock principal',
        supplier: 'Fournisseur ' + Math.ceil(Math.random() * 3),
        cost: product.cost,
        totalValue: (Math.floor(Math.random() * 100) + 10) * product.cost,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }));

      await queryInterface.bulkInsert('inventory', inventory, { transaction });

      await transaction.commit();
      console.log('✅ Données de démonstration créées avec succès');

    } catch (error) {
      await transaction.rollback();
      console.error('❌ Erreur lors de la création des données de démonstration:', error);
      throw error;
    }
  },

  down: async (queryInterface, Sequelize) => {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.bulkDelete('inventory', null, { transaction });
      await queryInterface.bulkDelete('tables', null, { transaction });
      await queryInterface.bulkDelete('products', null, { transaction });
      await queryInterface.bulkDelete('categories', null, { transaction });
      await queryInterface.bulkDelete('users', null, { transaction });

      await transaction.commit();
      console.log('✅ Données de démonstration supprimées avec succès');

    } catch (error) {
      await transaction.rollback();
      console.error('❌ Erreur lors de la suppression des données de démonstration:', error);
      throw error;
    }
  }
};
