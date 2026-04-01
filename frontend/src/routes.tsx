import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";
import { SkeletonBodyText, Page, Card } from "@shopify/polaris";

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

// Skeleton fallback component
function PageSkeleton() {
  return (
    <Page>
      <Card>
        <SkeletonBodyText lines={8} />
      </Card>
    </Page>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/analytics" element={<AnalyticsFunnel />} />
        <Route path="/loyalty" element={<LoyaltyPage />} />
        <Route path="/api-keys" element={<ApiKeysPage />} />
        <Route path="/templates" element={<TemplatesPage />} />
        <Route path="/a2a" element={<A2AInboxPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/health" element={<HealthPage />} />
        <Route path="/audit" element={<AuditLogsPage />} />
        <Route path="/scheduler" element={<SchedulerPage />} />
        <Route path="/webhooks" element={<WebhooksPage />} />
        <Route path="/rate-limit" element={<RateLimitPage />} />
        <Route path="/exports" element={<ExportsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
