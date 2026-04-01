<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/Shopify-7AB55C?style=for-the-badge&logo=shopify&logoColor=white" alt="Shopify"/>
  <img src="https://img.shields.io/badge/Anthropic-191919?style=for-the-badge&logo=anthropic&logoColor=white" alt="Anthropic"/>
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker"/>
</p>

# 🤖 Agentic Commerce Engine

> **Plateforme permettant aux agents IA (ChatGPT, Claude, Gemini) d'interagir avec les boutiques Shopify via les protocoles MCP, UCP et A2A.**

[![CI/CD](https://github.com/lanckmann/agentic-first/actions/workflows/ci.yml/badge.svg)](https://github.com/lanckmann/agentic-first/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## 📋 Table des Matières

- [Fonctionnalités](#-fonctionnalités)
- [Architecture](#-architecture)
- [Installation](#-installation)
- [Configuration](#-configuration)
- [Démarrage Rapide](#-démarrage-rapide)
- [API Endpoints](#-api-endpoints)
- [Outils MCP](#-outils-mcp)
- [Tests](#-tests)
- [Déploiement](#-déploiement)
- [Sécurité](#-sécurité)
- [Licence](#-licence)

---

## ✨ Fonctionnalités

| Fonctionnalité | Description |
|----------------|-------------|
| 🔌 **MCP Server** | Protocole Model Context Protocol pour agents IA (multi-tenant) |
| 🛒 **UCP Compliance** | Universal Commerce Protocol (catalog, checkout, order) |
| 🤝 **A2A Messaging** | Communication Agent-to-Agent |
| 🔐 **OAuth 2.0 + PKCE** | Authentification sécurisée avec rate limiting |
| 🏪 **Shopify Integration** | Admin API + Storefront API + App Bridge v3 |
| 🧠 **Semantic Engine** | Normalisation IA des produits via Claude |
| 💰 **Shopify Billing** | 4 plans : Free, Starter ($9.99), Growth ($23.99), Enterprise ($99.99) |
| 📊 **AI Attribution** | Tracking des ventes via UTM params |
| 💳 **AP2 Payments** | Agent Payment Protocol avec anti-rejeu (Shopify Payments) |
| 📱 **Dashboard Polaris** | Interface marchand React embarquée dans Shopify Admin |
| 📡 **Feed Generation** | llms.txt + OpenAI JSON feeds |
| 🏢 **Merchant Registry** | Multi-tenant credential management + session binding |
| 🔍 **Catalog Auditor** | Enrichissement sémantique automatique post-onboarding |
| � **Redis Catalog Provider** | Recherche catalogue indexée Redis |
| 🛍️ **Shopify Billing API** | Gestion abonnements 4 niveaux |
| �🛡️ **GDPR Compliance** | Webhooks data request/redact |

---

## 🏗️ Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Agent IA      │────▶│   MCP Server     │────▶│  Shopify API    │
│ (ChatGPT/Claude)│◀────│   (Express)      │◀────│ (Admin/Storefront)
└─────────────────┘     └──────────────────┘     └─────────────────┘
        │                       │                        │
        │                       ▼                        │
        │               ┌──────────────┐                 │
        │               │    Redis     │                 │
        │               │  (Sessions)  │                 │
        │               └──────────────┘                 │
        │                       │                        │
        ▼                       ▼                        ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Theme Script   │────▶│ Order Webhook    │────▶│ Billing Service │
│ (Attribution)   │     │ (AI Detection)   │     │ (Commissions)   │
└─────────────────┘     └──────────────────┘     └─────────────────┘
```

> 📖 Voir [ARCHITECTURE.md](./ARCHITECTURE.md) pour la documentation technique complète.

---

## 📦 Installation

### Prérequis

- **Node.js** 20+
- **Redis** (optionnel pour dev, requis pour production)
- **Compte Shopify Partner** avec une app créée
- **Clé API Anthropic** (Claude)

### Installation

```bash
# Cloner le repo
git clone https://github.com/lanckmann/agentic-first.git
cd agentic-first

# Installer les dépendances backend
npm install

# Installer les dépendances frontend
cd frontend && npm install && cd ..
```

---

## ⚙️ Configuration

### 1. Créer le fichier `.env`

```bash
cp .env.example .env
```

### 2. Variables d'environnement

```env
# ═══════════════════════════════════════════
# SHOPIFY (Obligatoire)
# ═══════════════════════════════════════════
SHOPIFY_STORE_DOMAIN=your-store.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxxxx
SHOPIFY_API_KEY=xxxxx
SHOPIFY_API_SECRET=xxxxx

# ═══════════════════════════════════════════
# ANTHROPIC (Obligatoire)
# ═══════════════════════════════════════════
ANTHROPIC_API_KEY=sk-ant-xxxxx

# ═══════════════════════════════════════════
# REDIS (Recommandé)
# ═══════════════════════════════════════════
REDIS_URL=redis://localhost:6379

# ═══════════════════════════════════════════
# SÉCURITÉ
# ═══════════════════════════════════════════
ALLOWED_ORIGINS=https://chatgpt.com,https://claude.ai
NODE_ENV=development
PORT=3000

# ═══════════════════════════════════════════
# MCP API KEY (Obligatoire en production)
# ═══════════════════════════════════════════
MCP_API_KEY=your-secret-mcp-api-key
```

---

## 🚀 Démarrage Rapide

### Développement

```bash
# Build frontend
cd frontend && npm run build && cd ..

# Lancer le serveur
npm run dev
```

Le serveur démarre sur `http://localhost:3000`

### Production

```bash
# Build complet
npm run build

# Démarrer
npm start
```

### Docker

```bash
# Build image
docker build -t agentic-commerce .

# Run
docker run -p 3000:3000 --env-file .env agentic-commerce
```

---

## 📡 API Endpoints

### Health & Discovery

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check |
| `GET /.well-known/ucp` | UCP capabilities manifest |
| `GET /.well-known/oauth-authorization-server` | OAuth discovery |

### MCP (Model Context Protocol)

| Endpoint | Description |
|----------|-------------|
| `GET /mcp/sse` | Connexion SSE temps réel |
| `POST /mcp/message` | Messages MCP (rate limited 100/min) |

### OAuth 2.0

| Endpoint | Description |
|----------|-------------|
| `GET /authorize` | Authorization (rate limited 10/min) |
| `POST /token` | Token exchange (rate limited 10/min) |
| `GET /userinfo` | Infos utilisateur |

### Feeds IA

| Endpoint | Description |
|----------|-------------|
| `GET /llms.txt` | Feed texte pour LLMs |
| `GET /feeds/openai-products.json` | Feed JSON OpenAI |

### Dashboard

| Endpoint | Description |
|----------|-------------|
| `GET /` | Dashboard Polaris (SPA) |
| `GET /api/dashboard/stats` | Stats ROI (protégé) |
| `GET /api/billing/callback` | Callback confirmation facturation |

---

## 🔧 Outils MCP

Tous les outils requièrent `merchant_domain` pour le support multi-tenant :

### `search_catalog`
```json
{
  "merchant_domain": "mystore.myshopify.com",
  "query": "chaussures running",
  "max_results": 10,
  "price_min": 50,
  "price_max": 200
}
```

### `create_checkout_session`
```json
{
  "merchant_domain": "mystore.myshopify.com",
  "line_items": [
    { "variant_id": "gid://shopify/ProductVariant/456", "quantity": 1 }
  ],
  "discount_codes": ["SAVE10"]
}
```

### `complete_checkout`
```json
{
  "merchant_domain": "mystore.myshopify.com",
  "checkout_id": "gid://shopify/DraftOrder/789",
  "credential": { "token": "pm_xxx", "token_type": "shopify_payments" },
  "idempotency_key": "unique-request-id"
}
```

### `list_active_promotions`
```json
{
  "merchant_domain": "mystore.myshopify.com"
}
```

---

## 🧪 Tests

```bash
# Tests unitaires
npm run test:unit

# Tests API
npm run test:api

# Tous les tests Vitest
npm run test

# Tests E2E (Playwright)
npm run test:e2e

# Couverture
npm run test:coverage

# Tous les tests
npm run test:all
```

> 📖 Voir [TESTING.md](./TESTING.md) pour le guide complet des tests.

---

## � Déploiement

### Railway (Recommandé)

```bash
npm i -g @railway/cli
railway login
railway init
railway up
```

### Fly.io

```bash
fly launch
fly deploy
```

### Docker

```bash
docker build -t agentic-commerce .
docker run -d -p 3000:3000 --env-file .env agentic-commerce
```

---

## � Sécurité

| Composant | Protection |
|-----------|------------|
| **OAuth** | PKCE + allowlist clients + rate limiting |
| **Paiements** | Shopify Payments + anti-rejeu Redis |
| **Multi-Tenant** | `merchant_domain` obligatoire |
| **API** | `validateAuthenticatedSession()` |
| **Logs** | Pino avec redaction PII |
| **HTTP** | Helmet (CSP, HSTS, X-Frame-Options) |
| **MCP API Key** | Obligatoire en production, comparaison constant-time |
| **Webhooks** | Vérification signature HMAC-SHA256 + dédup atomique Redis |
| **Merchant Registry** | Session binding Redis, agent allowlist |
| **GDPR** | Webhooks Shopify obligatoires |

---

## 📊 Facturation

| Plan | Prix |
|------|------|
| **Free** | Gratuit |
| **Starter** | $9.99/mois |
| **Growth** | $23.99/mois |
| **Enterprise** | $99.99/mois |

Tous les plans via Shopify Billing API

---

## �️ Stack Technique

### Backend
- **Runtime** : Node.js 20
- **Framework** : Express 5
- **Language** : TypeScript
- **Database** : Redis (sessions, cache)
- **APIs** : Shopify Admin/Storefront/Billing, Anthropic Claude
- **Services** : Merchant Registry, Catalog Auditor, Redis Catalog Provider

### Frontend
- **Framework** : React 18
- **Design System** : Shopify Polaris 13
- **Integration** : App Bridge v3
- **Build** : Vite

### DevOps
- **CI/CD** : GitHub Actions
- **Container** : Docker
- **Hosting** : Railway / Fly.io

---

## 📄 Licence

Ce projet est sous licence **MIT**. Voir le fichier [LICENSE](./LICENSE) pour plus de détails.

---

<p align="center">
  <strong>Built with ❤️ by AgenFirst</strong>
</p>

