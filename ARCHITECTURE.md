# Architecture du Projet Agentic-First

> **Adaptateur Commerce Agentique** - Plateforme permettant aux agents IA (ChatGPT, Claude, Gemini) d'interagir avec les boutiques Shopify via les protocoles MCP, UCP et A2A.

---

## 🎯 Fonctionnalités Principales

| Fonctionnalité | Description | Status |
|----------------|-------------|--------|
| **MCP Server** | Protocole Model Context Protocol pour agents IA | ✅ |
| **UCP Compliance** | Universal Commerce Protocol (catalog, checkout, order) | ✅ |
| **A2A Messaging** | Agent-to-Agent communication protocol | ✅ |
| **OAuth 2.0 + PKCE** | Authentification sécurisée avec rate limiting | ✅ |
| **Shopify Integration** | Admin API + Storefront API + App Bridge | ✅ |
| **Semantic Engine** | Normalisation IA des produits via Claude | ✅ |
| **Hybrid Billing** | Abonnement + commission sur ventes AI | ✅ |
| **AI Attribution** | Tracking des ventes via UTM params | ✅ |
| **AP2 Payments** | Agent Payment Protocol avec anti-rejeu | ✅ |
| **Dashboard Polaris** | Interface marchand React + App Bridge v3 | ✅ |
| **Feed Generation** | llms.txt + OpenAI JSON feeds | ✅ |
| **GDPR Compliance** | Webhooks data request/redact | ✅ |
| **Merchant Registry** | Multi-tenant credential management + session binding | ✅ |
| **Catalog Auditor** | Enrichissement sémantique auto post-onboarding (Claude) | ✅ |
| **Redis Catalog Provider** | Recherche catalogue indexée sémantiquement via Redis | ✅ |
| **Shopify Billing API** | Gestion 4 plans (Free, Starter, Growth, Enterprise) | ✅ |
| **Security Hardening** | MCP API Key, constant-time compare, merchant auth | ✅ |
| **CI/CD Pipeline** | GitHub Actions + Docker + Railway/Fly | ✅ |
| **Test Suite** | Vitest (unit/API/integration/contract) + Playwright (E2E) | ✅ |

---

## 📁 Structure des Dossiers

```
Agentic-first/
├── src/                          # Code source TypeScript (Backend)
│   ├── auth/                     # Authentification OAuth & Multipass
│   ├── billing/                  # Facturation hybride (abonnement + usage)
│   ├── cache/                    # Client Redis pour état distribué
│   ├── feeds/                    # Génération de flux produits (OpenAI/llms.txt)
│   ├── schemas/                  # Schémas Zod de validation
│   ├── services/                 # Services métier (merchant registry, auditor, catalog)
│   │   ├── merchantRegistry.ts     # Registre multi-tenant + session binding Redis
│   │   ├── catalogAuditor.ts       # Audit sémantique auto des catalogues (Claude)
│   │   └── redisCatalogProvider.ts # Fournisseur catalogue indexé Redis
│   ├── tracking/                 # Scripts d'attribution AI (Liquid)
│   ├── types/                    # Définitions TypeScript
│   ├── utils/                    # Utilitaires (logging, helpers)
│   ├── webhooks/                 # Gestionnaires webhooks Shopify
│   ├── database/                 # Prisma client et repositories
│   │   ├── prismaClient.ts         # Instance Prisma ORM
│   │   └── repositories/           # Repositories d'accès données
│   ├── errors/                   # Classes d'erreurs custom (AppError, ValidationError, etc.)
│   ├── lib/                      # Utilitaires partagés
│   │   ├── circuitBreaker.ts       # Pattern Circuit Breaker
│   │   ├── encryption.ts           # Chiffrement AES-256-GCM
│   │   ├── envValidator.ts         # Validation des variables d'environnement
│   │   ├── gracefulShutdown.ts     # Arrêt gracieux
│   │   ├── metrics.ts              # Métriques Prometheus/OTel
│   │   ├── monitoring.ts           # Health monitoring
│   │   ├── observability.ts        # Stack observabilité
│   │   ├── security.ts             # Utilitaires sécurité (PBKDF2, HMAC)
│   │   └── telemetry.ts            # OpenTelemetry SDK
│   ├── mcp/                      # Serveur MCP (Model Context Protocol)
│   │   ├── mcpServer.ts            # Serveur MCP principal
│   │   ├── mcpToolHandlers.ts      # Implémentation des 10 outils MCP
│   │   ├── mcpTransport.ts         # Transport SSE + auth
│   │   ├── a2aHandlers.ts          # Agent-to-Agent messaging
│   │   ├── ap2Auth.ts              # Agent Payment Protocol auth
│   │   └── ucpMappers.ts           # Mappers Universal Commerce Protocol
│   ├── middleware/                # Middlewares Express
│   │   ├── csrf.ts                 # Protection CSRF (double-submit cookie)
│   │   ├── errorHandler.ts         # Gestion d'erreurs centralisée
│   │   ├── merchantAuth.ts         # Authentification merchant
│   │   ├── security.ts             # Headers sécurité (Helmet)
│   │   └── tracing.ts              # Tracing des requêtes
│   ├── queue/                    # Queues de traitement
│   │   └── webhookQueue.ts         # Queue webhooks (BullMQ)
│   ├── repositories/             # Pattern Repository avec injection
│   │   ├── RepositoryRegistry.ts   # Registre d'injection de dépendances
│   │   ├── core/                   # Base classes (CachedRepository, RedisCacheStore)
│   │   ├── interfaces/             # Contrats (IMerchantRepository, etc.)
│   │   ├── prisma/                 # Implémentations Prisma (source of truth)
│   │   ├── redis/                  # Implémentations Redis (cache)
│   │   └── cached/                 # Décorateurs cache (write-through)
│   ├── routes/                   # Routes Express
│   │   ├── index.ts                # Routes principales (health, OAuth, MCP, feeds)
│   │   ├── adminRoutes.ts          # Routes admin
│   │   ├── dashboardRoutes.ts      # Routes dashboard merchant
│   │   └── loginRoutes.ts          # Routes login OAuth
│   ├── index.ts                  # Point d'entrée et exports
│   ├── app.ts                    # Configuration Express (middlewares, CORS)
│   ├── server.ts                 # Cycle de vie serveur (start/stop)
│   ├── startup.ts                # Séquence d'initialisation
│   ├── semanticEngine.ts         # Moteur de normalisation sémantique (Claude)
│   ├── shopifyApp.ts             # Configuration Shopify App (OAuth/Billing/GDPR)
│   └── shopifyClient.ts          # Client GraphQL Shopify (Admin + Storefront)
├── src/frontend/                 # Dashboard SPA (React/Polaris) — dans src/frontend/
│   ├── src/
│   │   ├── main.tsx              # Point d'entrée React
│   │   ├── App.tsx               # Provider Polaris + App Bridge
│   │   └── Dashboard.tsx         # Composant dashboard principal
│   ├── index.html                # HTML entry point
│   ├── vite.config.ts            # Config Vite (proxy /api)
│   ├── tsconfig.json             # Config TS React
│   ├── package.json              # Dépendances frontend
│   └── dist/                     # Build Vite (servi par Express)
├── tests/                        # Tests Vitest (unit + API + integration + contract)
│   ├── unit/                     # Tests unitaires (20+ fichiers)
│   ├── api/                      # Tests API (endpoints, mcp, notifications, webhooks)
│   ├── integration/              # Tests d'intégration (mcp-flow)
│   ├── contract/                 # Tests de contrat (mcp-tools, ucp-capabilities)
│   ├── e2e/                      # Tests E2E Playwright
│   │   ├── health.spec.ts         # Tests endpoints santé
│   │   ├── billing.spec.ts        # Tests facturation
│   │   ├── mcp-server.spec.ts     # Tests serveur MCP
│   │   ├── security.spec.ts       # Tests sécurité
│   │   └── analytics-a2a.spec.ts  # Tests analytics & A2A
│   ├── setup.ts                  # Configuration Vitest (mocks, env)
│   └── tsconfig.json             # Config TS tests
├── extensions/                   # Extensions Shopify (Theme App Extension)
│   └── ai-attribution-theme/     # Extension d'attribution AI
│       ├── blocks/
│       │   └── ai_tracking.liquid  # Bloc App Embed (schema only)
│       ├── assets/
│       │   └── ai_tracking.js      # Code JS séparé
│       └── shopify.extension.toml  # Config extension
├── .github/                      # GitHub Actions CI/CD
│   └── workflows/
│       └── ci.yml                # Pipeline: lint, test, build, deploy
├── observability/                # Configuration observabilité
│   ├── grafana/                  # Dashboards Grafana (JSON)
│   ├── loki/                     # Configuration Loki (log aggregation)
│   └── otel-collector.yaml       # Config OpenTelemetry Collector
├── dist/                         # Code backend compilé (généré)
├── node_modules/                 # Dépendances NPM
├── Dockerfile                    # Image Docker multi-stage
├── fly.toml                      # Configuration Fly.io
├── railway.json                  # Configuration Railway
├── vitest.config.ts              # Configuration Vitest (unit/integration/API)
├── playwright.config.ts          # Configuration Playwright (E2E)
├── .dockerignore                 # Fichiers exclus du build Docker
├── .gitignore                    # Fichiers exclus de Git
├── .env.example                  # Variables d'environnement exemple
├── .env.production.example       # Variables production complètes
├── package.json                  # Dépendances et scripts NPM
├── tsconfig.json                 # Configuration TypeScript
└── README.md                     # Documentation principale
```

---

## 📂 Détail des Fichiers

### `/src` - Code Source Principal

#### `index.ts` (2.1 KB)
**Point d'entrée de l'application**
- Charge les variables d'environnement
- Initialise le `ShopifyClient`
- Démarre le serveur MCP avec configuration
- Expose les routes HTTP/SSE

#### `mcp/mcpServer.ts`
**Serveur MCP (Model Context Protocol) principal** (anciennement `src/mcpServer.ts`, maintenant dans `src/mcp/`)
- Implémente le protocole MCP pour agents IA
- Transport SSE (Server-Sent Events) et Stdio
- **Middleware pino-http** pour logging structuré
- **Rate limiting** : 100 req/min sur `/mcp/message`, 10 req/min sur auth
- **MCP API Key** : Obligatoire en production (crash au démarrage si absent), comparaison constant-time (`crypto.timingSafeEqual`)
- **Merchant Registry integration** : `seedMerchantFromEnv()` au démarrage, session binding sur `/mcp/sse`
- **RedisCatalogProvider** : Injecté automatiquement comme data provider par défaut
- Routes Express pour :
  - `/mcp/sse` - Connexion SSE temps réel (auth API key + merchant binding)
  - `/mcp/message` - Messages MCP (rate limited + merchant authorization pre-SDK)
  - `/health` - Health check
  - `/llms.txt` - Flux llms.txt
  - `/feeds/openai-products.json` - Flux OpenAI
  - `/a2a/inbox` - Messages Agent-to-Agent (auth API key + 501 en prod pour stubs)
  - `/a2a/capabilities` - Capacités A2A
  - `/api/auth` - OAuth Shopify App
  - `/api/auth/callback` - Callback OAuth + billing + déclenchement audit catalogue
  - `/api/webhooks` - Webhooks Shopify + GDPR
  - `/api/dashboard/stats` - Stats ROI (protégé par `validateAuthenticatedSession`)
  - `/api/billing/callback` - Callback confirmation facturation (validation format shop)
  - `/.well-known/ucp` - Découverte UCP (manifest capabilities/extensions)
  - `/*` - Sert le frontend Polaris (`frontend/dist/`) en statique avec fallback SPA
- Outils MCP exposés (**multi-tenant** : `merchant_domain` obligatoire) :
  - `search_catalog` - Recherche produits
  - `create_checkout_session` - Création checkout
  - `complete_checkout` - Finalisation commande (AP2 token vérifié)
  - `list_active_promotions` - Promotions actives
- Interfaces `CatalogDataProvider` et `CheckoutProvider` accept `merchantDomain` en premier paramètre
- **Merchant authorization pre-SDK** : `authorizeMerchantForMessage()` intercepte les tool calls avant le SDK MCP
- Vérification AP2 (Agent Payment Protocol v2) — toujours enforcé (skip supprimé)
- Configuration CORS sécurisée (`ALLOWED_ORIGINS`, wildcard interdit avec credentials)
- **Sécurisation API Dashboard** : `validateAuthenticatedSession()` middleware Shopify + `getShopifyClientForMerchant()` dynamique

#### `shopifyClient.ts` (35 KB)
**Client GraphQL Shopify**
- **Admin API** : Produits, commandes, `orderMarkAsPaid`, metafields set
- **Storefront API** : Création de paniers (`createCart`)
- **Shopify Payments** : Intégration paiements via Shopify Billing API
- **Anti-Rejeu AP2** : Vérification `idempotencyKey` via Redis avant traitement (TTL 24h)
- Gestion du rate limiting avec retry exponentiel
- Méthodes principales :
  - `getProducts()` - Liste des produits avec metafields
  - `getProductById()` - Détails produit
  - `getCustomerById()` - Données client (email, nom)
  - `getRecentOrders()` - 100 dernières commandes pour stats
  - `createCart()` - Création panier (Storefront API)
  - `createDraftOrder()` - Brouillon de commande
  - `completeDraftOrder()` - Finalisation commande
  - `completeCheckoutWithToken()` - Checkout avec paiement Shopify Payments + anti-rejeu idempotent
  - `setMetafields()` - Écriture metafields produits (utilisé par le Catalog Auditor)

#### `shopifyApp.ts` (8 KB)
**Configuration Shopify App officielle**
- OAuth automatique via `@shopify/shopify-app-express`
- Stockage sessions Redis (`RedisSessionStorage`)
- Configuration Shopify Billing API :
  - 4 plans : Free, Starter ($9.99), Growth ($23.99), Enterprise ($99.99)
  - Gestion des abonnements Shopify
- **Webhooks GDPR** (requis App Store) :
  - `CUSTOMERS_DATA_REQUEST`
  - `CUSTOMERS_REDACT`
  - `SHOP_REDACT`
- Fonctions :
  - `createShopifyApp()` - Initialisation app
  - `ensureBilling()` - Force approbation plan
  - `recordUsageCharge()` - Enregistre frais d'utilisation
  - `gdprWebhookHandlers` - Handlers GDPR

#### `semanticEngine.ts` (8.8 KB)
**Moteur de normalisation sémantique via Claude**
- **Intégration Anthropic Claude** pour extraction structurée
- Framework "Fact-Feel-Proof" pour descriptions produits
- Utilise `process.env.ANTHROPIC_API_KEY` automatiquement via `dotenv`
- Tool-use Claude pour extraction JSON typée
- Méthodes :
  - `processProduct()` - Traite un produit
  - `processBatch()` - Traitement par lots
  - `createSemanticEngine()` - Factory avec env auto-config

---

### `/src/auth` - Authentification

#### `identityProvider.ts` (18 KB)
**Serveur OAuth 2.0 + PKCE**
- Routes `/authorize`, `/token`, `/revoke`, `/userinfo`
- **Rate limiting** : 10 req/min sur `/authorize` et `/token`
- Support PKCE (Proof Key for Code Exchange)
- Validation client via allowlist (`OAUTH_APPROVED_CLIENT_IDS`)
- **Validation redirect_uri** via `OAUTH_ALLOWED_REDIRECT_URIS`
- **Validation scopes stricte** : rejet 400 si scope non supporté
- **Protection CSRF** : vérification state dans `/oauth/complete-auth`
- Stockage codes/tokens dans Redis
- **Authentification sécurisée** : Plus de TEST_USER, exige vrai `customer_id`
- **Endpoint `/userinfo`** : récupère email/nom depuis Shopify Customer API
- Intégration **Shopify Multipass** pour SSO
- Classe `ShopifyMultipass` : chiffrement AES-128-CBC + HMAC-SHA256

---

### `/src/billing` - Facturation

#### `shopifyBillingService.ts` (7.4 KB)
**Service de facturation Shopify**
- Gestion des 4 plans Shopify Billing API
- Suivi des abonnements actifs par marchands
- Intégration Shopify Payments
- Méthodes :
  - `selectPlan()` - Sélection plan (Free, Starter, Growth, Enterprise)
  - `getActivePlan()` - Plan actif du marchand
  - `recordUsageCharge()` - Enregistre frais supplémentaires
  - `cancelSubscription()` - Annulation abonnement

---

### `/src/cache` - Cache Distribué

#### `redisClient.ts` (8 KB)
**Client Redis générique**
- Classe `RedisStore<T>` - Store typé avec TTL
- **`setNX()` atomique** : `SET key value EX ttl NX` pour déduplication et verrouillage
- Support `REDIS_URL` pour cloud providers (Upstash, etc.) avec détection TLS automatique
- Stores préconfigurés :
  - `oauthCodeStore` - Codes OAuth (TTL: 10 min)
  - `accessTokenStore` - Tokens (TTL: 1h)
  - `feedCacheStore` - Cache flux (TTL: 15 min)
  - `partnerConfigStore` - Config partenaires (TTL: 24h)
  - `semanticIndexStore` - Index sémantique produits (TTL: 7 jours)
  - `idempotencyStore` - Anti-rejeu paiements AP2 (TTL: 24h)
- Configuration via `REDIS_URL` ou variables individuelles (`REDIS_HOST`, `REDIS_PORT`, etc.)

---

### `/src/feeds` - Syndication Catalogue

#### `feedGenerator.ts` (7.8 KB)
**Générateur de flux produits**
- `generateLlmsTxt()` - Flux llms.txt (découverte agents)
- `generateOpenAIFeed()` - Flux JSON OpenAI (Agentic Commerce Protocol)
- Cache Redis avec TTL configurable
- Support génération asynchrone pour gros catalogues
- Directives marchands personnalisables

---

### `/src/schemas` - Validation Zod

#### `mcp.schemas.ts` (3.5 KB)
**Schémas des outils MCP** (tous incluent `merchant_domain` obligatoire)
- `SearchCatalogInputSchema` - Recherche catalogue
- `CreateCheckoutSessionInputSchema` - Session checkout
- `CompleteCheckoutInputSchema` - Finalisation (+ `idempotency_key`)
- `ListActivePromotionsInputSchema` - Promotions actives

#### `a2a.schemas.ts` (2.3 KB)
**Schémas protocole Agent-to-Agent**
- `A2AMessageSchema` - Format message A2A
- Intents supportés : `VERIFY_COMPATIBILITY`, `CHECK_LOYALTY_STATUS`, `REQUEST_HUMAN_HANDOFF`

#### `semantic.schemas.ts` (4.2 KB)
**Schémas sémantiques UCP**
- Validation des structures de données normalisées

---

### `/src/tracking` - Attribution AI

#### `ai-attribution.liquid` (5.4 KB)
**Script Liquid d'attribution**
- Injection dans thème Shopify
- Capture UTM params (`utm_source=ai_agent`)
- Interception fetch/XHR sur `/cart/add.js`
- Injection attributs panier pour tracking

---

### `/src/types` - Types TypeScript

#### `shopify.types.ts` (5.5 KB)
- `ShopifyConfig` - Configuration client (Admin + Storefront tokens)
- `Product`, `Variant`, `CartResponse`
- Types GraphQL responses

#### `ucp.types.ts` (2.9 KB)
- `UCPCatalogItem` - Item catalogue normalisé
- `UCPCheckoutSession` - Session checkout UCP
- `UCPPrice`, `UCPMerchantReturnPolicy`

#### `semantic.types.ts` (2.1 KB)
- `SemanticEngineOutput` - Sortie moteur sémantique
- `ReturnPolicy`, `ShippingInfo`

---

### `/src/utils` - Utilitaires

#### `logger.ts` (3.5 KB)
**Logging structuré avec Pino**
- Format JSON pour agrégation (ELK, Datadog, CloudWatch)
- **Redaction automatique** des champs sensibles :
  - `Authorization`, `token`, `accessToken`, `clientSecret`
  - `cookie`, `password`, `secret`, `code_verifier`
  - `customer_id`, `state`, `paymentToken`, `credential`
  - `email`, `first_name`, `last_name`
- Middleware `pino-http` pour logs HTTP automatiques
- Niveaux configurables via `LOG_LEVEL`

---

### `/src/services` - Services Métier

#### `merchantRegistry.ts` (10 KB)
**Registre multi-tenant et gestion sessions**
- `MerchantRecord` : credentials, `authorizedAgentIds`, `enabled`
- `SessionMerchantBinding` : liaison session SSE ↔ marchands autorisés
- **ShopifyClient pool** : cache mémoire par `storeDomain`, invalidé au changement de credentials
- Redis stores : `merchant:config` (TTL 30j), `merchant:session` (TTL 24h)
- Méthodes :
  - `registerMerchant()` / `unregisterMerchant()` - Gestion marchands
  - `bindSessionToMerchants()` / `unbindSession()` - Liaison session
  - `authorizeMerchantAccess()` - Vérification autorisation session/marchand
  - `getShopifyClientForMerchant()` - Client poolé par domaine
  - `seedMerchantFromEnv()` - Seeding depuis variables d’environnement
  - `isMerchantAuthEnforced()` - Enforcement en production uniquement

#### `catalogAuditor.ts` (15 KB)
**Audit sémantique automatique des catalogues**
- Déclenché automatiquement post-onboarding (OAuth callback)
- Traitement par lots avec respect des rate limits (Shopify + Anthropic)
- Écriture résultats en metafields Shopify + index Redis
- Config : `batchSize`, `batchDelayMs`, `itemDelayMs`, `forceReprocess`
- Méthodes :
  - `runCatalogAudit()` - Audit synchrone complet
  - `triggerCatalogAuditAsync()` - Fire-and-forget pour callback
  - `isAuditInProgress()` - Vérification état

#### `redisCatalogProvider.ts` (8 KB)
**Fournisseur de catalogue indexé sémantiquement**
- Implémente `CatalogDataProvider` pour le MCP server
- Recherche keyword-based sur titre, description, variantes
- Utilise `semanticIndexStore` Redis pour données enrichies
- Fallback vers données brutes Shopify si pas d’index sémantique
- Injecté automatiquement au démarrage du serveur MCP

---

### `/src/webhooks` - Webhooks Shopify

#### `shopifyWebhooks.ts` (5.6 KB)
**Gestionnaire webhooks Shopify**
- Validation HMAC-SHA256
- Routes pour events Shopify
- Webhook `orders/paid` pour attribution
- Logging structuré avec Pino

#### `orderEventDispatcher.ts` (10 KB)
**Dispatcher d'événements commandes**
- Détection attribution AI via attributs panier
- Calcul et enregistrement tracking
- Intégration avec Shopify Billing API
- Logging structuré avec Pino

---

## 📂 Extensions Shopify

### `/extensions/ai-attribution-theme`

#### `shopify.extension.toml` (201 B)
**Configuration extension thème**
```toml
api_version = "2025-01"
[[extensions]]
type = "theme"
name = "AI Agent Attribution"
handle = "ai-attribution-theme"
```

#### `blocks/ai_tracking.liquid` (6 KB)
**App Embed Block**
- Script JavaScript d'attribution
- Schéma Shopify pour personnalisation :
  - `enable_tracking` - Activer/désactiver
  - `debug_mode` - Logs console
  - `custom_utm_source` - Source UTM custom

---

## 📄 Fichiers de Configuration

### `package.json`
**Dépendances principales** :
- `@modelcontextprotocol/sdk` - SDK MCP
- `@shopify/shopify-app-express` - Shopify App framework
- `@shopify/shopify-api` - API Shopify
- `express` - Serveur HTTP
- `express-rate-limit` - Protection anti-DDoS
- `helmet` - En-têtes HTTP sécurisés
- `ioredis` - Client Redis
- `pino` / `pino-http` - Logging structuré haute performance
- `zod` - Validation schémas

### `tsconfig.json`
- Target: ES2022
- Module: NodeNext
- Strict mode activé
- Output: `./dist`

### `Dockerfile`
**Build multi-stage** :
1. Stage `builder` - Compilation TypeScript
2. Stage `runner` - Image production minimale
- Base: `node:20-alpine`
- User non-root (UID 1001)
- Port exposé: 3000

### `.env.example`
**Variables d'environnement requises** :
```env
SHOPIFY_STORE_DOMAIN=
SHOPIFY_ACCESS_TOKEN=
SHOPIFY_STOREFRONT_ACCESS_TOKEN=
SHOPIFY_API_KEY=
SHOPIFY_API_SECRET=
REDIS_HOST=
OAUTH_APPROVED_CLIENT_IDS=
ALLOWED_ORIGINS=
```

---

## 🔄 Flux de Données

### Flow MCP (Model Context Protocol)

```
┌─────────────────┐     ┌──────────────────┐     ┌───────────────────┐     ┌─────────────────┐
│   Agent IA      │────▶│ mcpTransport.ts  │────▶│   mcpServer.ts    │────▶│ mcpToolHandlers │
│ (ChatGPT/Claude)│     │  (SSE + Auth)   │     │   (SDK MCP)       │     │     .ts         │
└─────────────────┘     └──────────────────┘     └───────────────────┘     └─────────────────┘
                                                            │                        │
                                                            ▼                        ▼
                                                ┌───────────────────┐     ┌─────────────────┐
                                                │     Services      │────▶│  Shopify API    │
                                                │ (catalog, billing)│     │ (Admin/Storefront)
                                                └───────────────────┘     └─────────────────┘
```

### Flow OAuth (Authentification Shopify)

```
┌─────────────────┐     ┌──────────────────┐     ┌────────────────────┐     ┌─────────────────┐
│   Marchand      │────▶│  loginRoutes.ts  │────▶│    shopifyApp.ts   │────▶│ identityProvider│
│   (Browser)     │     │  (/api/auth)     │     │  (OAuth config)    │     │       .ts       │
└─────────────────┘     └──────────────────┘     └────────────────────┘     └─────────────────┘
                                                            │                        │
                                                            ▼                        ▼
                                                ┌───────────────────┐     ┌─────────────────┐
                                                │ Redis Session     │     │  Shopify OAuth  │
                                                │     Store         │     │   (External)    │
                                                └───────────────────┘     └─────────────────┘
```

### Flow Billing (Facturation Hybride)

```
┌─────────────────┐     ┌─────────────────────┐     ┌──────────────────────┐     ┌─────────────────┐
│   shopifyApp    │────▶│ hybridBilling    │────▶│ billingRepository  │────▶│     Prisma      │
│      .ts        │     │   Service.ts     │     │        .ts         │     │   (PostgreSQL)  │
└─────────────────┘     └─────────────────────┘     └──────────────────────┘     └─────────────────┘
                              │                                                   │
                              ▼                                                   ▼
                  ┌─────────────────────┐                         ┌─────────────────┐
                  │ Shopify Billing API │                         │   Redis Cache   │
                  │   (Subscriptions)   │                         │  (Usage data)   │
                  └─────────────────────┘                         └─────────────────┘
```

### Flow Attribution (Tracking AI)

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Theme Script   │────▶│ Order Webhook    │────▶│ Billing Service │
│ (Attribution)   │     │ (AI Detection)   │     │ (Commissions)   │
└─────────────────┘     └──────────────────┘     └─────────────────┘
```

---

## 🌐 API Endpoints

### Endpoints Publics

| Route | Méthode | Description |
|-------|---------|-------------|
| `/health` | GET | Health check (liveness probe) |
| `/ready` | GET | Readiness probe (DB + Redis) |
| `/llms.txt` | GET | Flux llms.txt pour agents IA |
| `/feeds/openai-products.json` | GET | Flux JSON OpenAI |
| `/.well-known/ucp` | GET | Découverte UCP (capabilities) |

### Endpoints MCP (Agent IA)

| Route | Méthode | Auth | Description |
|-------|---------|------|-------------|
| `/mcp/sse` | GET | API Key | Connexion SSE temps réel |
| `/mcp/message` | POST | API Key | Messages MCP (rate limited 100/min) |
| `/a2a/inbox` | POST | API Key | Messages Agent-to-Agent |
| `/a2a/capabilities` | GET | - | Capacités A2A |

### Endpoints OAuth (`/api/auth/*`)

| Route | Méthode | Description |
|-------|---------|-------------|
| `/api/auth` | GET | Initiation OAuth Shopify |
| `/api/auth/callback` | GET | Callback OAuth + billing |
| `/oauth/authorize` | GET | Autorisation OAuth 2.0 + PKCE |
| `/oauth/token` | POST | Échange code → token |
| `/oauth/revoke` | POST | Révocation token |
| `/oauth/userinfo` | GET | Infos utilisateur (protégé) |

### Endpoints Admin (`/admin/*`)

| Route | Méthode | Auth | Description |
|-------|---------|------|-------------|
| `/admin/merchants` | GET | Admin JWT | Liste marchands enregistrés |
| `/admin/merchants/:id` | GET | Admin JWT | Détail marchand |
| `/admin/merchants/:id/disable` | POST | Admin JWT | Désactiver marchand |
| `/admin/merchants/:id/enable` | POST | Admin JWT | Réactiver marchand |
| `/admin/analytics/overview` | GET | Admin JWT | Vue d'ensemble analytics |
| `/admin/analytics/revenue` | GET | Admin JWT | Revenus par période |
| `/admin/billing/usage` | GET | Admin JWT | Usage facturation global |
| `/admin/system/health` | GET | Admin JWT | Santé système détaillée |

### Endpoints Dashboard Marchand (`/api/dashboard/*`)

| Route | Méthode | Auth | Description |
|-------|---------|------|-------------|
| `/api/dashboard/stats` | GET | Shopify Session | Stats ROI (revenue, orders, period) |
| `/api/dashboard/billing` | GET | Shopify Session | Plan actif + usage |
| `/api/dashboard/billing/upgrade` | POST | Shopify Session | Upgrade plan |
| `/api/dashboard/catalog/status` | GET | Shopify Session | Status audit catalogue |
| `/api/dashboard/catalog/reindex` | POST | Shopify Session | Relancer indexation |
| `/api/dashboard/settings` | GET | Shopify Session | Configuration marchand |
| `/api/dashboard/settings` | PUT | Shopify Session | Mise à jour config |
| `/api/dashboard/agents` | GET | Shopify Session | Agents autorisés |
| `/api/dashboard/agents` | POST | Shopify Session | Autoriser nouvel agent |

### Endpoints Webhooks (`/api/webhooks/*`)

| Route | Méthode | Auth | Description |
|-------|---------|------|-------------|
| `/api/webhooks/orders/paid` | POST | HMAC-SHA256 | Commande payée (attribution) |
| `/api/webhooks/products/update` | POST | HMAC-SHA256 | Mise à jour produit |
| `/api/webhooks/customers/data_request` | POST | HMAC-SHA256 | GDPR data request |
| `/api/webhooks/customers/redact` | POST | HMAC-SHA256 | GDPR customer redact |
| `/api/webhooks/shop/redact` | POST | HMAC-SHA256 | GDPR shop redact |

---

## 🔒 Sécurité

| Composant | Mécanisme |
|-----------|-----------|
| OAuth | PKCE + Client allowlist + Rate limiting (10 req/min) |
| AP2 | Vérification tokens + Shopify Payments |
| Anti-Rejeu | `idempotencyStore` Redis (TTL 24h) - vérifie `idempotency_key` avant traitement |
| MCP API Key | Obligatoire en production (crash startup sans), `crypto.timingSafeEqual` |
| Merchant Auth | Session binding Redis, `authorizeMerchantForMessage()` pre-SDK |
| Agent Allowlist | `authorizedAgentIds` par marchand, vérifié à la connexion SSE |
| Multi-Tenant | `merchant_domain` obligatoire sur tous les outils MCP |
| A2A Production | Intents stub retournent 501 en production |
| Webhooks | HMAC-SHA256 validation |
| Sessions | Redis avec TTL |
| CORS | `ALLOWED_ORIGINS` whitelist |
| Multipass | AES-128-CBC + HMAC-SHA256 |
| Rate Limiting | `/authorize`, `/token` (10/min), `/mcp/message` (100/min) |
| Logging | Pino JSON avec redaction champs sensibles |
| GDPR | Webhooks `CUSTOMERS_DATA_REQUEST`, `CUSTOMERS_REDACT`, `SHOP_REDACT` |

---

## 📊 Variables d'Environnement

```env
# Shopify
SHOPIFY_STORE_DOMAIN=mystore.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxx              # Admin API
SHOPIFY_STOREFRONT_ACCESS_TOKEN=xxx         # Storefront API
SHOPIFY_API_KEY=xxx                         # App Key
SHOPIFY_API_SECRET=xxx                      # App Secret

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0
REDIS_KEY_PREFIX=agentic:
REDIS_TLS=false

# OAuth
OAUTH_APPROVED_CLIENT_IDS=chatgpt,claude,gemini
OAUTH_ALLOWED_REDIRECT_URIS=https://chatgpt.com/callback,https://claude.ai/callback
OAUTH_LOGIN_URL=/login

# Sécurité
ALLOWED_ORIGINS=https://chatgpt.com,https://claude.ai

# MCP API Key
MCP_API_KEY=xxx                             # OBLIGATOIRE en production (protects SSE/A2A)

# Logging
LOG_LEVEL=info                              # debug, warn, error
```

---

## 💻 Dashboard Frontend

### Stack technique
- **Vite** : Build tool (dev server + production build)
- **React 18** : UI framework
- **TypeScript** : Typage strict
- **Shopify Polaris 13** : Design system Shopify
- **App Bridge React v3** : Intégration iframe Shopify Admin avec `Provider`

### `frontend/src/App.tsx`
**Composant racine**
- `AppProvider` Polaris avec `frTranslations` (interface française)
- `Provider` App Bridge v3 avec config dynamique (`apiKey`, `host`, `forceRedirect`)
- Charge les styles Polaris CSS

### `frontend/src/Dashboard.tsx`
**Dashboard principal** (3 sections Grid-only)
1. **Performance IA** : `ai_attributed_revenue` + `ai_attributed_orders` avec période
2. **Facturation (Hybrid Billing)** : Abonnement (19.99$), commission, badge ROI%, plafond restant
3. **Instructions** : Banner Polaris indiquant d'activer l'App Embed "AI Agent Attribution"

- **Fetch authentifié** : `useAuthenticatedFetch()` (App Bridge v3) → token injecté automatiquement
- Le token est vérifié côté serveur par `validateAuthenticatedSession()`
- **Bouton "Actualiser"** : `primaryAction` de Page pour rafraîchir les stats
- **Bouton "Réessayer"** : affiché en cas d'erreur
- États : loading (Skeleton), error (Banner critical + retry), data (Grid/Card)
- Composants Polaris : `Page`, `Card`, `Grid`, `Badge`, `Banner`, `Text`, `BlockStack`, `InlineStack`, `Button`

### `frontend/src/env.d.ts`
- Déclaration `VITE_SHOPIFY_API_KEY` pour typage TypeScript

### Serving
- **Dev** : Vite proxy `/api` → `localhost:3000`
- **Prod** : Express sert `frontend/dist/` en statique avec fallback `index.html` pour SPA routing

---

## 🏷️ Extension de Thème (AI Attribution)

### Structure
```
extensions/ai-attribution-theme/
├── blocks/ai_tracking.liquid    # Bloc App Embed (schema uniquement)
├── assets/ai_tracking.js        # Code JS séparé
└── shopify.extension.toml       # Configuration extension
```

### `blocks/ai_tracking.liquid`
- Contient uniquement `{% comment %}` et `{% schema %}`
- Le schema référence `"javascript": "ai_tracking.js"` pour charger le JS séparé
- Zéro balise `<script>` inline (conformité App Store)

### `assets/ai_tracking.js`
**Fonctionnalités** :
- Extraction et stockage UTM params (sessionStorage)
- Validation regex sécurisée des valeurs UTM
- Interception `fetch()` et `XMLHttpRequest` sur `/cart/add.js` et `/cart/update.js`
- Injection automatique des attributs `ai_attribution_*` dans le panier
- Activation uniquement si `utm_source=ai_agent`

---

## 🛠️ TODO

| Composant | Status |
|-----------|--------|
| Backend MCP/OAuth/Shopify Billing | ✅ Complet |
| Dashboard Polaris + App Bridge v3 | ✅ Complet |
| Extension Thème (JS séparé) | ✅ Complet |
| API Dashboard sécurisée | ✅ Complet |
| UCP Discovery (`/.well-known/ucp`) | ✅ Complet |
| Merchant Registry multi-tenant | ✅ Complet |
| Catalog Auditor (enrichissement sémantique) | ✅ Complet |
| Redis Catalog Provider | ✅ Complet |
| Shopify Billing (4 plans) | ✅ Complet |
| Security Hardening (API key, merchant auth, constant-time) | ✅ Complet |
| Page `/login` | ⏳ Implémenter (React/Remix + Shopify Customer Account API) |

---

## 🔀 Multi-Tenant

L'architecture est multi-tenant : chaque requête MCP spécifie un `merchant_domain` permettant :
- Chargement dynamique du token Shopify depuis Redis (`sessionRedisStore`)
- Instanciation d'un `ShopifyClient` spécifique au marchand
- Isolation complète des données entre marchands

**Interfaces concernées** :
- `CatalogDataProvider.searchProducts(merchantDomain, query, maxResults)`
- `CatalogDataProvider.getProductUrl(merchantDomain, productId)`
- `CatalogDataProvider.getActivePromotions(merchantDomain)`
- `CatalogDataProvider.fetchAllProducts(merchantDomain)`
- `CheckoutProvider.createCart(merchantDomain, lineItems, discountCodes)`
- `CheckoutProvider.completeCheckoutWithToken(merchantDomain, input)`

---

## 🔁 Anti-Rejeu AP2

Protection contre les doubles débits via `idempotency_key` :
1. Vérification dans `idempotencyStore` Redis avant tout traitement
2. Si clé existante → retour immédiat de la réponse cachée
3. Si clé absente → traitement commande + stockage résultat (TTL 24h)

---

---

## 🧪 Tests

### Structure des tests

```
tests/
├── unit/                    # Tests unitaires Vitest (20+ fichiers)
│   ├── shopifyClient.test.ts
│   ├── semanticEngine.test.ts
│   ├── billing.test.ts
│   ├── merchantRegistry.test.ts
│   ├── catalogAuditor.test.ts
│   └── ...                  # Autres tests unitaires
├── api/                     # Tests API Vitest + Supertest
│   ├── health.test.ts
│   ├── mcp.test.ts
│   ├── notifications.test.ts
│   └── webhooks.test.ts
├── integration/             # Tests d'intégration
│   └── mcp-flow.test.ts
├── contract/                # Tests de contrat
│   ├── mcp-tools.test.ts
│   └── ucp-capabilities.test.ts
├── e2e/                     # Tests E2E Playwright
│   ├── health.spec.ts       # /health, /.well-known/*
│   ├── billing.spec.ts      # Tests facturation
│   ├── mcp-server.spec.ts   # Tests serveur MCP
│   ├── security.spec.ts     # Tests sécurité
│   └── analytics-a2a.spec.ts # Tests analytics & A2A
├── setup.ts                 # Configuration Vitest (mocks, env)
└── tsconfig.json            # Config TS tests
```

### Commandes

```bash
# Tests unitaires (Vitest)
npm run test:unit

# Tests API (Vitest + Supertest)
npm run test:api

# Tests d'intégration
npm run test:integration

# Tests de contrat
npm run test:contract

# Tous les tests Vitest
npm run test

# Tests E2E (Playwright)
npm run test:e2e

# Tests E2E avec UI
npm run test:e2e:ui

# Couverture de code
npm run test:coverage

# Tous les tests (Vitest + Playwright)
npm run test:all
```

---

## 🔄 CI/CD Pipeline

### GitHub Actions (`.github/workflows/ci.yml`)

| Job | Trigger | Actions |
|-----|---------|--------|
| `lint-and-test` | Push/PR | npm ci, build, test:unit, test:api |
| `test-coverage` | Après lint | Coverage + upload Codecov |
| `e2e-tests` | Push main | Playwright + Redis service |
| `docker-build` | Après lint | Build image Docker |
| `deploy-railway` | Push main | Deploy automatique Railway |

### Secrets GitHub requis

```
RAILWAY_TOKEN          # Token API Railway
SHOPIFY_ACCESS_TOKEN   # Pour tests d'intégration
ANTHROPIC_API_KEY      # Pour tests d'intégration
```

---

## � Observabilité

### Stack Technique

| Composant | Technologie | Rôle |
|-----------|-------------|------|
| **Instrumentation** | OpenTelemetry SDK | Traces, métriques, contexte distribué |
| **Logging** | Pino + pino-http | Logs structurés JSON haute performance |
| **Traces** | Grafana Tempo | Stockage et requêtage des traces |
| **Métriques** | Grafana Cloud | Prometheus-compatible metrics |
| **Logs** | Grafana Loki | Agrégation et recherche logs |
| **Dashboards** | Grafana | Visualisation unifiée |
| **Alerting** | Grafana Alerting | Alertes basées sur métriques/logs |

### Architecture Observabilité

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Application   │────▶│ OTel Collector   │────▶│  Grafana Cloud  │
│   (Express)     │     │ (otel-collector) │     │  (Tempo/Loki)   │
└─────────────────┘     └──────────────────┘     └─────────────────┘
        │                                               │
        │ Pino logs                                     ▼
        │                                    ┌─────────────────────┐
        └───────────────────────────────────▶│  Grafana Dashboards │
                                             │  (Visualisation)    │
                                             └─────────────────────┘
```

### Configuration OpenTelemetry (`src/lib/telemetry.ts`)

```typescript
// Initialisation au démarrage (avant imports)
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';

const sdk = new NodeSDK({
  serviceName: 'agentic-commerce-engine',
  traceExporter: new OTLPTraceExporter({
    url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  }),
  metricReader: new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter(),
  }),
});
```

### Métriques Exposées

| Métrique | Type | Description |
|----------|------|-------------|
| `http_requests_total` | Counter | Nombre total de requêtes HTTP |
| `http_request_duration_seconds` | Histogram | Latence des requêtes |
| `mcp_tool_calls_total` | Counter | Appels outils MCP par type |
| `mcp_sse_connections_active` | Gauge | Connexions SSE actives |
| `shopify_api_calls_total` | Counter | Appels API Shopify |
| `shopify_api_rate_limit_remaining` | Gauge | Quota API restant |
| `billing_revenue_total` | Counter | Revenus cumulés |
| `catalog_audit_duration_seconds` | Histogram | Durée audit catalogue |
| `redis_connections_active` | Gauge | Connexions Redis actives |

### Logging Structuré (Pino)

```typescript
// Format de log standard
{
  "level": 30,
  "time": 1711843200000,
  "pid": 1234,
  "hostname": "pod-abc123",
  "reqId": "req-uuid",
  "traceId": "abc123def456",     // Corrélation OTel
  "spanId": "span789",
  "merchantDomain": "store.myshopify.com",
  "msg": "MCP tool call completed",
  "tool": "search_catalog",
  "duration": 145
}
```

### Variables d'Environnement Observabilité

```env
# OpenTelemetry
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <base64>
OTEL_SERVICE_NAME=agentic-commerce-engine
OTEL_RESOURCE_ATTRIBUTES=deployment.environment=production

# Grafana Cloud
GRAFANA_CLOUD_API_KEY=xxx
GRAFANA_LOKI_URL=https://logs.grafana.net

# Logging
LOG_LEVEL=info                  # debug, warn, error
LOG_FORMAT=json                 # json ou pretty (dev)
```

### Dossier `observability/`

```
observability/
├── grafana/
│   ├── dashboards/
│   │   ├── mcp-overview.json       # Vue d'ensemble MCP
│   │   ├── billing-metrics.json    # Métriques facturation
│   │   └── system-health.json      # Santé système
│   └── alerts/
│       ├── high-latency.yaml       # Alerte latence
│       └── error-rate.yaml         # Alerte taux d'erreur
├── loki/
│   └── loki-config.yaml            # Config Loki local (dev)
└── otel-collector.yaml             # Config OpenTelemetry Collector
```

---

## �🚀 Déploiement

### Options supportées

| Plateforme | Fichier config | Commande |
|------------|----------------|----------|
| **Railway** | `railway.json` | `railway up` |
| **Fly.io** | `fly.toml` | `fly deploy` |
| **Docker** | `Dockerfile` | `docker build && docker run` |

### Variables d'environnement requises

```env
# Obligatoire
SHOPIFY_STORE_DOMAIN=xxx.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxx
SHOPIFY_API_KEY=xxx
SHOPIFY_API_SECRET=xxx
ANTHROPIC_API_KEY=sk-ant-xxx

# Recommandé
REDIS_URL=redis://xxx
ALLOWED_ORIGINS=https://your-domain.com
NODE_ENV=production
```

---

## 📦 Dépendances Principales

### Backend

| Package | Version | Usage |
|---------|---------|-------|
| `@modelcontextprotocol/sdk` | ^1.0.0 | Protocole MCP |
| `@shopify/shopify-api` | ^11.14.1 | API Shopify |
| `@shopify/shopify-app-express` | ^6.0.5 | Shopify App framework |
| `@anthropic-ai/sdk` | ^0.32.0 | Claude API |
| `express` | ^5.2.1 | Serveur HTTP |
| `ioredis` | ^5.9.3 | Client Redis |
| `zod` | ^3.23.0 | Validation |
| `pino` | ^10.3.1 | Logging |
| `helmet` | ^8.1.0 | Sécurité HTTP |
| `dotenv` | latest | Variables d'environnement |

### Frontend

| Package | Usage |
|---------|-------|
| `react` | UI framework |
| `@shopify/polaris` | Design system |
| `@shopify/app-bridge-react` | Intégration Shopify Admin |
| `vite` | Build tool |

### Dev/Test

| Package | Usage |
|---------|-------|
| `vitest` | Tests unitaires/API/intégration/contrat |
| `@playwright/test` | Tests E2E |
| `supertest` | Tests API HTTP |
| `typescript` | Typage |

---

---

## Production Readiness — Audit 31 mars 2026

### Status : NON PRÊT (score 3.5/10)

### Blockers identifiés

| # | Blocker | Sévérité | Effort |
|---|---------|----------|--------|
| 1 | Secrets exposés dans `.env` commité (Shopify API Key/Secret, DB credentials) | CRITIQUE | 1-2h |
| 2 | 32 tests en échec sur 1278 (20 fichiers) — CI bloquée | CRITIQUE | 4-8h |
| 3 | 42 vulnérabilités npm (2 critiques path-to-regexp ReDoS, 20 high) | CRITIQUE | 1h |
| 4 | PostgreSQL de production non provisionné | BLOQUANT | 30min |
| 5 | Redis de production non provisionné | BLOQUANT | 30min |
| 6 | Variables d'environnement production non configurées | BLOQUANT | 1h |
| 7 | Monitoring non déployé (code OTel écrit, aucun backend connecté) | HAUT | 4h |

### API Keys et services requis (checklist production)

| Service | Variable | Requis | Source |
|---------|----------|--------|--------|
| Shopify Admin API | SHOPIFY_ACCESS_TOKEN | OUI | Shopify Partners → App → API credentials |
| Shopify App | SHOPIFY_API_KEY | OUI | Shopify Partners → App → Client ID |
| Shopify App Secret | SHOPIFY_API_SECRET | OUI | Shopify Partners → App → Client Secret |
| Shopify Storefront | SHOPIFY_STOREFRONT_TOKEN | OUI | Shopify Admin → Storefront API |
| Shopify Domain | SHOPIFY_STORE_DOMAIN | OUI | Format : store.myshopify.com |
| Shopify App URL | SHOPIFY_APP_URL | OUI | URL publique de l'app |
| Anthropic Claude | ANTHROPIC_API_KEY | OUI | console.anthropic.com → API Keys |
| PostgreSQL | DATABASE_URL | OUI | Supabase/Neon/Railway |
| Redis | REDIS_URL | RECOMMANDÉ | Upstash/Railway |
| Encryption PII | PII_ENCRYPTION_KEY | OUI | `openssl rand -base64 32` |
| Audit HMAC | AUDIT_HMAC_SECRET | OUI | `openssl rand -base64 32` |
| MCP API Key | MCP_API_KEY | OUI | `openssl rand -base64 32` |
| Session Secret | SESSION_SECRET | OUI | `openssl rand -base64 32` |
| CORS Origins | ALLOWED_ORIGINS | OUI | URLs frontend autorisées |
| Grafana OTLP | OTEL_EXPORTER_OTLP_ENDPOINT | RECOMMANDÉ | grafana.com |
| Grafana Loki | LOKI_HOST + credentials | RECOMMANDÉ | grafana.com |
| PostHog | POSTHOG_API_KEY | RECOMMANDÉ | posthog.com |
| Sentry | SENTRY_DSN | RECOMMANDÉ | sentry.io |

### Problèmes de compatibilité de versions identifiés

| Package | Version actuelle | Problème |
|---------|-----------------|----------|
| @opentelemetry/* | Mélange v0.214 et v2.6.1 | Risque d'incompatibilité — aligner sur la même release |
| express | ^5.2.1 (beta) | Express 5 n'est pas stable — surveiller les breaking changes |
| @typescript-eslint/* | ^6.0.0 | Version ancienne — mettre à jour vers ^7.0+ |
| ts-node | ^10.9.2 | Problèmes connus avec ESM — considérer tsx |
| path-to-regexp | Vulnérable via Express | ReDoS critique — npm audit fix |

### Tests en échec (32 tests, 20 fichiers)

**Causes racines :**
1. **envValidator refactorisé** sans mise à jour des tests (12 tests) — SHOPIFY_STOREFRONT_TOKEN manquant dans le setup de test
2. **Tests structurels** lisant le source avec fs.readFileSync (15 tests) — cassés par le refactoring du code
3. **Cascade d'échecs** : 8 fichiers de service échouent car l'import déclenche la validation d'environnement
4. **Changements d'API** : notFoundHandler, adaptive sampling, TTL (3 tests)

**Fichiers affectés :**
- src/lib/__tests__/envValidator.test.ts (12 échecs)
- tests/unit/pbkdf2KeyCache.test.ts (15 échecs)
- tests/unit/redisManager.test.ts (2 échecs)
- tests/unit/typedErrors.test.ts (1 échec)
- tests/unit/otelIntegration.test.ts (1 échec)
- tests/unit/recommendationAnalytics.test.ts (1 échec)
- + 14 fichiers en échec par cascade (import déclenche validation env)

### Architecture cible recommandée

```
AI Agents (ChatGPT/Claude/Gemini)
        │ MCP/SSE, A2A, UCP
        ▼
  Cloudflare WAF + CDN
        │
        ▼
  Express App Server (Node.js 20)
  ├── MCP Server (SSE Transport)
  ├── REST API (Dashboard)
  ├── Webhook Handlers (Shopify)
  │
  ├── Service Layer
  │   ├── Recommendation Engine
  │   ├── Semantic Engine (Claude)
  │   ├── Analytics Service
  │   ├── Billing Service
  │   └── Merchant Registry
  │
  └── Repository Layer (Cached: Redis → PostgreSQL)
        │                    │
   PostgreSQL (Durable)   Redis (Cache + Queue + Search)
        │
  External: Shopify API, Claude API, PostHog, Grafana Cloud
```

### Roadmap de mise en production

| Semaine | Actions |
|---------|---------|
| S1 (immédiat) | Rotation secrets, corriger tests, npm audit fix, provisionner infra |
| S2 | Déploiement staging, monitoring Grafana Cloud, smoke tests |
| S3 | Supprimer features hors-scope, empty states UX, onboarding minimal |
| S4 | Premier déploiement production, baseline performance, soumission App Store |

---

*Mis à jour le 31 mars 2026 — v1.3 (Ajout section Production Readiness, audit findings, checklist API keys, roadmap de mise en production)*
