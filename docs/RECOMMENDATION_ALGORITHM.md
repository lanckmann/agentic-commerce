# Recommendation Engine Algorithm Documentation

## Overview

The Recommendation Engine implements a **hybrid scoring system** for e-commerce product re-ranking. It combines behavioral signals (conversion data) with content-based features (product attributes) to optimize product ordering in search results.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        search_catalog Request                       │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      Initial Search Results                          │
│                   (from RediSearch / Shopify)                        │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    Recommendation Engine                             │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐     │
│  │  Load Product   │  │   Cold Start    │  │  Hybrid Score   │     │
│  │    Stats        │──│   Detection     │──│   Calculation   │     │
│  │  (Redis)        │  │  (< 10 shown)   │  │                 │     │
│  └─────────────────┘  └─────────────────┘  └─────────────────┘     │
│                                │                                     │
│                                ▼                                     │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │              Epsilon-Greedy Re-ranking                       │   │
│  │         80% Exploitation / 20% Exploration                   │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                │                                     │
│                                ▼                                     │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │              Quality Metrics Calculation                     │   │
│  │         NDCG@10 | Diversity | Coverage                       │   │
│  └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       Re-ranked Results                              │
│                    (with metrics metadata)                           │
└─────────────────────────────────────────────────────────────────────┘
```

## Scoring Algorithm

### 1. Hybrid Score Formula

For products with sufficient historical data (≥ 10 impressions):

```
HybridScore = w_conv × ConversionScore + w_fresh × FreshnessScore + w_div × DiversityScore
```

**Default Weights:**
- `w_conv` = 0.5 (Conversion weight)
- `w_fresh` = 0.3 (Freshness weight)
- `w_div` = 0.2 (Diversity weight)

### 2. Component Scores

#### Conversion Score (Exploitation)
Measures how well a product converts from impressions to purchases.

```
ConversionScore = (converted + 1) / (shown + 2)
```

Uses **Laplace smoothing** (+1/+2) to handle products with few conversions and avoid division by zero.

**Rationale:** Products that have historically converted well should be ranked higher to maximize revenue.

#### Freshness Score (Recency Boost)
Exponentially decays based on product age in the system.

```
FreshnessScore = exp(-λ × daysSinceFirstShown)
```

Where `λ = 0.1` (decay factor).

| Days Since First Shown | Freshness Score |
|------------------------|-----------------|
| 0                      | 1.000           |
| 7                      | 0.497           |
| 14                     | 0.247           |
| 30                     | 0.050           |

**Rationale:** New products need exposure to gather conversion data. Without freshness boost, new products would never surface.

#### Diversity Score (Anti-Monopoly)
Penalizes products that dominate impressions.

```
DiversityScore = 1 - (productShown / totalShown)
```

**Rationale:** Prevents popular products from crowding out the catalog, ensuring catalog breadth.

### 3. Cold Start Handling

Products with fewer than 10 impressions lack sufficient behavioral data. For these, we use **content-based similarity** to high-converting products.

```
ColdStartScore = avgSimilarity(newProduct, topConverters)
```

Where similarity is computed as:

```
Similarity = 0.4 × JaccardSimilarity(tags) 
           + 0.4 × CategoryMatch 
           + 0.2 × PriceSimilarity
```

**Components:**

- **Jaccard Similarity:** `|A ∩ B| / |A ∪ B|` for product tags, materials, and extracted keywords
- **Category Match:** 1.0 if categories match, 0.0 otherwise
- **Price Similarity:** `min(price1, price2) / max(price1, price2)`

**Top Converters:** The 10 products with the highest conversion rates (minimum 10 impressions).

## Exploration vs Exploitation

### Epsilon-Greedy Strategy

To avoid **filter bubbles** and ensure catalog exploration:

- **80% Exploitation:** Top-scored products by hybrid score
- **20% Exploration:** Randomly selected from remaining products

```
ε = 0.2 (exploration rate)

explorationCount = floor(resultCount × ε)
exploitationCount = resultCount - explorationCount

finalResults = topScored[0:exploitationCount] + random(remaining)[0:explorationCount]
```

**Rationale:** Pure exploitation creates feedback loops where only already-popular products get shown. Exploration ensures new and niche products get visibility.

## Quality Metrics

### NDCG@10 (Normalized Discounted Cumulative Gain)

Measures ranking quality using conversion as relevance.

```
DCG@k = Σᵢ₌₁ᵏ (2^relᵢ - 1) / log₂(i + 1)

NDCG@k = DCG@k / IDCG@k
```

Where:
- `relᵢ` = conversion score of item at position i
- `IDCG@k` = DCG of the ideal ranking (sorted by conversion)

**Interpretation:**
- 1.0 = Perfect ranking (highest converters at top)
- 0.5 = Moderate ranking quality
- 0.0 = Inverse ranking

### Diversity

Number of unique categories in the top 10 results.

```
Diversity = |{category(item) : item ∈ top10Results}|
```

**Target:** Higher is better. Indicates breadth of product types shown.

### Coverage

Percentage of catalog products shown at least once.

```
Coverage = (productsWithImpressions / totalCatalogSize) × 100
```

**Target:** Higher coverage indicates healthy catalog exploration. Low coverage suggests over-concentration on few products.

## Redis Data Schema

All analytics data stored with 90-day TTL:

```
analytics:reco:shown:{YYYY-MM-DD}     → HASH { productId → showCount }
analytics:reco:cart:{YYYY-MM-DD}      → HASH { productId → cartCount }
analytics:reco:converted:{YYYY-MM-DD} → HASH { productId → convertedCount }
analytics:reco:revenue:{YYYY-MM-DD}   → HASH { productId → totalRevenue }
analytics:reco:meta:{productId}       → JSON { firstSeenDate, category, tags, price }
analytics:reco:metrics:latest         → JSON { ndcg10, diversity, coverage, ... }
```

## Configuration

```typescript
interface RecommendationConfig {
  conversionWeight: number;      // Default: 0.5
  freshnessWeight: number;       // Default: 0.3
  diversityWeight: number;       // Default: 0.2
  freshnessDecayLambda: number;  // Default: 0.1
  coldStartThreshold: number;    // Default: 10
  explorationEpsilon: number;    // Default: 0.2
  aggregationDays: number;       // Default: 30
}
```

## API Response

The recommendation engine enriches search responses with metrics:

```json
{
  "items": [...],
  "metadata": {
    "recommendation": {
      "applied": true,
      "ndcg10": 0.85,
      "diversity": 7,
      "coverage": 45.5,
      "explorationCount": 2
    }
  }
}
```

## Performance Considerations

1. **Stats Cache:** Product statistics are cached for 5 minutes to reduce Redis reads
2. **Lazy Loading:** Stats are only loaded when re-ranking is triggered
3. **Non-blocking Metadata:** Product metadata storage is fire-and-forget
4. **Aggregation Window:** 30-day rolling window balances recency with statistical significance

## Future Improvements

1. **Contextual Bandits:** Replace epsilon-greedy with Thompson Sampling or UCB for smarter exploration
2. **User Personalization:** Factor in user-level preferences when available
3. **Real-time Updates:** Stream processing for immediate conversion feedback
4. **A/B Testing Integration:** Built-in experiment assignment for weight tuning
5. **ML Model Integration:** Replace heuristic scoring with learned ranking models (LambdaMART, etc.)

## References

- [Multi-Armed Bandits](https://en.wikipedia.org/wiki/Multi-armed_bandit) - Exploration/exploitation framework
- [NDCG](https://en.wikipedia.org/wiki/Discounted_cumulative_gain) - Ranking quality metric
- [Cold Start Problem](https://en.wikipedia.org/wiki/Cold_start_(recommender_systems)) - Handling new items
