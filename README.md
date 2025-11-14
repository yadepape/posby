# POSBI - Système POS pour Restaurants 🍽️

Un système de point de vente (POS) complet et moderne conçu spécifiquement pour les restaurants.

## 🚀 Fonctionnalités

### 🏪 Gestion des Commandes
- Interface intuitive pour prendre les commandes
- Gestion des tables et réservations
- Modification et annulation des commandes
- Suivi en temps réel des commandes

### 💳 Système de Paiement
- Support des paiements en espèces et par carte
- Calcul automatique des taxes et pourboires
- Génération de reçus PDF
- Historique des transactions

### 📊 Gestion des Stocks
- Suivi de l'inventaire en temps réel
- Alertes de rupture de stock
- Gestion des fournisseurs
- Rapports de consommation

### 👥 Gestion du Personnel
- Système d'authentification sécurisé
- Rôles et permissions (Admin, Manager, Serveur, Cuisinier)
- Suivi des heures de travail
- Gestion des commissions

### 📈 Rapports et Analytics
- Rapports de ventes quotidiens/hebdomadaires/mensuels
- Analyse des produits les plus vendus
- Tableaux de bord interactifs
- Export des données (PDF, Excel)

### 🍳 Interface Cuisine
- Écran dédié pour la cuisine
- Gestion des files d'attente
- Notifications en temps réel
- Suivi des temps de préparation

## 🛠️ Technologies Utilisées

### Backend
- **Node.js** avec Express.js
- **PostgreSQL** pour la base de données
- **Sequelize** ORM
- **Socket.io** pour les mises à jour en temps réel
- **JWT** pour l'authentification
- **PDFKit** pour la génération de reçus

### Frontend
- **React** avec TypeScript
- **Material-UI** pour l'interface utilisateur
- **React Router** pour la navigation
- **Socket.io Client** pour les mises à jour temps réel
- **Chart.js** pour les graphiques

## 📦 Installation

### Prérequis
- Node.js (v16 ou supérieur)
- PostgreSQL (v12 ou supérieur)
- npm ou yarn

### Installation rapide
```bash
# Cloner le repository
git clone https://github.com/yadepape/posbi.git
cd posbi

# Installer toutes les dépendances
npm run install:all

# Configurer les variables d'environnement
cp .env.example server/.env
# Éditer server/.env avec vos configurations

# Créer la base de données
createdb posbi_restaurant

# Exécuter les migrations
cd server && npm run migrate

# Ajouter des données de test (optionnel)
npm run seed

# Démarrer en mode développement
cd .. && npm run dev
```

### Installation manuelle
```bash
# Backend
cd server
npm install
npm run migrate
npm run seed
npm run dev

# Frontend (dans un autre terminal)
cd client
npm install
npm start
```

## 🚀 Utilisation

1. **Accès à l'application** : http://localhost:3000
2. **API Backend** : http://localhost:5000
3. **Connexion par défaut** :
   - Admin: admin@posbi.com / admin123
   - Manager: manager@posbi.com / manager123
   - Serveur: serveur@posbi.com / serveur123

## 📱 Interfaces

### 🖥️ Interface Principale (Serveurs)
- Prise de commandes rapide
- Gestion des tables
- Traitement des paiements

### 🍳 Interface Cuisine
- Visualisation des commandes en cours
- Gestion des priorités
- Notification de fin de préparation

### 📊 Interface Admin
- Gestion des produits et menus
- Rapports et statistiques
- Configuration du système

## 🔧 Configuration

### Base de données
Configurez votre base de données PostgreSQL dans `server/.env`:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=posbi_restaurant
DB_USER=your_username
DB_PASSWORD=your_password
```

### Paiements (Optionnel)
Pour intégrer Stripe:
```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
```

## 🧪 Tests

```bash
# Tests backend
cd server && npm test

# Tests frontend
cd client && npm test

# Tous les tests
npm test
```

## 📚 Documentation API

La documentation complète de l'API est disponible à : http://localhost:5000/api-docs

### Endpoints principaux
- `POST /api/auth/login` - Connexion
- `GET /api/products` - Liste des produits
- `POST /api/orders` - Créer une commande
- `GET /api/reports/sales` - Rapports de ventes

## 🐳 Déploiement avec Docker

```bash
# Construire et démarrer
docker-compose up --build

# En arrière-plan
docker-compose up -d
```

## 🤝 Contribution

1. Fork le projet
2. Créer une branche feature (`git checkout -b feature/AmazingFeature`)
3. Commit vos changements (`git commit -m 'Add some AmazingFeature'`)
4. Push vers la branche (`git push origin feature/AmazingFeature`)
5. Ouvrir une Pull Request

## 📄 Licence

Ce projet est sous licence MIT. Voir le fichier `LICENSE` pour plus de détails.

## 🆘 Support

Pour toute question ou problème :
- Créer une issue sur GitHub
- Email: support@posbi.com
- Documentation: [Wiki du projet](https://github.com/yadepape/posbi/wiki)

## 🎯 Roadmap

- [ ] Application mobile (React Native)
- [ ] Intégration avec les plateformes de livraison
- [ ] Module de fidélité client
- [ ] Analyse prédictive des ventes
- [ ] Support multi-langues
- [ ] Mode hors-ligne

---

Développé avec ❤️ par l'équipe POSBI
