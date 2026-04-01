# 🔐 Guide d'Activation GitHub Security — Agentic Commerce Engine

Ce guide décrit les étapes pour activer et configurer toutes les fonctionnalités de sécurité GitHub pour le repository.

---

## 📋 Prérequis

- Accès administrateur au repository GitHub
- Repository public ou GitHub Advanced Security activé (pour les repos privés)

---

## 1️⃣ Activer Dependabot

### Alerts de Sécurité Dependabot

1. Aller dans **Settings** → **Code security and analysis**
2. Activer **Dependabot alerts** → cliquer sur **Enable**
3. Activer **Dependabot security updates** → cliquer sur **Enable**

### Mises à jour Dependabot (déjà configuré)

Le fichier `.github/dependabot.yml` est déjà configuré pour :
- ✅ **npm** : Mises à jour hebdomadaires (lundi 06:00 UTC)
- ✅ **Docker** : Mises à jour hebdomadaires (lundi 07:00 UTC)
- ✅ **GitHub Actions** : Mises à jour hebdomadaires (lundi 08:00 UTC)

---

## 2️⃣ Activer CodeQL Analysis

### Via l'Interface GitHub

1. Aller dans **Security** → **Code scanning alerts**
2. Cliquer sur **Set up code scanning**
3. Sous "CodeQL Analysis", cliquer **Set up this workflow**
4. Le workflow `ci.yml` contient déjà le job CodeQL — pas besoin de fichier séparé

### Vérification

Le job CodeQL dans `ci.yml` :
- Analyse JavaScript/TypeScript
- Utilise les queries `security-extended` et `security-and-quality`
- Upload automatique des résultats SARIF vers GitHub Security

---

## 3️⃣ Activer Secret Scanning

1. Aller dans **Settings** → **Code security and analysis**
2. Activer **Secret scanning** → cliquer sur **Enable**
3. (Optionnel) Activer **Push protection** pour bloquer les commits avec secrets

### Secrets Détectés Automatiquement

GitHub détecte automatiquement :
- Clés API (AWS, GCP, Azure, etc.)
- Tokens d'authentification
- Mots de passe et credentials
- Clés SSH et certificats

---

## 4️⃣ Configurer les Alertes de Sécurité

### Notifications par Email

1. Aller dans **Settings** → **Code security and analysis**
2. Sous **Security alerts**, configurer les destinataires
3. Ajouter les emails des responsables sécurité

### Webhooks (Optionnel)

Pour intégrer avec Slack ou autres outils :

1. Aller dans **Settings** → **Webhooks**
2. Cliquer **Add webhook**
3. Configurer l'URL du webhook
4. Sélectionner les événements :
   - `security_advisory`
   - `dependabot_alert`
   - `code_scanning_alert`
   - `secret_scanning_alert`

---

## 5️⃣ Configurer les Branch Protection Rules

### Pour la branche `main`

1. Aller dans **Settings** → **Branches**
2. Cliquer **Add branch protection rule**
3. Pattern: `main`
4. Activer :
   - ✅ **Require a pull request before merging**
   - ✅ **Require status checks to pass before merging**
     - Ajouter: `lint`, `unit-tests`, `security`, `codeql`, `semgrep`
   - ✅ **Require conversation resolution before merging**
   - ✅ **Do not allow bypassing the above settings**

### Pour la branche `develop`

1. Pattern: `develop`
2. Mêmes règles que `main` (optionnel: moins strictes)

---

## 6️⃣ Secrets à Configurer

### Secrets Requis pour le Pipeline

Aller dans **Settings** → **Secrets and variables** → **Actions** → **New repository secret**

| Secret | Description | Requis |
|--------|-------------|--------|
| `SEMGREP_APP_TOKEN` | Token Semgrep App (optionnel, améliore les règles) | Non |
| `SNYK_TOKEN` | Token Snyk pour l'audit de vulnérabilités | Non |
| `CODECOV_TOKEN` | Token Codecov pour la couverture | Non |
| `RAILWAY_TOKEN` | Token Railway pour le déploiement | Oui |
| `RAILWAY_TOKEN_STAGING` | Token Railway staging | Oui |
| `SLACK_WEBHOOK_URL` | Webhook Slack pour notifications | Non |

### Obtenir les Tokens

#### Semgrep App Token
1. Créer un compte sur [semgrep.dev](https://semgrep.dev)
2. Aller dans **Settings** → **Tokens**
3. Générer un token et l'ajouter comme secret GitHub

#### Snyk Token
1. Créer un compte sur [snyk.io](https://snyk.io)
2. Aller dans **Account Settings** → **API Token**
3. Copier le token et l'ajouter comme secret GitHub

---

## 7️⃣ Vérification de la Configuration

### Checklist Finale

Exécuter ce script pour vérifier que tout est configuré :

```bash
# Vérifier que les fichiers sont présents
ls -la .github/dependabot.yml
ls -la .github/workflows/ci.yml

# Vérifier la syntaxe YAML
npx yaml-lint .github/dependabot.yml
npx yaml-lint .github/workflows/ci.yml
```

### Tests Manuels

1. **Tester Dependabot** : Déclencher manuellement via Actions
2. **Tester CodeQL** : Pousser un commit et vérifier l'onglet Security
3. **Tester Semgrep** : Vérifier les résultats SARIF dans Security > Code scanning

---

## 8️⃣ Dashboard de Sécurité

### Accéder au Dashboard

1. Aller dans **Security** tab du repository
2. Vue d'ensemble des alertes :
   - **Dependabot alerts** : Vulnérabilités des dépendances
   - **Code scanning alerts** : Résultats CodeQL et Semgrep
   - **Secret scanning alerts** : Secrets exposés

### Métriques à Surveiller

| Métrique | Objectif | Action si Dépassé |
|----------|----------|-------------------|
| Alertes critiques | 0 | Correction immédiate |
| Alertes hautes | < 5 | Correction sous 7 jours |
| Alertes moyennes | < 20 | Correction sous 30 jours |
| npm audit (high) | 0 | Pipeline bloqué |

---

## 9️⃣ Processus de Réponse aux Alertes

### Workflow Recommandé

```
1. Alerte reçue → Triage (< 24h)
2. Évaluation de l'impact → Documentation
3. Correction ou mitigation → PR
4. Review sécurité → Merge
5. Vérification en production → Close alert
```

### Priorités de Correction

| Sévérité | Délai Max | Responsable |
|----------|-----------|-------------|
| Critical | 24 heures | Lead Dev + Security |
| High | 7 jours | Lead Dev |
| Medium | 30 jours | Dev assigné |
| Low | 90 jours | Backlog |

---

## 🔄 Maintenance Régulière

### Hebdomadaire
- [ ] Vérifier les PRs Dependabot
- [ ] Traiter les nouvelles alertes

### Mensuelle
- [ ] Audit complet `npm audit`
- [ ] Review des règles Semgrep
- [ ] Mise à jour des seuils si nécessaire

### Trimestrielle
- [ ] Penetration testing (recommandé)
- [ ] Review des accès et secrets
- [ ] Mise à jour de ce guide

---

## 📚 Ressources

- [GitHub Security Documentation](https://docs.github.com/en/code-security)
- [CodeQL Documentation](https://codeql.github.com/docs/)
- [Semgrep Rules Registry](https://semgrep.dev/explore)
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)

---

*Dernière mise à jour : Mars 2026*
