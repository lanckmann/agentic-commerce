# Railway Staging Environment Setup

Ce guide détaille la configuration de l'environnement de staging Railway pour Agentic Commerce Engine.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Railway Platform                                 │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  ┌─────────────────────────┐      ┌─────────────────────────┐          │
│  │   STAGING Project       │      │   PRODUCTION Project     │          │
│  │   (agentic-staging)     │      │   (agentic-commerce)     │          │
│  ├─────────────────────────┤      ├─────────────────────────┤          │
│  │                         │      │                         │          │
│  │  ┌─────────────────┐    │      │  ┌─────────────────┐    │          │
│  │  │   App Service   │    │      │  │   App Service   │    │          │
│  │  │   (1 replica)   │    │      │  │   (1 replica)   │    │          │
│  │  └────────┬────────┘    │      │  └────────┬────────┘    │          │
│  │           │             │      │           │             │          │
│  │  ┌────────┴────────┐    │      │  ┌────────┴────────┐    │          │
│  │  │                 │    │      │  │                 │    │          │
│  │  ▼                 ▼    │      │  ▼                 ▼    │          │
│  │ ┌────┐         ┌─────┐  │      │ ┌────┐         ┌─────┐  │          │
│  │ │ PG │         │Redis│  │      │ │ PG │         │Redis│  │          │
│  │ └────┘         └─────┘  │      │ └────┘         └─────┘  │          │
│  │                         │      │                         │          │
│  └─────────────────────────┘      └─────────────────────────┘          │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Prérequis

- Compte Railway avec plan Pro/Team (pour environnements multiples)
- Railway CLI installé : `npm install -g @railway/cli`
- Accès au repository GitHub

## 1. Installation Railway CLI

```bash
# Installation globale
npm install -g @railway/cli

# Vérification
railway version

# Connexion
railway login
```

## 2. Création du Projet Staging

### Option A : Via CLI (Recommandé)

```bash
# Créer un nouveau projet staging
railway init --name "agentic-commerce-staging"

# Noter le PROJECT_ID affiché
# Format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

### Option B : Via Dashboard

1. Aller sur [railway.app/dashboard](https://railway.app/dashboard)
2. Cliquer "New Project"
3. Nommer "agentic-commerce-staging"
4. Noter le Project ID dans Settings

## 3. Provisionnement des Services

### PostgreSQL

```bash
# Lier au projet staging
railway link <PROJECT_ID_STAGING>

# Ajouter PostgreSQL
railway add --plugin postgresql

# Vérifier la connexion
railway connect postgresql

# Récupérer DATABASE_URL
railway variables get DATABASE_URL
```

### Redis

```bash
# Ajouter Redis
railway add --plugin redis

# Récupérer REDIS_URL
railway variables get REDIS_URL
```

## 4. Configuration des Variables d'Environnement

### Via CLI

```bash
# Lier au projet staging
railway link <PROJECT_ID_STAGING>

# Variables d'environnement (une par une)
railway variables set NODE_ENV=staging
railway variables set PORT=3000
railway variables set LOG_LEVEL=debug

# Shopify (utiliser store de développement)
railway variables set SHOPIFY_STORE_DOMAIN=your-staging-store.myshopify.com
railway variables set SHOPIFY_ACCESS_TOKEN=shpat_staging_xxx
railway variables set SHOPIFY_API_KEY=staging_xxx
railway variables set SHOPIFY_API_SECRET=staging_xxx
railway variables set SHOPIFY_APP_URL=https://agentic-commerce-staging.up.railway.app

# Anthropic
railway variables set ANTHROPIC_API_KEY=sk-ant-xxx

# Sécurité (GÉNÉRER DES VALEURS UNIQUES!)
# openssl rand -base64 32
railway variables set PII_ENCRYPTION_KEY=staging_xxx
railway variables set AUDIT_HMAC_SECRET=staging_xxx
railway variables set MCP_API_KEY=staging_xxx
railway variables set SESSION_SECRET=staging_xxx

# MCP
railway variables set MCP_SERVER_NAME=agentic-catalog-server-staging
railway variables set MCP_SERVER_VERSION=1.0.0-staging

# Observabilité (optionnel)
railway variables set OTEL_ENABLED=true
railway variables set OTEL_SERVICE_NAME=agentic-commerce-staging
railway variables set OTEL_SAMPLING_RATE=0.5
```

### Via Dashboard

1. Project → Variables
2. Copier depuis `.env.staging.example`
3. Adapter les valeurs

## 5. Configuration du Service App

### railway.json (staging)

Le fichier `railway.json` existant fonctionne pour staging :

```json
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": {
    "builder": "DOCKERFILE",
    "dockerfilePath": "Dockerfile"
  },
  "deploy": {
    "numReplicas": 1,
    "startCommand": "node dist/server.js",
    "healthcheckPath": "/health",
    "healthcheckTimeout": 30,
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 3
  }
}
```

### Domaine Personnalisé (Optionnel)

```bash
# Ajouter un domaine personnalisé
railway domain add staging.agenticcommerce.com

# Ou utiliser le domaine Railway généré automatiquement
railway domain
# Output: agentic-commerce-staging.up.railway.app
```

## 6. Premier Déploiement

```bash
# S'assurer d'être sur la branche develop
git checkout develop

# Lier au projet staging
railway link <PROJECT_ID_STAGING>

# Déployer
railway up

# Voir les logs en temps réel
railway logs --follow

# Vérifier le statut
railway status
```

## 7. Configuration GitHub Actions Secrets

Configurer les secrets suivants dans GitHub :

| Secret | Description |
|--------|-------------|
| `RAILWAY_TOKEN_STAGING` | Token API Railway pour staging |
| `RAILWAY_PROJECT_ID_STAGING` | ID du projet staging |
| `STAGING_DATABASE_URL` | URL PostgreSQL staging |
| `STAGING_MCP_API_KEY` | Clé API MCP pour smoke tests |
| `RAILWAY_TOKEN` | Token API Railway pour production |
| `RAILWAY_PROJECT_ID` | ID du projet production |
| `PRODUCTION_DATABASE_URL` | URL PostgreSQL production |
| `PRODUCTION_MCP_API_KEY` | Clé API MCP production |
| `SLACK_WEBHOOK_URL` | Webhook Slack pour notifications |

### Obtenir le Railway Token

```bash
# Générer un token API
railway tokens create --name "github-actions-staging"

# Copier le token affiché (il ne sera plus visible après)
```

## 8. Commandes Railway Utiles

### Gestion du Projet

```bash
# Lister les projets
railway projects list

# Changer de projet
railway link <PROJECT_ID>

# Voir le statut actuel
railway status

# Voir les variables
railway variables

# Voir les logs
railway logs
railway logs --follow
railway logs --lines 100
```

### Déploiement

```bash
# Déployer depuis le répertoire courant
railway up

# Déployer en mode détaché
railway up --detach

# Voir l'historique des déploiements
railway deployments list

# Rollback au déploiement précédent
railway rollback

# Redéployer le dernier commit
railway redeploy
```

### Base de Données

```bash
# Se connecter à PostgreSQL
railway connect postgresql

# Exécuter une commande SQL
railway run psql -c "SELECT count(*) FROM users;"

# Backup manuel
railway run pg_dump > backup_$(date +%Y%m%d).sql
```

### Debug

```bash
# Ouvrir un shell dans le conteneur
railway shell

# Exécuter une commande
railway run npm run db:migrate:status

# Voir les métriques
railway metrics
```

## 9. Vérification de la Configuration

### Checklist Post-Setup

```bash
# 1. Vérifier que le service est up
curl https://agentic-commerce-staging.up.railway.app/health

# 2. Vérifier les endpoints critiques
curl https://agentic-commerce-staging.up.railway.app/.well-known/ucp.json
curl https://agentic-commerce-staging.up.railway.app/mcp/info

# 3. Vérifier les migrations
railway run npx prisma migrate status

# 4. Vérifier les connexions
railway run node -e "require('ioredis').default.connect().then(() => console.log('Redis OK'))"
```

### Script de Vérification

```bash
# Exécuter le smoke test
./scripts/smoke-test.sh https://agentic-commerce-staging.up.railway.app
```

## 10. Troubleshooting

### Le service ne démarre pas

```bash
# Vérifier les logs de build
railway logs --build

# Vérifier les variables manquantes
railway variables | grep -E "(DATABASE_URL|REDIS_URL|SHOPIFY)"

# Vérifier le Dockerfile
railway run cat Dockerfile
```

### Erreurs de migration

```bash
# Reset les migrations (⚠️ DESTRUCTIF)
railway run npx prisma migrate reset --force

# Générer le client Prisma
railway run npx prisma generate

# Appliquer les migrations
railway run npx prisma migrate deploy
```

### Problèmes de connexion Redis/PostgreSQL

```bash
# Vérifier que les plugins sont actifs
railway plugins list

# Tester la connexion PostgreSQL
railway connect postgresql

# Tester la connexion Redis
railway run redis-cli ping
```

## 11. Coûts Estimés (Railway)

| Service | Plan Hobby | Plan Pro |
|---------|------------|----------|
| App (512MB RAM) | ~$5/mois | ~$10/mois |
| PostgreSQL | ~$5/mois | ~$10/mois |
| Redis | ~$5/mois | ~$10/mois |
| **Total Staging** | ~$15/mois | ~$30/mois |

> **Note**: Les coûts varient selon l'utilisation. Le plan Pro inclut des fonctionnalités comme les environnements multiples et le support prioritaire.

## Prochaines Étapes

1. ✅ Configurer les secrets GitHub
2. ✅ Pousser sur `develop` pour déclencher le premier déploiement
3. ✅ Vérifier les smoke tests
4. ✅ Documenter les URLs dans le README
