# Architecture - Agentic Commerce Engine

> Adaptateur Commerce Agentique - Plateforme permettant aux agents IA (ChatGPT, Claude, Gemini) d'interagir avec les boutiques Shopify via les protocoles MCP, UCP et A2A.

---

## Fonctionnalites Principales

| Fonctionnalite | Description |
|----------------|-------------|
| **MCP Server** | Model Context Protocol pour agents IA (12+ outils) |
| **UCP Compliance** | Universal Commerce Protocol (catalog, checkout, order) |
| **A2A Messaging** | Agent-to-Agent communication protocol |
| **OAuth 2.0 + PKCE** | Authentification securisee avec rate limiting |
| **Shopify Integration** | Admin API + Storefront API + App Bridge |
| **Semantic Engine** | Normalisation IA des produits via Claude |
| **Hybrid Billing** | Abonnement + commission sur ventes AI |
| **AI Attribution** | Tracking des ventes via UTM params |
| **AP2 Payments** | Agent Payment Protocol avec anti-rejeu |
| **Dashboard Polaris** | Interface marchand React + App Bridge v3 |
| **Feed Generation** | llms.txt + OpenAI JSON feeds |
| **Recommendation Engine** | Hybrid scoring, A/B testing, cold start, explainability |
| **Observability** | OpenTelemetry + Grafana Cloud (traces, metrics, logs) |
| **Security Hardening** | Pre-commit hooks, gitleaks CI, CSRF, Helmet |

---

## Structure des Dossiers

```
agentic-commerce-engine/
src/
  app.ts                    # Configuration Express (middlewares, CORS)
  server.ts                 # Cycle de vie serveur (start/stop)
  startup.ts                # Sequence d'initialisation
  index.ts                  # Point d'entree et exports
  semanticEngine.ts         # Moteur de normalisation semantique (Claude)
  shopifyApp.ts             # Configuration Shopify App (OAuth/Billing/GDPR)
  shopifyClient.ts          # Client GraphQL Shopify (Admin + Storefront)

  auth/                     # Authentification OAuth & Multipass
    identityProvider.ts

  billing/                  # Facturation hybride (abonnement + usage)
    hybridBillingService.ts

  cache/                    # Client Redis pour etat distribue
    redisClient.ts          # Client Redis + RedisStore generique
    redisManager.ts         # Gestion multi-domaines Redis
    encryptedRedisStore.ts  # Store Redis chiffre AES-256-GCM
    lruCache.ts             # Cache LRU en memoire

  database/                 # Prisma client et repositories
    prismaClient.ts         # Instance Prisma ORM
    migrationStatus.ts      # Verification migrations
    repositories/           # Repositories d'acces donnees

  errors/                   # Classes d'erreurs custom

  feeds/                    # Generation de flux produits (OpenAI/llms.txt)
    feedGenerator.ts

  lib/                      # Utilitaires partages
    circuitBreaker.ts       # Pattern Circuit Breaker
    encryption.ts           # Chiffrement AES-256-GCM
    envValidator.ts         # Validation des variables d'environnement
    gracefulShutdown.ts     # Arret gracieux
    metrics.ts              # Metriques OpenTelemetry (HTTP, MCP, business, reco)
    monitoring.ts           # Health monitoring
    observability.ts        # Stack observabilite
    security.ts             # Utilitaires securite (PBKDF2, HMAC)
    telemetry.ts            # OpenTelemetry SDK

  mcp/                      # Serveur MCP (Model Context Protocol)
    mcpServer.ts            # Serveur MCP principal
    mcpToolHandlers.ts      # Dispatch des 12+ outils MCP
    mcpTransport.ts         # Transport SSE + auth + rate limiting
    a2aHandlers.ts          # Agent-to-Agent messaging
    ap2Auth.ts              # Agent Payment Protocol auth
    ucpMappers.ts           # Mappers Universal Commerce Protocol
    handlers/               # Handlers individuels par outil
      searchCatalog.ts      # Recherche + re-ranking + explainability
      createCheckout.ts     # Creation session checkout
      completeCheckout.ts   # Finalisation achat
      listPromotions.ts     # Promotions actives
      searchByIntent.ts     # Recherche semantique
      getProductFacts.ts    # Metadonnees produit
      getOrderStatus.ts     # Suivi commande
      getShippingPolicy.ts  # Politique livraison
      getReturnPolicy.ts    # Politique retour
      reindexCatalog.ts     # Reindexation RediSearch
      getSearchStats.ts     # Analytiques recherche
      writeMetafields.ts    # Metafields Shopify

  middleware/                # Middlewares Express
    csrf.ts                 # Protection CSRF (double-submit cookie)
    errorHandler.ts         # Gestion d'erreurs centralisee
    merchantAuth.ts         # Authentification merchant
    security.ts             # Headers securite (Helmet)
    tracing.ts              # Tracing des requetes

  queue/                    # Queues de traitement
    webhookQueue.ts         # Queue webhooks (BullMQ)

  repositories/             # Pattern Repository avec injection
    RepositoryRegistry.ts   # Registre d'injection de dependances
    core/                   # Base classes (CachedRepository, RedisCacheStore)
    interfaces/             # Contrats (IMerchantRepository, etc.)
    prisma/                 # Implementations Prisma (source of truth)
    redis/                  # Implementations Redis (cache)
    cached/                 # Decorateurs cache (write-through)

  routes/                   # Routes Express
    healthRoutes.ts         # /health, /health/ready, /health/detailed
    mcpRoutes.ts            # /mcp/sse, /mcp/message
    feedRoutes.ts           # /llms.txt, /feeds/*
    a2aRoutes.ts            # /a2a/inbox, /a2a/capabilities
    shopifyRoutes.ts        # OAuth flow, app routes
    dashboardRoutes.ts      # /api/dashboard/stats
    adminRoutes.ts          # SLO dashboard, scheduler, audit logs
    loginRoutes.ts          # Authentication
    webhookRoutes.ts        # Shopify webhooks
    staticRoutes.ts         # Frontend SPA

  schemas/                  # Schemas Zod de validation
  services/                 # Services metier
    recommendationEngine.ts # Hybrid scoring + cold start + explainability
    recommendationAnalytics.ts # Feedback loop analytics
    merchantRegistry.ts     # Registre multi-tenant + circuit breakers
    catalogAuditor.ts       # Audit semantique auto (Claude)
    redisCatalogProvider.ts # Fournisseur catalogue indexe Redis
    redisSearchService.ts   # Service RediSearch
    healthCheckService.ts   # Checks composants systeme
    analyticsService.ts     # AI funnel tracking
    rateLimitService.ts     # Rate limiting avec fallback
    sloService.ts           # SLO monitoring
    ...

  shopify/                  # Integration Shopify
    client.ts               # Client API
    queries.ts              # Requetes GraphQL
    mutations.ts            # Mutations GraphQL

  tracking/                 # Scripts d'attribution AI (Liquid)
  types/                    # Definitions TypeScript
  webhooks/                 # Gestionnaires webhooks Shopify

frontend/                   # Dashboard SPA (React/Polaris)
prisma/                     # Schema et migrations
tests/                      # Tests (unit, api, integration, contract, e2e, perf)
grafana/                    # Dashboards Grafana importables
  dashboards/
    operations.json         # Request rate, errors, latency, infra
    business.json           # MCP calls, checkout funnel, revenue
    security.json           # Rate limits, auth failures
  alerts/
    alerts.yml              # Regles d'alerting
scripts/                    # Build & benchmark scripts
extensions/                 # Shopify Theme App Extension
```

---

## Recommendation Engine

### Algorithme Hybride

```
Score = w_conv x ConversionScore + w_fresh x FreshnessScore + w_div x DiversityScore
```

- **ConversionScore** : converted / shown (Laplace smoothing)
- **FreshnessScore** : exp(-lambda x daysSinceFirstShown)
- **DiversityScore** : 1 - (shown / totalShown)

### Cold Start (3 phases)

| Phase | Interactions | Strategie |
|-------|-------------|-----------|
| `full_cold_start` | 0-10 | Metadata Shopify (newest first, diversite categories) |
| `transitioning` | 10-50 | 70% cold start + 30% donnees reelles |
| `data_driven` | 50+ | Hybrid scoring complet |

### Explainability

Chaque recommandation inclut :
- `reason` : type de signal dominant (high_conversion, new_arrival, cold_start_similar, diversity_pick, popular_in_category)
- `humanReadable` : explication formulee pour un agent IA
- `signals` : liste ponderee des signaux utilises

### Exploration/Exploitation

Epsilon-greedy : 80% exploitation (meilleurs scores) + 20% exploration (decouverte).

### A/B Testing

- Assignation deterministe par session (hash MD5)
- Chi-squared significance testing
- Auto-stop si le controle surpasse le traitement de > 20%

---

## Observability

### Stack

```
App (OpenTelemetry SDK) --> OTLP Exporter --> Grafana Cloud
  - Traces --> Grafana Tempo
  - Metrics --> Grafana Mimir
  - Logs (Pino) --> Grafana Loki
```

### Metriques Cles (prefix: agentic_)

| Categorie | Metriques |
|-----------|----------|
| HTTP | http_request_duration_seconds, http_requests_total |
| MCP | mcp_tool_calls_total, mcp_tool_duration_seconds, mcp_tool_errors_total |
| Business | checkout_created/completed/abandoned_total, checkout_revenue_total |
| Recommendations | reco_shown_total, reco_clicked_total, reco_feedback_score |
| Infrastructure | redis_connection_status, postgres_connection_status, circuit_breaker_state |

### Health Checks

| Endpoint | Usage |
|----------|-------|
| `GET /health` | Liveness (Redis + PostgreSQL + uptime) |
| `GET /health/ready` | Readiness (migrations) |
| `GET /health/detailed` | Diagnostics (latences, memoire, composants) |

---

## Securite

| Couche | Implementation |
|--------|---------------|
| **Pre-commit** | Detection secrets (shpss_, sk-ant_, .env) dans .husky/pre-commit |
| **CI** | Gitleaks scanning sur push/PR |
| **Auth** | OAuth 2.0 + PKCE, MCP API Key (constant-time compare) |
| **Transport** | Helmet (CSP, HSTS), CSRF double-submit cookie |
| **Donnees** | AES-256-GCM pour PII, HMAC pour audit logs |
| **Multi-tenant** | merchant_domain obligatoire, circuit breakers par marchand |
| **Webhooks** | Signature HMAC-SHA256 + deduplication atomique Redis |

---

## Stack Technique

| Layer | Technologies |
|-------|-------------|
| Runtime | Node.js 20, Express 5, TypeScript 5.6 |
| Database | PostgreSQL 16 (Prisma 5), Redis Stack (RediSearch) |
| AI | Anthropic Claude SDK, OpenTelemetry |
| MCP | @modelcontextprotocol/sdk ^1.0.0 (resolves to 1.27.x) |
| Frontend | React 18, Shopify Polaris 13, App Bridge v3, Vite |
| Queue | BullMQ (Redis-backed) |
| Testing | Vitest (1200+ tests), Playwright (E2E), k6 (perf) |
| CI/CD | GitHub Actions, Docker |
| Hosting | Railway / Fly.io |
| Observability | OpenTelemetry, Grafana Cloud (Tempo, Mimir, Loki) |

### Notes de compatibilite MCP SDK

Le SDK MCP v1.27.x utilise `zod/v4` pour ses types internes. Avec `moduleResolution: "NodeNext"`,
les schemas (ex: `ListToolsRequestSchema`) et les transports (`SSEServerTransport`, `StdioServerTransport`)
necessitent des casts de type explicites (`as unknown as AnyObjectSchema` / `as unknown as Transport`)
pour satisfaire le compilateur TypeScript. Ces casts sont sans impact au runtime car les types sont
compatibles a l'execution — c'est uniquement un probleme de resolution de types entre zod v3/v4.
