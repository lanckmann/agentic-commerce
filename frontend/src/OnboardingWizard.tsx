import { useState, useCallback, useRef } from "react";
import {
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
  Banner,
  ProgressBar,
  Badge,
  Box,
  Divider,
  Icon,
  Spinner,
} from "@shopify/polaris";
import {
  CheckCircleIcon,
  MinusCircleIcon,
  PlayIcon,
  StarFilledIcon,
} from "@shopify/polaris-icons";
import { useApiClient } from "./hooks/useApiClient";
import { useI18n } from "./i18n";
import { AnalyticsEvents } from "./lib/analytics";

// ─── Spin animation CSS (injected once) ──────────────────────────────────────

const SPIN_STYLE_ID = "onboarding-spin-animation";
if (typeof document !== "undefined" && !document.getElementById(SPIN_STYLE_ID)) {
  const style = document.createElement("style");
  style.id = SPIN_STYLE_ID;
  style.textContent = `
    @keyframes onboarding-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .spin-animation {
      animation: onboarding-spin 1.5s linear infinite;
      display: inline-block;
    }
    @media (prefers-reduced-motion: reduce) {
      .spin-animation {
        animation: none;
      }
    }
  `;
  document.head.appendChild(style);
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  status: "pending" | "in_progress" | "completed" | "error";
  errorMessage?: string;
  progressText?: string;
  progressPercent?: number;
}

interface OnboardingWizardProps {
  shopDomain?: string;
  onComplete?: () => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
  const { t } = useI18n();
  const api = useApiClient();
  const startTimeRef = useRef<number>(0);
  const stepStartTimeRef = useRef<number>(0);

  const [steps, setSteps] = useState<OnboardingStep[]>([
    {
      id: "connect",
      title: t.onboarding_step_connect,
      description: t.onboarding_step_connect_desc,
      status: "pending",
    },
    {
      id: "sync",
      title: t.onboarding_step_sync,
      description: t.onboarding_step_sync_desc,
      status: "pending",
    },
    {
      id: "enrich",
      title: t.onboarding_step_enrich,
      description: t.onboarding_step_enrich_desc,
      status: "pending",
    },
  ]);

  const [isRunning, setIsRunning] = useState(false);
  const [allComplete, setAllComplete] = useState(false);
  const [enrichmentStats, setEnrichmentStats] = useState<{
    total: number;
    enriched: number;
  } | null>(null);

  const updateStep = useCallback(
    (stepId: string, update: Partial<OnboardingStep>) => {
      setSteps((prev) =>
        prev.map((s) => (s.id === stepId ? { ...s, ...update } : s))
      );
    },
    []
  );

  // Step 1: Verify connection
  const runConnectionCheck = useCallback(async () => {
    updateStep("connect", { status: "in_progress", progressText: t.help_in_progress });

    try {
      const response = await api.get<{ connected: boolean; error?: string }>("/api/onboarding/check-connection");

      if (!response.ok) {
        throw new Error(`${t.connection_error} (${response.status})`);
      }

      if (!response.data.connected) {
        throw new Error(response.data.error || t.cannot_connect_store);
      }

      updateStep("connect", { status: "completed", progressText: undefined });
      return true;
    } catch (err) {
      updateStep("connect", {
        status: "error",
        errorMessage: err instanceof Error ? err.message : t.unknown_error,
        progressText: undefined,
      });
      return false;
    }
  }, [api.get, updateStep, t]);

  // Step 2: Sync catalog
  const runCatalogSync = useCallback(async () => {
    updateStep("sync", { status: "in_progress", progressText: t.help_in_progress });

    try {
      const response = await api.post<{ productCount?: number }>("/api/onboarding/sync-catalog");

      if (!response.ok) {
        throw new Error(`${t.sync_failed} (${response.status})`);
      }

      const count = response.data.productCount || 0;
      setEnrichmentStats({ total: count, enriched: 0 });

      updateStep("sync", {
        status: "completed",
        progressText: t.onboarding_products_synced.replace("{count}", String(count)),
      });
      return true;
    } catch (err) {
      updateStep("sync", {
        status: "error",
        errorMessage: err instanceof Error ? err.message : t.unknown_error,
        progressText: undefined,
      });
      return false;
    }
  }, [api.post, updateStep, t]);

  // Step 3: First enrichment
  const runFirstEnrichment = useCallback(async () => {
    updateStep("enrich", { status: "in_progress", progressText: t.help_in_progress });

    try {
      const response = await api.post<{ totalProducts?: number; enrichedCount?: number }>("/api/onboarding/first-enrichment");

      if (!response.ok) {
        throw new Error(`${t.enrichment_failed} (${response.status})`);
      }

      setEnrichmentStats((prev) => ({
        total: prev?.total || response.data.totalProducts || 0,
        enriched: response.data.enrichedCount || 0,
      }));

      updateStep("enrich", { status: "completed", progressText: undefined });
      return true;
    } catch (err) {
      updateStep("enrich", {
        status: "error",
        errorMessage: err instanceof Error ? err.message : t.unknown_error,
        progressText: undefined,
      });
      return false;
    }
  }, [api.post, updateStep, t]);

  // Run all steps sequentially
  const startOnboarding = useCallback(async () => {
    setIsRunning(true);
    setAllComplete(false);
    startTimeRef.current = Date.now();

    // Track onboarding started
    const urlParams = new URLSearchParams(window.location.search);
    const shopDomain = urlParams.get("shop") || "unknown";
    AnalyticsEvents.onboardingStarted(shopDomain);

    // Reset all steps
    setSteps((prev) => prev.map((s) => ({ ...s, status: "pending" as const, errorMessage: undefined, progressText: undefined, progressPercent: undefined })));

    stepStartTimeRef.current = Date.now();
    const step1 = await runConnectionCheck();
    if (!step1) {
      setIsRunning(false);
      return;
    }
    AnalyticsEvents.onboardingStepCompleted("connect", "Connection Check", Math.round((Date.now() - stepStartTimeRef.current) / 1000));

    stepStartTimeRef.current = Date.now();
    const step2 = await runCatalogSync();
    if (!step2) {
      setIsRunning(false);
      return;
    }
    AnalyticsEvents.onboardingStepCompleted("sync", "Catalog Sync", Math.round((Date.now() - stepStartTimeRef.current) / 1000));

    stepStartTimeRef.current = Date.now();
    const step3 = await runFirstEnrichment();
    if (!step3) {
      setIsRunning(false);
      return;
    }
    AnalyticsEvents.onboardingStepCompleted("enrich", "First Enrichment", Math.round((Date.now() - stepStartTimeRef.current) / 1000));

    // Track onboarding completed
    const totalDuration = Math.round((Date.now() - startTimeRef.current) / 1000);
    AnalyticsEvents.onboardingCompleted(shopDomain, totalDuration);

    setAllComplete(true);
    setIsRunning(false);
    onComplete?.();
  }, [runConnectionCheck, runCatalogSync, runFirstEnrichment, onComplete]);

  const completedCount = steps.filter((s) => s.status === "completed").length;
  const progressPercent = Math.round((completedCount / steps.length) * 100);

  // ─── Completed state: all 3 steps done ───────────────────────────────────
  if (allComplete) {
    return (
      <Card>
        <BlockStack gap="400">
          <InlineStack gap="300" blockAlign="center" align="center">
            <Icon source={CheckCircleIcon} tone="success" />
            <Text as="h2" variant="headingMd">{t.onboarding_complete_title}</Text>
          </InlineStack>

          <Banner tone="success">
            <BlockStack gap="200">
              <p>{t.onboarding_ready}</p>
              {/* Summary of completed steps */}
              {steps.map((step) => (
                <InlineStack key={step.id} gap="200" blockAlign="center">
                  <Icon source={CheckCircleIcon} tone="success" />
                  <Text as="span" variant="bodySm">
                    {step.title}
                    {step.progressText && ` — ${step.progressText}`}
                  </Text>
                </InlineStack>
              ))}
              {enrichmentStats && enrichmentStats.enriched > 0 && (
                <Text as="p" variant="bodySm" fontWeight="semibold">
                  {t.enrichment_stats.replace("{enriched}", String(enrichmentStats.enriched)).replace("{total}", String(enrichmentStats.total))}
                </Text>
              )}
            </BlockStack>
          </Banner>

          <InlineStack gap="300">
            <Button onClick={() => onComplete?.()}>{t.dismiss}</Button>
            <Button variant="plain" onClick={startOnboarding}>{t.resync_catalog}</Button>
          </InlineStack>
        </BlockStack>
      </Card>
    );
  }

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingMd">
            {t.onboarding_title}
          </Text>
          <InlineStack gap="200" blockAlign="center">
            <Badge tone="info">{`${completedCount}/${steps.length} ${t.onboarding_steps}`}</Badge>
            {!isRunning && (
              <Button variant="plain" onClick={() => onComplete?.()}>
                {t.skip_for_now}
              </Button>
            )}
          </InlineStack>
        </InlineStack>

        <ProgressBar progress={progressPercent} size="small" tone="primary" />

        <Divider />

        {/* Steps */}
        {steps.map((step) => (
          <Box
            key={step.id}
            padding="300"
            borderRadius="200"
            background={
              step.status === "completed"
                ? "bg-surface-success"
                : step.status === "error"
                ? "bg-surface-critical"
                : step.status === "in_progress"
                ? "bg-surface-info"
                : "bg-surface-secondary"
            }
          >
            <BlockStack gap="200">
              <InlineStack gap="300" blockAlign="center">
                {step.status === "completed" ? (
                  <Icon source={CheckCircleIcon} tone="success" />
                ) : step.status === "in_progress" ? (
                  <span className="spin-animation">
                    <Spinner size="small" accessibilityLabel={t.loading} />
                  </span>
                ) : step.status === "error" ? (
                  <Icon source={MinusCircleIcon} tone="critical" />
                ) : (
                  <Icon source={MinusCircleIcon} tone="subdued" />
                )}
                <BlockStack gap="100">
                  <Text as="p" variant="bodyMd" fontWeight="semibold">
                    {step.title}
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {step.description}
                  </Text>
                </BlockStack>
              </InlineStack>

              {/* Progress text for in-progress steps */}
              {step.status === "in_progress" && step.progressText && (
                <Text as="p" variant="bodySm" tone="subdued">
                  {step.progressText}
                </Text>
              )}

              {/* Progress bar if a percentage is available */}
              {step.status === "in_progress" && step.progressPercent != null && (
                <ProgressBar progress={step.progressPercent} size="small" tone="primary" />
              )}

              {step.status === "error" && step.errorMessage && (
                <Banner tone="critical">
                  <p>{step.errorMessage}</p>
                </Banner>
              )}
            </BlockStack>
          </Box>
        ))}

        {/* Enrichment stats */}
        {enrichmentStats && enrichmentStats.enriched > 0 && !allComplete && (
          <Banner tone="success">
            <p>
              <Icon source={StarFilledIcon} tone="success" />{" "}
              {t.enrichment_stats.replace("{enriched}", String(enrichmentStats.enriched)).replace("{total}", String(enrichmentStats.total))}
            </p>
          </Banner>
        )}

        {/* Action buttons */}
        <BlockStack gap="200">
          <InlineStack gap="300">
            <Button
              variant="primary"
              onClick={startOnboarding}
              loading={isRunning}
              disabled={isRunning}
              icon={PlayIcon}
            >
              {completedCount > 0 ? t.onboarding_resume : t.onboarding_start}
            </Button>
          </InlineStack>
          <Text as="p" variant="bodySm" tone="subdued">
            {t.skip_onboarding_reminder}
          </Text>
        </BlockStack>
      </BlockStack>
    </Card>
  );
}
