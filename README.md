<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/Shopify-7AB55C?style=for-the-badge&logo=shopify&logoColor=white" alt="Shopify"/>
  <img src="https://img.shields.io/badge/Anthropic-191919?style=for-the-badge&logo=anthropic&logoColor=white" alt="Anthropic"/>
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker"/>
</p>

# Agentic Commerce Engine

> Plateforme permettant aux agents IA (ChatGPT, Claude, Gemini) d'interagir avec les boutiques Shopify via les protocoles MCP, UCP et A2A.

---

## Fonctionnalites

| Fonctionnalite | Description |
|----------------|-------------|
| **MCP Server** | Model Context Protocol pour agents IA (multi-tenant, 12+ outils) |
| **UCP Compliance** | Universal Commerce Protocol (catalog, checkout, order) |
| **A2A Messaging** | Communication Agent-to-Agent |
| **OAuth 2.0 + PKCE** | Authentification securisee avec rate limiting |
| **Shopify Integration** | Admin API + Storefront API + App Bridge v3 |
| **Semantic Engine** | Normalisation IA des produits via Claude |
| **Recommendation Engine** | Hybrid scoring, A/B testing, cold start, explainability |
| **Shopify Billing** | 4 plans : Free, Starter, Growth, Enterprise |
| **AI Attribution** | Tracking des ventes via UTM params |
| **AP2 Payments** | Agent Payment Protocol avec anti-rejeu |
| **Dashboard Polaris** | Interface marchand React embarquee dans Shopify Admin |
| **Feed Generation** | llms.txt + OpenAI JSON feeds |
| **Observability** | OpenTelemetry + Grafana dashboards + alerting |
| **Security** | Pre-commit secret detection, gitleaks CI, CSRF, Helmet |

---

## Architecture

```
                    Agent IA                          Shopify API
               (ChatGPT/Claude)                  (Admin/Storefront)
                      |                                  |
                      v                                  v
              +---------------+                 +----------------+
              |  MCP Server   |<--------------->| Shopify Client |
              |  (Express 5)  |                 | (GraphQL)      |
              +---------------+                 +----------------+
                 |         |
                 v         v
          +---------+  +------------+
          | Redis   |  | PostgreSQL |
          | (Cache, |  | (Prisma)   |
          | Search) |  |            |
          +---------+  +------------+
                 |
                 v
          +------------------+
          | Recommendation   |
          | Engine (Hybrid   |
          | scoring + A/B)   |
          +------------------+
```

> Voir [ARCHITECTURE.md](./ARCHITECTURE.md) pour la documentation technique complete.

---

## Installation

### Prerequis

- **Node.js** 20+
- **PostgreSQL** 16+
- **Redis Stack** (avec RediSearch)
- **Compte Shopify Partner**
- **Cle API Anthropic** (Claude)

### Setup

```bash
git clone https://github.com/lanckmann/agentic-commerce-engine.git
cd agentic-commerce-engine

# Dependencies
npm install
cd frontend && npm install && cd ..

# Configuration
cp .env.example .env
# Editer .env avec vos cles

# Base de donnees
npx prisma generate
npx prisma migrate dev

# Demarrage
npm run dev
```

### Docker

```bash
docker-compose -f docker-compose.dev.yml up -d
```

---

## API Endpoints

### Health & Discovery

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Liveness check (Redis + PostgreSQL) |
| `GET /health/ready` | Readiness probe (migrations) |
| `GET /health/detailed` | Diagnostics complets (latences, memoire) |

### MCP (Model Context Protocol)

| Endpoint | Description |
|----------|-------------|
| `GET /mcp/sse` | Connexion SSE temps reel |
| `POST /mcp/message` | Messages MCP (rate limited 100/min) |

### Feeds IA

| Endpoint | Description |
|----------|-------------|
| `GET /llms.txt` | Feed texte pour LLMs |
| `GET /feeds/openai-products.json` | Feed JSON OpenAI |

---

## Outils MCP

12+ outils disponibles, tous multi-tenant via `merchant_domain` :

- `search_catalog` - Recherche produits avec recommendation et explainability
- `search_by_intent` - Recherche semantique par intention
- `create_checkout_session` - Creation panier
- `complete_checkout` - Finalisation achat
- `list_active_promotions` - Promotions actives
- `get_product_facts` - Metadonnees produit
- `get_order_status` - Suivi commande
- `get_shipping_policy` / `get_return_policy` - Politiques
- `reindex_catalog` - Reindexation recherche
- `get_search_stats` - Analytiques recherche
- `write_metafields` - Metafields Shopify

---

## Tests

```bash
npm run test:unit          # Tests unitaires (1200+)
npm run test:api           # Tests API
npm run test:integration   # Tests integration
npm run test:contract      # Tests de contrat MCP/UCP
npm run test:e2e           # Tests E2E (Playwright)
npm run test:coverage      # Couverture
npm run test:perf:smoke    # Performance smoke test (k6)
```

---

## Observability

Stack Grafana Cloud avec 3 dashboards pre-configures :

- **Operations** : request rate, error rate, latency p50/p95/p99, infra health
- **Business** : MCP calls, checkout funnel, revenue, recommendations
- **Security** : rate limits, auth failures, injection blocks

Dashboards importables depuis `grafana/dashboards/`.

---

## Securite

| Composant | Protection |
|-----------|------------|
| **Pre-commit** | Detection automatique de secrets (shpss_, sk-ant_, etc.) |
| **CI** | Gitleaks scanning sur chaque PR |
| **OAuth** | PKCE + allowlist clients + rate limiting |
| **Paiements** | Shopify Payments + anti-rejeu Redis |
| **API** | MCP API Key, constant-time compare, merchant auth |
| **HTTP** | Helmet (CSP, HSTS), CSRF double-submit cookie |
| **GDPR** | Webhooks data request/redact |

---

## Stack Technique

| Layer | Technologies |
|-------|-------------|
| **Runtime** | Node.js 20, Express 5, TypeScript |
| **Database** | PostgreSQL 16 (Prisma), Redis Stack (RediSearch) |
| **AI** | Anthropic Claude, OpenTelemetry |
| **Frontend** | React 18, Shopify Polaris 13, App Bridge v3, Vite |
| **Testing** | Vitest, Playwright, k6 |
| **CI/CD** | GitHub Actions, Docker |
| **Hosting** | Railway / Fly.io |
| **Observability** | OpenTelemetry, Grafana Cloud (Tempo, Mimir, Loki) |

---

## Licence

Ce projet est sous licence **MIT**.
