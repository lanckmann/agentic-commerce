# Performance Testing Suite (k6)

Suite complète de tests de performance pour l'API Agentic Commerce Engine.

## 📦 Prérequis

### Installation de k6

**macOS:**
```bash
brew install k6
```

**Windows:**
```powershell
winget install k6 --source winget
# ou via Chocolatey
choco install k6
```

**Linux (Debian/Ubuntu):**
```bash
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install k6
```

**Docker:**
```bash
docker run --rm -i grafana/k6 run - <tests/performance/smoke.test.js
```

---

## 🚀 Exécution des Tests

### Scripts npm disponibles

| Commande | Description |
|----------|-------------|
| `npm run test:perf` | Exécute tous les tests (mode rapide ~2min) |
| `npm run test:perf:smoke` | Smoke test: 1 VU, 30s |
| `npm run test:perf:load` | Load test: 50 VUs, 5min |
| `npm run test:perf:stress` | Stress test: 200 VUs, 5min |
| `npm run test:perf:soak` | Soak test: 20 VUs, 30min |

### Exécution directe avec k6

```bash
# Smoke test local
k6 run tests/performance/smoke.test.js

# Contre un environnement spécifique
k6 run tests/performance/load.test.js --env BASE_URL=https://staging.example.com

# Avec rapport HTML personnalisé
k6 run tests/performance/stress.test.js --env REPORT_DIR=./my-reports
```

---

## 📊 Scénarios de Test

### 1. Smoke Test (Validation fonctionnelle)

**Objectif:** Vérifier que tous les endpoints fonctionnent sous charge minimale.

| Paramètre | Valeur |
|-----------|--------|
| VUs | 1 |
| Durée | 30 secondes |
| Seuil p95 | < 300ms |
| Taux d'erreur | < 0.1% |

**Quand l'utiliser:**
- Après chaque déploiement
- En pré-production
- Pour valider la configuration

---

### 2. Load Test (Charge nominale)

**Objectif:** Valider le comportement sous charge normale/attendue.

| Paramètre | Valeur |
|-----------|--------|
| VUs | 50 (pic) |
| Durée | 5 minutes |
| Pattern | Ramp up → Steady → Ramp down |
| Seuil p95 | < 500ms |
| Taux d'erreur | < 1% |

**Pattern de charge:**
```
VUs
 50 │    ┌────────────────┐
    │   /                 \
    │  /                   \
  0 │─┴────────────────────┴─
    0    1min    4min    5min
```

**Quand l'utiliser:**
- Tests de régression réguliers
- Validation pré-release
- Benchmarking des performances

---

### 3. Stress Test (Au-delà de la capacité)

**Objectif:** Identifier les points de rupture et le comportement sous surcharge.

| Paramètre | Valeur |
|-----------|--------|
| VUs | 200 (pic) |
| Durée | 5 minutes |
| Pattern | Progressive ramp to peak |
| Seuil p95 | < 1000ms |
| Taux d'erreur | < 5% |

**Pattern de charge:**
```
VUs
200 │          ┌────┐
150 │       ┌──┘    │
100 │    ┌──┘       │
 50 │ ┌──┘          │
  0 │─┴─────────────┴──
    0  1m  2m  3m  4m  5m
```

**Quand l'utiliser:**
- Avant un événement à fort trafic (Black Friday, lancement)
- Pour dimensionner l'infrastructure
- Pour tester le circuit breaker et le rate limiting

---

### 4. Soak Test (Détection de fuites mémoire)

**Objectif:** Détecter les fuites mémoire et la dégradation dans le temps.

| Paramètre | Valeur |
|-----------|--------|
| VUs | 20 (constant) |
| Durée | 30 minutes |
| Pattern | Charge constante |
| Seuil p95 | < 500ms |
| Taux d'erreur | < 1% |

**Indicateurs de fuite mémoire:**
- Latence qui augmente progressivement
- Erreurs qui apparaissent après 10-15 minutes
- Timeouts de connexion

**Quand l'utiliser:**
- Hebdomadaire en staging
- Après ajout de fonctionnalités avec state
- Si des problèmes de mémoire sont suspectés

---

## 📈 Seuils de Performance (Thresholds)

### Seuils globaux (SLOs)

| Métrique | Seuil | Description |
|----------|-------|-------------|
| `http_req_duration` p95 | < 500ms | 95% des requêtes < 500ms |
| `http_req_duration` p99 | < 1000ms | 99% des requêtes < 1s |
| `http_req_failed` | < 1% | Taux d'erreur < 1% |
| `checks` | > 99% | 99% des validations passent |

### Seuils par endpoint

| Endpoint | p95 | p99 |
|----------|-----|-----|
| `GET /health` | 200ms | 500ms |
| `GET /llms.txt` | 300ms | 600ms |
| `POST /mcp/message` (search) | 500ms | 1000ms |
| `POST /mcp/message` (checkout) | 500ms | 1000ms |
| `GET /api/dashboard/stats` | 500ms | 1000ms |

---

## 📋 Interprétation des Résultats

### Lecture du rapport HTML

Les rapports sont générés dans `tests/performance/reports/`:
- `smoke-latest.html` — Dernier smoke test
- `load-latest.html` — Dernier load test
- `stress-latest.html` — Dernier stress test
- `soak-latest.html` — Dernier soak test

### Métriques clés à analyser

#### 1. Response Time Distribution

```
     min   │ avg    │ med    │ p(90)  │ p(95)  │ p(99)  │ max
─────────────────────────────────────────────────────────────
  10.2ms  │ 45.3ms │ 38.1ms │ 89.2ms │ 124ms  │ 312ms  │ 1.2s
```

- **min/max:** Extrêmes (max élevé = outliers)
- **avg/med:** Performance typique
- **p90/p95/p99:** Percentiles critiques pour SLOs

#### 2. Error Rate

```
http_req_failed......: 0.12%   ✓ 12  ✗ 9988
```

- **< 0.1%:** Excellent
- **0.1% - 1%:** Acceptable
- **> 1%:** Investigation requise
- **> 5%:** Critique

#### 3. Request Rate (Throughput)

```
http_reqs...........: 15234   254.57/s
```

Compare au throughput attendu. Ex: 250 req/s avec 50 VUs = 5 req/s par user.

#### 4. VU Iteration Duration

```
iteration_duration...: avg=1.2s  min=800ms  max=3.2s  p(95)=1.8s
```

Temps total d'une itération utilisateur. Aide à détecter les goulots d'étranglement.

---

## 🔴 Diagnostic des Problèmes

### Latence élevée (p95 > seuil)

**Causes possibles:**
1. Base de données lente → Vérifier les requêtes N+1, index manquants
2. Appels externes bloquants → Ajouter du caching
3. CPU saturé → Scale horizontalement
4. Memory pressure → Vérifier les fuites

**Actions:**
```bash
# Profiler les requêtes DB
EXPLAIN ANALYZE SELECT ...

# Monitor Node.js
node --inspect src/server.js
```

### Taux d'erreur élevé

**Codes d'erreur courants:**
- **429 Too Many Requests:** Rate limiting atteint → Ajuster les limites ou scale
- **502/503/504:** Backend saturé → Augmenter les workers/pods
- **ECONNRESET:** Connexions fermées → Vérifier les timeouts

**Actions:**
```bash
# Logs d'erreur
grep "status=5" logs/*.log | head -50

# Connexions actives
netstat -an | grep :3000 | wc -l
```

### Dégradation dans le temps (Soak)

**Indicateurs:**
- Latence qui double après 15 minutes
- Erreurs ENOMEM ou EMFILE
- Connexions Redis/Postgres qui ne se libèrent pas

**Actions:**
```bash
# Memory profiling
node --inspect --expose-gc src/server.js

# File descriptors
lsof -p $(pgrep node) | wc -l
```

---

## 🔧 Configuration Avancée

### Variables d'environnement

| Variable | Description | Défaut |
|----------|-------------|--------|
| `BASE_URL` | URL cible | `http://localhost:3000` |
| `API_KEY` | Clé d'API (si auth) | - |
| `REPORT_DIR` | Dossier des rapports | `./tests/performance/reports` |
| `ENVIRONMENT` | Tag environnement | `local` |

### Exemple avec options avancées

```bash
k6 run tests/performance/load.test.js \
  --env BASE_URL=https://api.example.com \
  --env API_KEY=sk_test_xxx \
  --out json=results.json \
  --out influxdb=http://localhost:8086/k6
```

### Intégration Grafana/InfluxDB

```bash
# Démarrer InfluxDB + Grafana
docker-compose -f docker-compose.observability.yml up -d

# Exécuter avec output InfluxDB
k6 run tests/performance/load.test.js \
  --out influxdb=http://localhost:8086/k6
```

---

## 🚨 CI/CD Integration

Le pipeline CI inclut un stage optionnel pour les tests de performance.

**Déclenchement:**
1. **Automatique:** Commit avec `[perf]` dans le message
2. **Manuel:** Workflow dispatch depuis GitHub Actions

```bash
# Déclencher les tests de performance
git commit -m "feat: optimisation checkout [perf]"
```

**Artefacts:** Les rapports HTML sont disponibles dans les artefacts GitHub Actions pendant 30 jours.

---

## 📚 Ressources

- [Documentation k6](https://k6.io/docs/)
- [k6 Thresholds](https://k6.io/docs/using-k6/thresholds/)
- [k6 Metrics](https://k6.io/docs/using-k6/metrics/)
- [Performance Testing Best Practices](https://k6.io/docs/test-types/introduction/)
