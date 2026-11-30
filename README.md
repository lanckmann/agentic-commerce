# Agentic Commerce Engine

Serveur qui permet à un agent IA (Claude, ChatGPT, Gemini) de chercher dans le catalogue d'une boutique Shopify, de créer un panier et de finaliser un achat. L'agent parle au serveur par le Model Context Protocol (MCP) ; le serveur parle à Shopify par ses API Admin et Storefront. Une seule instance sert plusieurs boutiques, chacune isolée par son domaine.

Projet personnel en TypeScript : 164 fichiers source, 92 fichiers de test, 9 workflows GitHub Actions.

## Livraison et exploitation

Le dépôt contient le code applicatif et tout ce qui l'entoure : comment une modification arrive en production, et comment on revient en arrière quand elle casse quelque chose.

| Workflow | Déclencheur | Rôle |
|---|---|---|
| `ci.yml` | push, pull request, lundi 6 h UTC | Lint et typage, tests unitaires sur Node 20 et 22, couverture, taille du bundle, audit de dépendances, CodeQL, Semgrep |
| `secrets-scan.yml` | push, pull request | Gitleaks sur le contenu poussé |
| `deploy-staging.yml` | push sur `develop` | Vérifications préalables, build, migration de la base, déploiement, tests de fumée, retour arrière automatique si un test échoue |
| `promote-production.yml` | manuel, avec approbation | Validation, migration, déploiement, vérification après déploiement, retour arrière |
| `rollback.yml` | manuel | Retour à une version précédente, en staging ou en production |
| `backup.yml` | chaque jour à 3 h UTC | Sauvegarde PostgreSQL |
| `monitoring.yml` | toutes les 5 minutes | Appel des sondes de santé |
| `performance.yml` | chaque jour à 3 h UTC, après un déploiement | Tests de charge k6 comparés à une référence enregistrée |
| `shopify-deploy.yml` | push sur `master` touchant `extensions/` | Déploiement des extensions Shopify |

Les procédures sont écrites, pas seulement automatisées :

- [docs/RELEASE_FLOW.md](docs/RELEASE_FLOW.md) : le trajet d'une modification, de la branche à la production
- [docs/MIGRATION_ROLLBACK.md](docs/MIGRATION_ROLLBACK.md) : annuler une migration de schéma
- [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md) : sauvegarder et restaurer la base

Le service expose trois sondes : `GET /health` (Redis et PostgreSQL répondent), `GET /health/ready` (les migrations sont appliquées) et `GET /health/detailed` (latences et mémoire).

## Observabilité

Le serveur est instrumenté avec OpenTelemetry : traces, métriques HTTP, métriques par outil MCP et métriques d'affaires (tunnel d'achat, recommandations). Le dépôt contient les tableaux de bord et les alertes sous forme de fichiers, pour qu'ils soient versionnés avec le code.

- `observability/dashboards/` : cinq tableaux de bord Grafana (vue d'ensemble, outils MCP, marchands, affaires, tests A/B)
- `observability/alerts/` : règles d'alerte, alertes sur les objectifs de niveau de service (SLO) et politique de notification
- `grafana/dashboards/` : trois tableaux de bord par public (opérations, affaires, sécurité)
- `observability/scripts/verify-observability.sh` : vérifie que la chaîne de télémétrie fonctionne de bout en bout

En local, `docker-compose.dev.yml` démarre Jaeger pour lire les traces.

## Architecture

```
        Agent IA                                 Shopify
   (Claude, ChatGPT)                      (Admin, Storefront)
          |                                        ^
          | MCP sur SSE                            | GraphQL
          v                                        |
   +--------------+      +-----------------+       |
   | Serveur MCP  |----->| Client Shopify  |-------+
   | (Express 5)  |      | + disjoncteur   |
   +--------------+      +-----------------+
      |         |
      v         v
  +-------+  +------------+      +---------------------+
  | Redis |  | PostgreSQL |      | Worker (BullMQ)     |
  | cache |  | (Prisma)   |<-----| webhooks Shopify    |
  | index |  |            |      +---------------------+
  +-------+  +------------+
```

Le serveur expose 14 outils MCP (recherche dans le catalogue, recherche par intention, création et finalisation d'un panier, suivi de commande, politiques de livraison et de retour, promotions, réindexation). Chaque appel porte le domaine de la boutique visée.

Quelques choix qui comptent pour l'exploitation :

- Les webhooks Shopify passent par une file BullMQ et un processus worker séparé. Un pic de webhooks ne ralentit pas les réponses aux agents.
- Les appels à Shopify sont protégés par un disjoncteur (`src/lib/circuitBreaker.ts`) : si l'API tombe, le service répond vite par une erreur claire plutôt que d'empiler des requêtes en attente.
- Les jetons d'accès des boutiques sont chiffrés en AES-256-GCM avant d'être écrits en base.
- L'arrêt est gracieux : le serveur termine les requêtes en cours avant de fermer ses connexions.

Le détail des modules est dans [ARCHITECTURE.md](ARCHITECTURE.md).

## Lancer en local

Prérequis : Docker, Node.js 20 ou plus récent, un compte Shopify Partner et une clé d'API Anthropic.

```bash
git clone https://github.com/lanckmann/agentic-commerce-engine.git
cd agentic-commerce-engine
cp .env.example .env        # puis renseigner les clés
make dev                    # PostgreSQL, Redis, Jaeger, backend et frontend
make dev-db-migrate
```

`make help` liste les autres cibles (journaux, shell dans un conteneur, remise à zéro de la base).

## Tests

```bash
npm run test:unit          # Vitest
npm run test:contract      # contrats des outils MCP
npm run test:integration
npm run test:e2e           # Playwright
npm run test:perf:smoke    # k6
```

La suite compte environ 1 800 cas répartis dans 92 fichiers. Les seuils de couverture imposés par la CI sont bas pour l'instant (30 % des lignes) ; ils sont dans `vitest.config.ts` et montent à mesure que la suite grandit. La stratégie de test est décrite dans [TESTING.md](TESTING.md).

## Sécurité

- Authentification des agents par OAuth 2.0 avec PKCE et liste de clients autorisés
- Limite de débit sur les messages MCP (100 par minute)
- Protection CSRF par double cookie, en-têtes HTTP posés par Helmet
- Paiements par agent protégés contre le rejeu
- Détection de secrets avant chaque commit (Husky) et dans la CI (Gitleaks)
- Webhooks RGPD de Shopify (demande et suppression de données) pris en charge

Le modèle de menaces et les contrôles sont détaillés dans [SECURITY.md](SECURITY.md).

## Pile technique

Node.js 20, TypeScript, Express 5, Prisma et PostgreSQL 16, Redis Stack (RediSearch), BullMQ, OpenTelemetry, React 18 et Shopify Polaris pour le tableau de bord marchand, Vitest, Playwright, k6, Docker, GitHub Actions. Configurations de déploiement fournies pour Fly.io et Railway.

## Licence

MIT
