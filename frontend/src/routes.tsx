import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import {
  SkeletonBodyText,
  SkeletonDisplayText,
  SkeletonPage,
  Card,
  BlockStack,
  Layout,
} from "@shopify/polaris";
import { useAppStore } from "./stores/useAppStore";

// Lazy-load all pages for code splitting
const Dashboard = lazy(() => import("./Dashboard").then(m => ({ default: m.Dashboard })));
const AnalyticsFunnel = lazy(() => import("./AnalyticsFunnel").then(m => ({ default: m.AnalyticsFunnel })));
const LoyaltyPage = lazy(() => import("./pages/LoyaltyPage").then(m => ({ default: m.LoyaltyPage })));
const ApiKeysPage = lazy(() => import("./pages/ApiKeysPage").then(m => ({ default: m.ApiKeysPage })));
const TemplatesPage = lazy(() => import("./pages/TemplatesPage").then(m => ({ default: m.TemplatesPage })));
const A2AInboxPage = lazy(() => import("./pages/A2AInboxPage").then(m => ({ default: m.A2AInboxPage })));
const BillingPage = lazy(() => import("./pages/BillingPage").then(m => ({ default: m.BillingPage })));
const HealthPage = lazy(() => import("./pages/HealthPage").then(m => ({ default: m.HealthPage })));
const AuditLogsPage = lazy(() => import("./pages/AuditLogsPage").then(m => ({ default: m.AuditLogsPage })));
const SchedulerPage = lazy(() => import("./pages/SchedulerPage").then(m => ({ default: m.SchedulerPage })));
const WebhooksPage = lazy(() => import("./pages/WebhooksPage").then(m => ({ default: m.WebhooksPage })));
const RateLimitPage = lazy(() => import("./pages/RateLimitPage").then(m => ({ default: m.RateLimitPage })));
const ExportsPage = lazy(() => import("./pages/ExportsPage").then(m => ({ default: m.ExportsPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then(m => ({ default: m.LoginPage })));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage").then(m => ({ default: m.NotFoundPage })));
const OnboardingPage = lazy(() => import("./OnboardingWizard").then(m => ({ default: m.OnboardingWizard })));

// Skeleton fallback component for Suspense lazy loading
function PageSkeleton() {
  return (
    <SkeletonPage>
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
              {[1, 2, 3].map((i) => (
                <Card key={i}>
                  <BlockStack gap="200">
                    <SkeletonBodyText lines={1} />
                    <SkeletonDisplayText size="medium" />
                  </BlockStack>
                </Card>
              ))}
            </div>
            <Card>
              <SkeletonBodyText lines={8} />
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </SkeletonPage>
  );
}

// Guard: redirect to onboarding if not completed
function RequireOnboarding({ children }: { children: React.ReactNode }) {
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  if (!onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        {/* Onboarding — always accessible */}
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/login" element={<LoginPage />} />

        {/* Protected routes — require onboarding */}
        <Route path="/" element={<RequireOnboarding><Dashboard /></RequireOnboarding>} />
        <Route path="/analytics" element={<RequireOnboarding><AnalyticsFunnel /></RequireOnboarding>} />
        <Route path="/loyalty" element={<RequireOnboarding><LoyaltyPage /></RequireOnboarding>} />
        <Route path="/api-keys" element={<RequireOnboarding><ApiKeysPage /></RequireOnboarding>} />
        <Route path="/templates" element={<RequireOnboarding><TemplatesPage /></RequireOnboarding>} />
        <Route path="/a2a" element={<RequireOnboarding><A2AInboxPage /></RequireOnboarding>} />
        <Route path="/billing" element={<RequireOnboarding><BillingPage /></RequireOnboarding>} />
        <Route path="/health" element={<RequireOnboarding><HealthPage /></RequireOnboarding>} />
        <Route path="/audit" element={<RequireOnboarding><AuditLogsPage /></RequireOnboarding>} />
        <Route path="/scheduler" element={<RequireOnboarding><SchedulerPage /></RequireOnboarding>} />
        <Route path="/webhooks" element={<RequireOnboarding><WebhooksPage /></RequireOnboarding>} />
        <Route path="/rate-limit" element={<RequireOnboarding><RateLimitPage /></RequireOnboarding>} />
        <Route path="/exports" element={<RequireOnboarding><ExportsPage /></RequireOnboarding>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
