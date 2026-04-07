import { useState, useRef, useCallback } from "react";
import {
  Card,
  Text,
  BlockStack,
  InlineStack,
  Badge,
  Button,
  Divider,
  Box,
  Banner,
  Modal,
  Grid,
  ButtonGroup,
  DataTable,
  Icon,
} from "@shopify/polaris";
import { CheckCircleIcon, XCircleIcon } from "@shopify/polaris-icons";
import { useApiClient } from "./hooks/useApiClient";
import { useI18n } from "./i18n";
import type { Translations } from "./i18n";
import { AnalyticsEvents } from "./lib/analytics";
import { formatCurrency } from "./utils/format";
import { ErrorBanner } from "./components/ErrorBanner";
import { categorizeError } from "./utils/errorMessages";
import type { CategorizedError } from "./utils/errorMessages";

interface Plan {
  slug: string;
  name: string;
  price: number;
  featureKeys: (keyof Translations)[];
  maxOrders: string;
  maxProducts: string;
  highlighted?: boolean;
  support: string;
  analytics: boolean;
  apiAccess: boolean;
}

const PLANS: Plan[] = [
  {
    slug: "free",
    name: "Free",
    price: 0,
    maxOrders: "10",
    maxProducts: "25",
    featureKeys: ["plan_free_f1", "plan_free_f2", "plan_free_f3", "plan_free_f4"],
    support: "Community",
    analytics: false,
    apiAccess: false,
  },
  {
    slug: "starter",
    name: "Starter",
    price: 9.99,
    maxOrders: "100",
    maxProducts: "200",
    featureKeys: ["plan_starter_f1", "plan_starter_f2", "plan_starter_f3", "plan_starter_f4", "plan_starter_f5"],
    highlighted: true,
    support: "Email",
    analytics: false,
    apiAccess: false,
  },
  {
    slug: "growth",
    name: "Growth",
    price: 23.99,
    maxOrders: "500",
    maxProducts: "1 000",
    featureKeys: ["plan_growth_f1", "plan_growth_f2", "plan_growth_f3", "plan_growth_f4", "plan_growth_f5", "plan_growth_f6"],
    support: "Email + Chat",
    analytics: true,
    apiAccess: true,
  },
  {
    slug: "enterprise",
    name: "Enterprise",
    price: 99.99,
    maxOrders: "unlimited",
    maxProducts: "10 000",
    featureKeys: ["plan_enterprise_f1", "plan_enterprise_f2", "plan_enterprise_f3", "plan_enterprise_f4", "plan_enterprise_f5", "plan_enterprise_f6"],
    support: "Priority",
    analytics: true,
    apiAccess: true,
  },
];

// ─── Carousel styles (injected once) ────────────────────────────────────────
const CAROUSEL_STYLE_ID = "plan-carousel-styles";
if (typeof document !== "undefined" && !document.getElementById(CAROUSEL_STYLE_ID)) {
  const style = document.createElement("style");
  style.id = CAROUSEL_STYLE_ID;
  style.textContent = `
    .plan-carousel {
      display: flex;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      -webkit-overflow-scrolling: touch;
      gap: 16px;
      padding: 4px 0;
      scrollbar-width: none;
    }
    .plan-carousel::-webkit-scrollbar { display: none; }
    .plan-carousel-item {
      scroll-snap-align: center;
      flex: 0 0 85%;
      max-width: 320px;
      display: flex;
      flex-direction: column;
    }
    .plan-carousel-dots {
      display: flex;
      justify-content: center;
      gap: 8px;
      padding-top: 12px;
    }
    .plan-carousel-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      border: none;
      cursor: pointer;
      transition: background 0.2s;
    }
    .plan-carousel-dot--active {
      background: var(--p-color-bg-fill-brand);
    }
    .plan-carousel-dot--inactive {
      background: var(--p-color-bg-fill-disabled);
    }
    @media (min-width: 768px) {
      .plan-carousel { display: none; }
      .plan-grid { display: block; }
    }
    @media (max-width: 767px) {
      .plan-carousel { display: flex; }
      .plan-grid { display: none; }
    }
  `;
  document.head.appendChild(style);
}

interface PlanSelectorProps {
  currentPlanSlug: string;
  onPlanChanged?: () => void;
}

interface UsageData {
  currentOrders: number;
  currentProducts: number;
}

export function PlanSelector({ currentPlanSlug, onPlanChanged }: PlanSelectorProps) {
  const { t, locale } = useI18n();
  const numLocale = locale === "en" ? "en-US" : "fr-FR";
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmPlan, setConfirmPlan] = useState<Plan | null>(null);
  const [blockedDowngrade, setBlockedDowngrade] = useState<{ plan: Plan; issues: string[] } | null>(null);
  const [usage] = useState<UsageData>({ currentOrders: 0, currentProducts: 0 });
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [activeCarouselIndex, setActiveCarouselIndex] = useState(() => {
    const idx = PLANS.findIndex(p => p.slug === currentPlanSlug);
    return idx >= 0 ? idx : PLANS.findIndex(p => p.highlighted) || 0;
  });
  const carouselRef = useRef<HTMLDivElement>(null);

  const api = useApiClient();

  // Track carousel scroll position
  const handleCarouselScroll = useCallback(() => {
    const el = carouselRef.current;
    if (!el) return;
    const scrollLeft = el.scrollLeft;
    const itemWidth = el.scrollWidth / PLANS.length;
    const idx = Math.round(scrollLeft / itemWidth);
    setActiveCarouselIndex(Math.max(0, Math.min(idx, PLANS.length - 1)));
  }, []);

  const scrollToIndex = useCallback((idx: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const itemWidth = el.scrollWidth / PLANS.length;
    el.scrollTo({ left: itemWidth * idx, behavior: "smooth" });
  }, []);

  const requestPlanChange = (planSlug: string) => {
    if (planSlug === currentPlanSlug) return;

    const targetPlan = PLANS.find(p => p.slug === planSlug);
    if (!targetPlan) return;

    const isUpgrade = PLANS.findIndex(p => p.slug === planSlug) > PLANS.findIndex(p => p.slug === currentPlanSlug);

    // Check downgrade compatibility
    if (!isUpgrade) {
      const issues: string[] = [];
      const maxOrders = targetPlan.maxOrders === "unlimited" ? Infinity : parseInt(targetPlan.maxOrders, 10);
      const maxProducts = parseInt(targetPlan.maxProducts.replace(/\s/g, ""), 10);

      if (usage.currentOrders > maxOrders) {
        issues.push(
          t.downgrade_blocked_orders
            .replace("{current}", String(usage.currentOrders))
            .replace("{plan}", targetPlan.name)
            .replace("{limit}", targetPlan.maxOrders)
        );
      }
      if (usage.currentProducts > maxProducts) {
        issues.push(
          t.downgrade_blocked_products
            .replace("{current}", String(usage.currentProducts))
            .replace("{plan}", targetPlan.name)
            .replace("{limit}", targetPlan.maxProducts)
        );
      }

      if (issues.length > 0) {
        setBlockedDowngrade({ plan: targetPlan, issues });
        return;
      }
    }

    setConfirmPlan(targetPlan);
  };

  const executePlanChange = async (planSlug: string) => {
    setConfirmPlan(null);

    try {
      setLoading(planSlug);
      setError(null);
      setSuccess(null);

      const response = await api.post<{ confirmationUrl?: string; error?: string }>("/api/billing/subscribe", { plan: planSlug });

      if (!response.ok) {
        setError(categorizeError(response.status, "PLAN_CHANGE", t));
        setLoading(null);
        return;
      }

      if (response.data.confirmationUrl) {
        const newPlan = PLANS.find(p => p.slug === planSlug);
        const isUpgrade = PLANS.findIndex(p => p.slug === planSlug) > PLANS.findIndex(p => p.slug === currentPlanSlug);

        if (isUpgrade) {
          AnalyticsEvents.planUpgraded(currentPlanSlug, planSlug, newPlan?.price || 0);
        } else {
          AnalyticsEvents.planDowngraded(currentPlanSlug, planSlug, newPlan?.price || 0);
        }

        window.top
          ? (window.top.location.href = response.data.confirmationUrl)
          : (window.location.href = response.data.confirmationUrl);
        return;
      }

      setSuccess(`${t.upgrade_plan} → ${planSlug}`);
      onPlanChanged?.();
    } catch {
      setError(categorizeError(0, "PLAN_CHANGE", t));
    } finally {
      setLoading(null);
    }
  };

  // ─── Render a single plan card ──────────────────────────────────────────────
  const renderPlanCard = (plan: Plan) => {
    const isCurrent = plan.slug === currentPlanSlug;
    const isUpgrade =
      PLANS.findIndex((p) => p.slug === plan.slug) >
      PLANS.findIndex((p) => p.slug === currentPlanSlug);

    return (
      <Box
        key={plan.slug}
        padding="400"
        borderWidth="025"
        borderColor={isCurrent ? "border-success" : plan.highlighted ? "border-info" : "border"}
        borderRadius="200"
      >
        <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h3" variant="headingMd">
                {plan.name}
              </Text>
              {isCurrent && <Badge tone="success">{t.current_plan}</Badge>}
              {plan.highlighted && !isCurrent && (
                <Badge tone="info">{t.popular}</Badge>
              )}
            </InlineStack>

            <Text as="p" variant="headingXl">
              {plan.price === 0 ? t.free : formatCurrency(plan.price, "USD", numLocale)}
              {plan.price > 0 && (
                <Text as="span" variant="bodySm" tone="subdued">
                  {t.per_month}
                </Text>
              )}
            </Text>

            <Divider />

            <BlockStack gap="100">
              <Text as="p" variant="bodySm">
                {plan.maxOrders === "unlimited" ? t.unlimited : plan.maxOrders} {t.ai_orders_per_month}
              </Text>
              <Text as="p" variant="bodySm">
                {plan.maxProducts} {t.products}
              </Text>
            </BlockStack>

            <Divider />

            <BlockStack gap="100">
              {plan.featureKeys.map((fk, idx) => (
                <Text as="p" variant="bodySm" key={idx}>
                  {t[fk]}
                </Text>
              ))}
            </BlockStack>
          </BlockStack>

          <div style={{ flexGrow: 1 }} />

          <Box paddingBlockStart="200">
            {isCurrent ? (
              <Button disabled fullWidth>
                {t.current_plan}
              </Button>
            ) : (
              <Button
                variant={isUpgrade ? "primary" : undefined}
                onClick={() => requestPlanChange(plan.slug)}
                loading={loading === plan.slug}
                fullWidth
              >
                {isUpgrade ? t.upgrade_to_plan : t.downgrade}
              </Button>
            )}
          </Box>
        </div>
      </Box>
    );
  };

  // ─── Table view ─────────────────────────────────────────────────────────────
  const renderTableView = () => {
    const checkMark = <Icon source={CheckCircleIcon} tone="success" />;
    const crossMark = <Icon source={XCircleIcon} tone="critical" />;

    const rows = [
      [
        t.ai_orders_per_month,
        ...PLANS.map(p => p.maxOrders === "unlimited" ? t.unlimited : p.maxOrders),
      ],
      [
        t.max_products,
        ...PLANS.map(p => p.maxProducts),
      ],
      [
        t.feature_support,
        ...PLANS.map(p => p.support),
      ],
      [
        t.feature_analytics,
        ...PLANS.map(p => p.analytics ? checkMark : crossMark),
      ],
      [
        t.feature_api_access,
        ...PLANS.map(p => p.apiAccess ? checkMark : crossMark),
      ],
      [
        t.price,
        ...PLANS.map(p => p.price === 0 ? t.free : `${formatCurrency(p.price, "USD", numLocale)}${t.per_month}`),
      ],
    ];

    const headings = [
      "",
      ...PLANS.map(p => {
        const isCurrent = p.slug === currentPlanSlug;
        return isCurrent ? `${p.name} ★` : p.name;
      }),
    ];

    return (
      <BlockStack gap="400">
        <DataTable
          columnContentTypes={["text", "text", "text", "text", "text"]}
          headings={headings}
          rows={rows}
          hoverable
        />
        <InlineStack gap="300" align="center">
          {PLANS.map(plan => {
            const isCurrent = plan.slug === currentPlanSlug;
            const isUpgrade = PLANS.findIndex(p => p.slug === plan.slug) > PLANS.findIndex(p => p.slug === currentPlanSlug);
            return (
              <Button
                key={plan.slug}
                variant={isUpgrade ? "primary" : undefined}
                disabled={isCurrent}
                onClick={() => requestPlanChange(plan.slug)}
                loading={loading === plan.slug}
                size="slim"
              >
                {isCurrent ? t.current_plan : t.select_plan}
              </Button>
            );
          })}
        </InlineStack>
      </BlockStack>
    );
  };

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingMd">
            {t.choose_plan}
          </Text>
          <ButtonGroup>
            <Button
              pressed={viewMode === "cards"}
              onClick={() => setViewMode("cards")}
              size="slim"
            >
              {t.view_cards}
            </Button>
            <Button
              pressed={viewMode === "table"}
              onClick={() => setViewMode("table")}
              size="slim"
            >
              {t.view_table}
            </Button>
          </ButtonGroup>
        </InlineStack>
        <Divider />

        {error && (
          <ErrorBanner
            error={error}
            onRetry={() => { setError(null); if (confirmPlan) executePlanChange(confirmPlan.slug); }}
            onDismiss={() => setError(null)}
          />
        )}

        {success && (
          <Banner tone="success" onDismiss={() => setSuccess(null)}>
            <p>{success}</p>
          </Banner>
        )}

        {viewMode === "table" ? (
          renderTableView()
        ) : (
          <>
            {/* Desktop/Tablet grid */}
            <div className="plan-grid">
              <Grid>
                {PLANS.map(plan => (
                  <Grid.Cell key={plan.slug} columnSpan={{ xs: 6, sm: 6, md: 3, lg: 3, xl: 3 }}>
                    {renderPlanCard(plan)}
                  </Grid.Cell>
                ))}
              </Grid>
            </div>

            {/* Mobile carousel */}
            <div>
              <div
                className="plan-carousel"
                ref={carouselRef}
                onScroll={handleCarouselScroll}
              >
                {PLANS.map(plan => (
                  <div key={plan.slug} className="plan-carousel-item">
                    {renderPlanCard(plan)}
                  </div>
                ))}
              </div>
              <div className="plan-carousel-dots">
                <Button
                  variant="plain"
                  size="micro"
                  onClick={() => scrollToIndex(Math.max(0, activeCarouselIndex - 1))}
                  disabled={activeCarouselIndex === 0}
                  accessibilityLabel="Previous"
                >
                  ←
                </Button>
                {PLANS.map((_, idx) => (
                  <button
                    key={idx}
                    className={`plan-carousel-dot ${idx === activeCarouselIndex ? "plan-carousel-dot--active" : "plan-carousel-dot--inactive"}`}
                    onClick={() => scrollToIndex(idx)}
                    aria-label={`Plan ${idx + 1}`}
                  />
                ))}
                <Button
                  variant="plain"
                  size="micro"
                  onClick={() => scrollToIndex(Math.min(PLANS.length - 1, activeCarouselIndex + 1))}
                  disabled={activeCarouselIndex === PLANS.length - 1}
                  accessibilityLabel="Next"
                >
                  →
                </Button>
              </div>
            </div>
          </>
        )}
      </BlockStack>

      {/* Confirmation modal */}
      {confirmPlan && (
        <Modal
          open
          onClose={() => setConfirmPlan(null)}
          title={t.confirm_plan_change}
          primaryAction={{
            content: PLANS.findIndex(p => p.slug === confirmPlan.slug) > PLANS.findIndex(p => p.slug === currentPlanSlug)
              ? t.confirm_upgrade
              : t.confirm_downgrade,
            onAction: () => executePlanChange(confirmPlan.slug),
            loading: loading === confirmPlan.slug,
            destructive: PLANS.findIndex(p => p.slug === confirmPlan.slug) < PLANS.findIndex(p => p.slug === currentPlanSlug),
          }}
          secondaryActions={[{ content: t.cancel, onAction: () => setConfirmPlan(null) }]}
        >
          <Modal.Section>
            <BlockStack gap="300">
              <Text as="p" variant="bodyMd">
                {t.plan_change_from}{" "}
                <Text as="span" fontWeight="semibold">{PLANS.find(p => p.slug === currentPlanSlug)?.name} ({formatCurrency(PLANS.find(p => p.slug === currentPlanSlug)?.price || 0, "USD", numLocale)}{t.per_month})</Text>
                {" "}{t.plan_change_to}{" "}
                <Text as="span" fontWeight="semibold">{confirmPlan.name} ({formatCurrency(confirmPlan.price, "USD", numLocale)}{t.per_month})</Text>
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">{t.plan_change_effective}</Text>
              <Text as="p" variant="bodySm" tone="subdued">{t.plan_change_prorated}</Text>
            </BlockStack>
          </Modal.Section>
        </Modal>
      )}

      {/* Blocked downgrade modal */}
      {blockedDowngrade && (
        <Modal
          open
          onClose={() => setBlockedDowngrade(null)}
          title={`${t.downgrade_blocked_title}`}
          primaryAction={{ content: t.understood, onAction: () => setBlockedDowngrade(null) }}
        >
          <Modal.Section>
            <BlockStack gap="300">
              <Banner tone="warning">
                <BlockStack gap="200">
                  {blockedDowngrade.issues.map((issue, idx) => (
                    <Text as="p" variant="bodySm" key={idx}>{issue}</Text>
                  ))}
                </BlockStack>
              </Banner>
              <Text as="p" variant="bodySm" tone="subdued">
                {t.downgrade_blocked_instructions}
              </Text>
            </BlockStack>
          </Modal.Section>
        </Modal>
      )}
    </Card>
  );
}
