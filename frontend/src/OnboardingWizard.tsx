import { useState, useCallback, useRef, useEffect } from "react";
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
  TextField,
  Tooltip,
} from "@shopify/polaris";
import {
  CheckCircleIcon,
  MinusCircleIcon,
  PlayIcon,
  ClipboardIcon,
  ExternalIcon,
  SearchIcon,
} from "@shopify/polaris-icons";
import { useApiClient } from "./hooks/useApiClient";
import { useI18n } from "./i18n";
import { AnalyticsEvents } from "./lib/analytics";
import { useAppStore } from "./stores/useAppStore";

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

type StepStatus = "pending" | "in_progress" | "completed" | "error";

interface OnboardingWizardProps {
  shopDomain?: string;
  onComplete?: () => void;
}

interface TestResult {
  query: string;
  productsFound: number;
  recommendations: string[];
  responseTimeMs: number;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
  const { t } = useI18n();
  const api = useApiClient();
  const startTimeRef = useRef<number>(0);
  const { auth } = useAppStore();
  const setOnboardingComplete = useAppStore((s) => s.addToast);

  // Current step (0-indexed)
  const [currentStep, setCurrentStep] = useState(0);
  const [stepStatuses, setStepStatuses] = useState<StepStatus[]>(["pending", "pending", "pending"]);

  // Step 1 state
  const [productCount, setProductCount] = useState<number | null>(null);
  const [indexingProgress, setIndexingProgress] = useState(0);
  const [indexingEstimate, setIndexingEstimate] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  // Step 2 state
  const [testQuery, setTestQuery] = useState("");
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  // Step 3 state
  const [copied, setCopied] = useState<string | null>(null);

  const shopDomain = auth.shop || "your-store.myshopify.com";
  const mcpEndpoint = `${window.location.origin}/mcp/${shopDomain}`;

  // ─── Step status helpers ───────────────────────────────────────────────────

  const updateStepStatus = useCallback((stepIndex: number, status: StepStatus) => {
    setStepStatuses((prev) => {
      const next = [...prev];
      next[stepIndex] = status;
      return next;
    });
  }, []);

  const overallProgress = Math.round(
    (stepStatuses.filter((s) => s === "completed").length / 3) * 100
  );

  // ─── Step 1: Connect & Index ──────────────────────────────────────────────

  const runStep1 = useCallback(async () => {
    setIsConnecting(true);
    updateStepStatus(0, "in_progress");
    startTimeRef.current = Date.now();

    const urlParams = new URLSearchParams(window.location.search);
    const shop = urlParams.get("shop") || "unknown";
    AnalyticsEvents.onboardingStarted(shop);

    try {
      // Check connection
      const connResp = await api.get<{ connected: boolean; error?: string }>(
        "/api/onboarding/check-connection"
      );
      if (!connResp.ok || !connResp.data.connected) {
        throw new Error(connResp.data?.error || "Cannot connect to store");
      }

      // Sync catalog
      const syncResp = await api.post<{
        productCount?: number;
        estimatedSeconds?: number;
      }>("/api/onboarding/sync-catalog");

      if (!syncResp.ok) throw new Error("Catalog sync failed");

      const count = syncResp.data.productCount || 0;
      setProductCount(count);

      // Simulate indexing progress
      const estimateSec = syncResp.data.estimatedSeconds || Math.max(5, Math.ceil(count / 50));
      setIndexingEstimate(`~${estimateSec}s`);

      // Poll indexing progress (or simulate)
      let progress = 0;
      const interval = setInterval(() => {
        progress += Math.random() * 15 + 5;
        if (progress >= 100) {
          progress = 100;
          clearInterval(interval);
        }
        setIndexingProgress(Math.round(progress));
      }, (estimateSec * 1000) / 10);

      // Run enrichment
      const enrichResp = await api.post<{
        totalProducts?: number;
        enrichedCount?: number;
      }>("/api/onboarding/first-enrichment");

      clearInterval(interval);
      setIndexingProgress(100);

      if (!enrichResp.ok) throw new Error("Enrichment failed");

      AnalyticsEvents.onboardingStepCompleted(
        "connect",
        "Connect & Index",
        Math.round((Date.now() - startTimeRef.current) / 1000)
      );

      updateStepStatus(0, "completed");
      setCurrentStep(1);
    } catch (err) {
      updateStepStatus(0, "error");
    } finally {
      setIsConnecting(false);
    }
  }, [api, updateStepStatus]);

  // ─── Step 2: Test AI Agent ────────────────────────────────────────────────

  const runTestQuery = useCallback(async () => {
    if (!testQuery.trim()) return;

    setIsTesting(true);
    setTestError(null);
    setTestResult(null);

    const stepStart = Date.now();

    try {
      const resp = await api.post<{
        products?: Array<{ title: string; price: string }>;
        recommendations?: string[];
        responseTimeMs?: number;
      }>("/api/onboarding/test-agent", {
        query: testQuery,
      });

      if (!resp.ok) throw new Error("Agent test failed");

      setTestResult({
        query: testQuery,
        productsFound: resp.data.products?.length || 0,
        recommendations: resp.data.recommendations || [],
        responseTimeMs: resp.data.responseTimeMs || Date.now() - stepStart,
      });

      // Mark step 2 completed on first successful test
      if (stepStatuses[1] !== "completed") {
        AnalyticsEvents.onboardingStepCompleted(
          "test",
          "Test AI Agent",
          Math.round((Date.now() - stepStart) / 1000)
        );
        updateStepStatus(1, "completed");
      }
    } catch (err) {
      setTestError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsTesting(false);
    }
  }, [testQuery, api, stepStatuses, updateStepStatus]);

  // ─── Step 3: Share & Go Live ──────────────────────────────────────────────

  const handleCopy = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(label);
        setTimeout(() => setCopied(null), 2000);
      } catch {
        // Fallback
        const el = document.createElement("textarea");
        el.value = text;
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
        setCopied(label);
        setTimeout(() => setCopied(null), 2000);
      }
    },
    []
  );

  const handleFinish = useCallback(() => {
    const totalDuration = Math.round((Date.now() - startTimeRef.current) / 1000);
    AnalyticsEvents.onboardingCompleted(shopDomain, totalDuration);
    AnalyticsEvents.onboardingStepCompleted("share", "Share & Go Live", 0);
    updateStepStatus(2, "completed");
    setOnboardingComplete({ content: "Onboarding complete! Your store is ready for AI agents.", tone: "success" });
    onComplete?.();
  }, [shopDomain, updateStepStatus, setOnboardingComplete, onComplete]);

  // Auto-advance to step 3 when step 2 completes
  useEffect(() => {
    if (stepStatuses[1] === "completed" && currentStep === 1) {
      const timer = setTimeout(() => setCurrentStep(2), 800);
      return () => clearTimeout(timer);
    }
  }, [stepStatuses, currentStep]);

  // ─── Step Content Renderers ───────────────────────────────────────────────

  const renderStep1Content = () => (
    <BlockStack gap="400">
      <Text as="h3" variant="headingMd">
        Step 1: Connect Your Store
      </Text>
      <Text as="p" variant="bodyMd" tone="subdued">
        We'll connect to your Shopify store via OAuth and index your product catalog
        so AI agents can search and recommend your products.
      </Text>

      {stepStatuses[0] === "completed" ? (
        <Banner tone="success">
          <BlockStack gap="200">
            <Text as="p" variant="bodyMd">
              Connected! {productCount} products indexed and ready for AI agents.
            </Text>
          </BlockStack>
        </Banner>
      ) : stepStatuses[0] === "in_progress" ? (
        <BlockStack gap="300">
          <InlineStack gap="200" blockAlign="center">
            <Spinner size="small" accessibilityLabel="Indexing..." />
            <Text as="p" variant="bodyMd">
              Indexing your catalog...{" "}
              {indexingEstimate && <Text as="span" tone="subdued">({indexingEstimate})</Text>}
            </Text>
          </InlineStack>
          <ProgressBar progress={indexingProgress} size="small" tone="primary" />
          {productCount !== null && (
            <Text as="p" variant="bodySm" tone="subdued">
              {productCount} products found
            </Text>
          )}
        </BlockStack>
      ) : stepStatuses[0] === "error" ? (
        <Banner tone="critical">
          <Text as="p" variant="bodyMd">
            Connection failed. Please check your Shopify app permissions and try again.
          </Text>
        </Banner>
      ) : null}

      {stepStatuses[0] !== "completed" && (
        <Button
          variant="primary"
          onClick={runStep1}
          loading={isConnecting}
          disabled={isConnecting}
          icon={PlayIcon}
        >
          {stepStatuses[0] === "error" ? "Retry Connection" : "Connect & Index"}
        </Button>
      )}
    </BlockStack>
  );

  const renderStep2Content = () => (
    <BlockStack gap="400">
      <Text as="h3" variant="headingMd">
        Step 2: Test Your AI Agent
      </Text>
      <Text as="p" variant="bodyMd" tone="subdued">
        Try a product search to see how AI agents will interact with your catalog via MCP.
      </Text>

      <InlineStack gap="300" blockAlign="end">
        <div style={{ flexGrow: 1 }}>
          <TextField
            label="Search query"
            labelHidden
            value={testQuery}
            onChange={setTestQuery}
            placeholder="e.g. red sneakers under $100"
            autoComplete="off"
            disabled={isTesting}
            connectedRight={
              <Button
                onClick={runTestQuery}
                loading={isTesting}
                disabled={isTesting || !testQuery.trim()}
                icon={SearchIcon}
              >
                Test
              </Button>
            }
          />
        </div>
      </InlineStack>

      {testError && (
        <Banner tone="critical">
          <Text as="p" variant="bodyMd">{testError}</Text>
        </Banner>
      )}

      {testResult && (
        <Box padding="300" borderRadius="200" background="bg-surface-success">
          <BlockStack gap="200">
            <InlineStack gap="200" blockAlign="center">
              <Icon source={CheckCircleIcon} tone="success" />
              <Text as="p" variant="bodyMd" fontWeight="semibold">
                Your store is ready for AI agents!
              </Text>
            </InlineStack>
            <Text as="p" variant="bodySm" tone="subdued">
              Found {testResult.productsFound} products in {testResult.responseTimeMs}ms
            </Text>
            {testResult.recommendations.length > 0 && (
              <Text as="p" variant="bodySm">
                Top recommendations: {testResult.recommendations.slice(0, 3).join(", ")}
              </Text>
            )}
          </BlockStack>
        </Box>
      )}
    </BlockStack>
  );

  const renderStep3Content = () => (
    <BlockStack gap="400">
      <Text as="h3" variant="headingMd">
        Step 3: Share With Your Clients
      </Text>
      <Text as="p" variant="bodyMd" tone="subdued">
        Share your MCP endpoint with AI agents so they can start selling your products.
      </Text>

      {/* MCP Endpoint */}
      <Box padding="300" borderRadius="200" background="bg-surface-secondary">
        <BlockStack gap="200">
          <Text as="p" variant="bodySm" fontWeight="semibold">
            MCP Endpoint URL
          </Text>
          <InlineStack gap="200" blockAlign="center" wrap={false}>
            <Box minWidth="0" overflowX="hidden">
              <Text as="p" variant="bodyMd" breakWord>
                {mcpEndpoint}
              </Text>
            </Box>
            <Tooltip content={copied === "endpoint" ? "Copied!" : "Copy"}>
              <Button
                icon={ClipboardIcon}
                variant="plain"
                onClick={() => handleCopy(mcpEndpoint, "endpoint")}
                accessibilityLabel="Copy MCP endpoint"
              />
            </Tooltip>
          </InlineStack>
        </BlockStack>
      </Box>

      {/* Integration snippet */}
      <Box padding="300" borderRadius="200" background="bg-surface-secondary">
        <BlockStack gap="200">
          <Text as="p" variant="bodySm" fontWeight="semibold">
            Integration Code (for AI agent developers)
          </Text>
          <Box padding="200" borderRadius="100" background="bg-surface">
            <pre style={{ margin: 0, fontSize: "12px", overflowX: "auto", whiteSpace: "pre-wrap" }}>
{`{
  "mcpServers": {
    "agentic-commerce": {
      "url": "${mcpEndpoint}",
      "transport": "streamable-http"
    }
  }
}`}
            </pre>
          </Box>
          <Button
            icon={ClipboardIcon}
            variant="plain"
            onClick={() =>
              handleCopy(
                JSON.stringify(
                  {
                    mcpServers: {
                      "agentic-commerce": {
                        url: mcpEndpoint,
                        transport: "streamable-http",
                      },
                    },
                  },
                  null,
                  2
                ),
                "snippet"
              )
            }
          >
            {copied === "snippet" ? "Copied!" : "Copy integration code"}
          </Button>
        </BlockStack>
      </Box>

      {/* Quick guide */}
      <Banner tone="info">
        <BlockStack gap="100">
          <Text as="p" variant="bodyMd" fontWeight="semibold">
            How it works for your customers
          </Text>
          <Text as="p" variant="bodySm">
            1. An AI agent connects to your MCP endpoint
          </Text>
          <Text as="p" variant="bodySm">
            2. It searches your catalog, gets recommendations, and creates checkouts
          </Text>
          <Text as="p" variant="bodySm">
            3. You see AI-driven sales in your dashboard with full attribution
          </Text>
        </BlockStack>
      </Banner>

      <InlineStack gap="300">
        <Button variant="primary" onClick={handleFinish}>
          Go to Dashboard
        </Button>
        <Button
          variant="plain"
          icon={ExternalIcon}
          url="https://docs.agentic-commerce.com/getting-started"
          external
        >
          Full documentation
        </Button>
      </InlineStack>
    </BlockStack>
  );

  // ─── Step indicator ───────────────────────────────────────────────────────

  const stepLabels = ["Connect Store", "Test Agent", "Go Live"];

  return (
    <Card>
      <BlockStack gap="400">
        {/* Header */}
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingLg">
            Get Started
          </Text>
          <InlineStack gap="200" blockAlign="center">
            <Badge tone={overallProgress === 100 ? "success" : "info"}>
              {stepStatuses.filter((s) => s === "completed").length}/3 steps
            </Badge>
            {currentStep < 2 && (
              <Button variant="plain" onClick={() => onComplete?.()}>
                Skip for now
              </Button>
            )}
          </InlineStack>
        </InlineStack>

        <ProgressBar progress={overallProgress} size="small" tone="primary" />

        {/* Step tabs */}
        <InlineStack gap="400" align="center">
          {stepLabels.map((label, i) => (
            <InlineStack key={label} gap="200" blockAlign="center">
              {stepStatuses[i] === "completed" ? (
                <Icon source={CheckCircleIcon} tone="success" />
              ) : (
                <Box
                  minWidth="24px"
                  minHeight="24px"
                  borderRadius="full"
                  background={i === currentStep ? "bg-fill-info" : "bg-surface-secondary"}
                  padding="050"
                >
                  <Text
                    as="span"
                    variant="bodySm"
                    fontWeight="bold"
                    alignment="center"
                    tone={i === currentStep ? "text-inverse" : "subdued"}
                  >
                    {i + 1}
                  </Text>
                </Box>
              )}
              <Button
                variant="plain"
                onClick={() => {
                  // Allow navigating back to completed steps
                  if (stepStatuses[i] === "completed" || i <= currentStep) {
                    setCurrentStep(i);
                  }
                }}
                disabled={i > currentStep && stepStatuses[i] !== "completed"}
              >
                <Text
                  as="span"
                  variant="bodySm"
                  fontWeight={i === currentStep ? "bold" : "regular"}
                  tone={stepStatuses[i] === "completed" ? "success" : i === currentStep ? undefined : "subdued"}
                >
                  {label}
                </Text>
              </Button>
            </InlineStack>
          ))}
        </InlineStack>

        <Divider />

        {/* Active step content */}
        {currentStep === 0 && renderStep1Content()}
        {currentStep === 1 && renderStep2Content()}
        {currentStep === 2 && renderStep3Content()}
      </BlockStack>
    </Card>
  );
}
