#!/bin/bash

# Script de déploiement POSBI Restaurant
# Usage: ./scripts/deploy.sh [environment]

set -e

ENVIRONMENT=${1:-production}
PROJECT_NAME="posbi-restaurant"

echo "🚀 Déploiement de POSBI Restaurant - Environnement: $ENVIRONMENT"

# Couleurs pour les messages
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Fonction pour afficher les messages colorés
log_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

log_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

log_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

log_error() {
    echo -e "${RED}❌ $1${NC}"
}

# Vérifier les prérequis
check_prerequisites() {
    log_info "Vérification des prérequis..."
    
    # Vérifier Docker
    if ! command -v docker &> /dev/null; then
        log_error "Docker n'est pas installé"
        exit 1
    fi
    
    # Vérifier Docker Compose
    if ! command -v docker-compose &> /dev/null; then
        log_error "Docker Compose n'est pas installé"
        exit 1
    fi
    
    # Vérifier Node.js
    if ! command -v node &> /dev/null; then
        log_error "Node.js n'est pas installé"
        exit 1
    fi
    
    log_success "Tous les prérequis sont satisfaits"
}

# Créer les fichiers d'environnement
setup_environment() {
    log_info "Configuration de l'environnement $ENVIRONMENT..."
    
    if [ ! -f "server/.env" ]; then
        log_warning "Fichier .env non trouvé, création à partir du template..."
        cp .env.example server/.env
        
        # Générer une clé JWT aléatoire
        JWT_SECRET=$(openssl rand -base64 32)
        sed -i "s/your-super-secret-jwt-key-here/$JWT_SECRET/g" server/.env
        
        log_warning "⚠️  IMPORTANT: Veuillez configurer les variables d'environnement dans server/.env"
        log_warning "⚠️  Notamment la base de données et les clés secrètes"
    fi
    
    log_success "Environnement configuré"
}

# Installer les dépendances
install_dependencies() {
    log_info "Installation des dépendances..."
    
    # Dépendances racine
    npm install
    
    # Dépendances backend
    cd server && npm install && cd ..
    
    # Dépendances frontend
    cd client && npm install && cd ..
    
    log_success "Dépendances installées"
}

# Build du frontend
build_frontend() {
    log_info "Build du frontend React..."
    
    cd client
    npm run build
    cd ..
    
    log_success "Frontend buildé avec succès"
}

# Déploiement avec Docker
deploy_docker() {
    log_info "Déploiement avec Docker..."
    
    # Arrêter les conteneurs existants
    docker-compose down
    
    # Construire et démarrer les services
    if [ "$ENVIRONMENT" = "production" ]; then
        docker-compose --profile production up --build -d
    else
        docker-compose up --build -d
    fi
    
    # Attendre que les services soient prêts
    log_info "Attente du démarrage des services..."
    sleep 30
    
    # Vérifier la santé des services
    if docker-compose ps | grep -q "Up"; then
        log_success "Services démarrés avec succès"
    else
        log_error "Erreur lors du démarrage des services"
        docker-compose logs
        exit 1
    fi
}

# Initialiser la base de données
init_database() {
    log_info "Initialisation de la base de données..."
    
    # Attendre que PostgreSQL soit prêt
    log_info "Attente de PostgreSQL..."
    until docker-compose exec postgres pg_isready -U posbi_user -d posbi_restaurant; do
        sleep 2
    done
    
    # Exécuter les migrations (si elles existent)
    if [ -d "server/migrations" ] && [ "$(ls -A server/migrations)" ]; then
        log_info "Exécution des migrations..."
        docker-compose exec app npm run migrate
    fi
    
    # Charger les données de démonstration
    if [ "$ENVIRONMENT" != "production" ]; then
        log_info "Chargement des données de démonstration..."
        docker-compose exec app npm run seed
    fi
    
    log_success "Base de données initialisée"
}

# Vérifier le déploiement
verify_deployment() {
    log_info "Vérification du déploiement..."
    
    # Vérifier l'API
    if curl -f http://localhost:5000/api/health > /dev/null 2>&1; then
        log_success "API accessible sur http://localhost:5000"
    else
        log_error "API non accessible"
        exit 1
    fi
    
    # Vérifier l'interface web (si Nginx est configuré)
    if docker-compose ps | grep -q "nginx"; then
        if curl -f http://localhost > /dev/null 2>&1; then
            log_success "Interface web accessible sur http://localhost"
        else
            log_warning "Interface web non accessible via Nginx"
        fi
    fi
    
    log_success "Déploiement vérifié avec succès"
}

# Afficher les informations de connexion
show_connection_info() {
    log_info "Informations de connexion:"
    echo ""
    echo "🌐 Application web: http://localhost:3000 (développement) ou http://localhost (production)"
    echo "🔌 API Backend: http://localhost:5000"
    echo "📊 Base de données: localhost:5432"
    echo ""
    echo "👤 Comptes de démonstration:"
    echo "   Admin: admin@posbi.com / admin123"
    echo "   Manager: manager@posbi.com / manager123"
    echo "   Serveur: serveur@posbi.com / serveur123"
    echo "   Chef: chef@posbi.com / chef123"
    echo "   Caissier: caissier@posbi.com / caissier123"
    echo ""
    
    if [ "$ENVIRONMENT" != "production" ]; then
        echo "📈 Monitoring (optionnel):"
        echo "   Prometheus: http://localhost:9090"
        echo "   Grafana: http://localhost:3001 (admin/admin)"
    fi
    
    echo ""
    log_success "Déploiement terminé avec succès! 🎉"
}

# Fonction de nettoyage en cas d'erreur
cleanup() {
    log_error "Erreur détectée, nettoyage..."
    docker-compose down
    exit 1
}

# Piège pour capturer les erreurs
trap cleanup ERR

# Exécution du script principal
main() {
    echo "=================================================="
    echo "🍽️  POSBI Restaurant - Script de Déploiement"
    echo "=================================================="
    echo ""
    
    check_prerequisites
    setup_environment
    install_dependencies
    build_frontend
    deploy_docker
    init_database
    verify_deployment
    show_connection_info
}

# Exécuter le script principal
main

# Proposer des actions post-déploiement
echo ""
log_info "Actions disponibles:"
echo "  - Voir les logs: docker-compose logs -f"
echo "  - Arrêter les services: docker-compose down"
echo "  - Redémarrer: docker-compose restart"
echo "  - Monitoring: docker-compose --profile monitoring up -d"
echo ""
