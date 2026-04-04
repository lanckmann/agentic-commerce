# Release Flow Documentation

Guide complet du processus de release pour Agentic Commerce Engine.

## Vue d'Ensemble

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           RELEASE FLOW                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐              │
│  │ Feature  │───▶│  develop │───▶│ staging  │───▶│   main   │              │
│  │ branches │    │  branch  │    │   env    │    │   prod   │              │
│  └──────────┘    └──────────┘    └──────────┘    └──────────┘              │
│       │               │               │               │                     │
│       │               │               │               │                     │
│       ▼               ▼               ▼               ▼                     │
│   PR Review      Auto Deploy     Smoke Tests    Manual Trigger              │
│   + CI Tests     to Staging      + QA Manual    + Approval                  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Branches

| Branche | Description | Protection | Deploy |
|---------|-------------|------------|--------|
| `main` | Production-ready code | ✅ Protected | Production (manual) |
| `develop` | Integration branch | ✅ Protected | Staging (auto) |
| `feature/*` | Feature development | ❌ | Local only |
| `hotfix/*` | Production fixes | ❌ | Direct to main |

## Workflow Détaillé

### 1. Développement de Feature

```bash
# Créer une branche feature depuis develop
git checkout develop
git pull origin develop
git checkout -b feature/ma-nouvelle-feature

# Développer...
git add .
git commit -m "feat: description de la feature"

# Pousser et créer une PR vers develop
git push -u origin feature/ma-nouvelle-feature
```

### 2. Pull Request vers Develop

**Checks automatiques (CI):**
- ✅ Lint & TypeScript
- ✅ Tests unitaires (Node 18, 20, 22)
- ✅ Tests d'intégration
- ✅ Coverage ≥ 80% (90% for critical paths: mcp, billing, security, encryption)
- ✅ Security audit (npm, Snyk, Gitleaks)
- ✅ Bundle size check

**Review obligatoire:**
- 1 approval minimum
- Pas de conversations non résolues

### 3. Merge vers Develop → Deploy Staging (Auto)

```
┌─────────────────────────────────────────────────────────────────┐
│ Push to develop                                                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1. Build & Test                                                │
│     ├── npm ci                                                  │
│     ├── npm run build                                           │
│     └── npm run test:unit                                       │
│                                                                 │
│  2. Database Migration                                          │
│     ├── prisma generate                                         │
│     └── prisma migrate deploy                                   │
│                                                                 │
│  3. Deploy to Railway Staging                                   │
│     ├── railway link $PROJECT_ID_STAGING                        │
│     └── railway up --detach                                     │
│                                                                 │
│  4. Health Check (5 min window)                                 │
│     └── curl /health every 30s                                  │
│                                                                 │
│  5. Smoke Tests                                                 │
│     ├── /health                                                 │
│     ├── /.well-known/ucp.json                                   │
│     ├── /mcp/info                                               │
│     └── Response time < 1s                                      │
│                                                                 │
│  6. Notification Slack                                          │
│     └── #deployments channel                                    │
│                                                                 │
│  ⚠️ On failure: Auto-rollback + Alert                           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

**Déclencheur:** Push sur `develop`  
**Workflow:** `.github/workflows/deploy-staging.yml`  
**Durée:** ~10-15 minutes

### 4. Validation en Staging

**QA Manuel:**
- [ ] Tester les nouvelles fonctionnalités
- [ ] Vérifier les intégrations Shopify
- [ ] Tester les flows MCP/A2A
- [ ] Vérifier les logs (pas d'erreurs)
- [ ] Tester sur différents navigateurs

**Endpoints à vérifier:**
```bash
# Health
curl https://agentic-commerce-staging.up.railway.app/health | jq

# MCP Discovery
curl https://agentic-commerce-staging.up.railway.app/.well-known/ucp.json | jq

# MCP Info
curl https://agentic-commerce-staging.up.railway.app/mcp/info | jq
```

### 5. Promotion Staging → Production (Manual)

```
┌─────────────────────────────────────────────────────────────────┐
│ Manual Trigger: "Promote to Production"                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Inputs:                                                        │
│  ├── staging_commit: (optional) SHA spécifique                  │
│  ├── skip_staging_check: (default: false)                       │
│  └── deployment_note: Note de déploiement                       │
│                                                                 │
│  1. Pre-promotion Validation                                    │
│     ├── Verify staging health                                   │
│     └── Verify commit SHA                                       │
│                                                                 │
│  2. Environment Approval                                        │
│     └── Requiert approval dans GitHub Environments              │
│                                                                 │
│  3. Database Migration                                          │
│     ├── Create backup marker                                    │
│     └── prisma migrate deploy                                   │
│                                                                 │
│  4. Deploy to Railway Production                                │
│     ├── railway link $PROJECT_ID                                │
│     └── railway up --detach                                     │
│                                                                 │
│  5. Post-deployment Verification                                │
│     ├── Smoke tests                                             │
│     └── 5-minute health monitoring                              │
│                                                                 │
│  6. Notification Slack                                          │
│     └── #production-deploys channel                             │
│                                                                 │
│  ⚠️ On failure: Auto-rollback + URGENT Alert                    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

**Déclencheur:** Manual (workflow_dispatch)  
**Workflow:** `.github/workflows/promote-production.yml`  
**Durée:** ~15-20 minutes  
**Approbation:** Requise (GitHub Environment protection)

#### Comment Promouvoir

1. Aller sur GitHub Actions
2. Sélectionner "Promote to Production"
3. Cliquer "Run workflow"
4. Remplir les champs optionnels
5. Cliquer "Run workflow"
6. Attendre l'approbation (si configurée)
7. Surveiller le déploiement

### 6. Hotfix (Urgent Production Fix)

```bash
# Créer une branche hotfix depuis main
git checkout main
git pull origin main
git checkout -b hotfix/fix-critical-bug

# Appliquer le fix
git add .
git commit -m "fix: description du fix critique"

# PR directe vers main
git push -u origin hotfix/fix-critical-bug
# Créer PR vers main avec label "hotfix"

# Après merge, backport vers develop
git checkout develop
git pull origin develop
git merge main
git push origin develop
```

## Configuration GitHub Environments

### Staging Environment

```yaml
Name: staging
Protection rules:
  - Wait timer: 0 minutes
  - Required reviewers: 0
Deployment branches:
  - develop
```

### Production Environment

```yaml
Name: production
Protection rules:
  - Wait timer: 0 minutes (ou 5 minutes pour review)
  - Required reviewers: 1-2 (équipe ops/lead)
Deployment branches:
  - main
```

## Rollback Procedures

### Rollback Automatique

Les workflows incluent un rollback automatique si:
- Les health checks échouent (3 échecs consécutifs)
- Les smoke tests échouent
- Le monitoring post-deploy détecte des problèmes

### Rollback Manuel

```bash
# Staging
railway link $PROJECT_ID_STAGING
railway rollback --yes

# Production
railway link $PROJECT_ID
railway rollback --yes

# Vérifier le statut
railway status
railway logs --follow
```

### Rollback via GitHub Actions

1. Aller sur le workflow "Promote to Production"
2. Relancer avec le SHA du commit stable précédent
3. Ou utiliser la fonctionnalité "Re-run" sur un déploiement réussi antérieur

## Monitoring Post-Deploy

### Métriques à Surveiller

| Métrique | Seuil Warning | Seuil Critical |
|----------|---------------|----------------|
| Response Time P99 | > 500ms | > 2000ms |
| Error Rate | > 1% | > 5% |
| CPU Usage | > 70% | > 90% |
| Memory Usage | > 80% | > 95% |

### Dashboards

- **Grafana**: Métriques applicatives et infrastructure
- **Sentry**: Erreurs et exceptions
- **PostHog**: Analytics utilisateur
- **Railway Metrics**: Usage ressources

### Alerting

Canaux de notification:
- `#agentic-staging-alerts` - Alertes staging
- `#agentic-production-alerts` - Alertes production (URGENT)
- `#agentic-deployments` - Notifications de déploiement

## Checklist de Release

### Avant le Merge vers Develop

- [ ] Tous les tests passent localement
- [ ] PR reviewée et approuvée
- [ ] Pas de conflits avec develop
- [ ] CHANGELOG.md mis à jour
- [ ] Documentation mise à jour si nécessaire

### Avant la Promotion en Production

- [ ] Staging validé par QA
- [ ] Pas d'erreurs dans les logs staging (24h)
- [ ] Performance acceptable en staging
- [ ] Migrations testées en staging
- [ ] Communication planifiée (si breaking changes)
- [ ] Plan de rollback préparé

### Après le Déploiement Production

- [ ] Health check OK
- [ ] Smoke tests passent
- [ ] Monitoring nominal pendant 30 min
- [ ] Notification équipe effectuée
- [ ] CHANGELOG.md taggé avec version

## Versioning

### Semantic Versioning

```
MAJOR.MINOR.PATCH

MAJOR: Breaking changes
MINOR: New features (backwards compatible)
PATCH: Bug fixes (backwards compatible)
```

### Création d'un Tag de Release

```bash
# Après un déploiement production réussi
git checkout main
git pull origin main

# Créer le tag
git tag -a v1.2.3 -m "Release v1.2.3: Description"
git push origin v1.2.3
```

## FAQ

### Q: Puis-je déployer directement en production?

**R:** Non. Tout déploiement doit passer par staging d'abord, sauf hotfix critique avec approbation de 2 reviewers.

### Q: Combien de temps dure un déploiement complet?

**R:** 
- Staging: ~10-15 minutes
- Production: ~15-20 minutes (avec approbation)

### Q: Que faire si le staging est cassé?

**R:**
1. Vérifier les logs: `railway logs --follow`
2. Identifier le commit problématique
3. Rollback: `railway rollback --yes`
4. Corriger et re-pusher sur develop

### Q: Comment annuler une promotion en cours?

**R:** Annuler le workflow GitHub Actions. Si déjà déployé, utiliser le rollback manuel.

## Contacts

| Rôle | Contact |
|------|---------|
| DevOps Lead | @devops-lead |
| On-call Engineer | #on-call-engineering |
| Product Owner | @product-owner |
