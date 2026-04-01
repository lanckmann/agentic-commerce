/**
 * GDPR Analytics Consent Banner
 * ────────────────────────────────
 * Shows a consent banner for analytics tracking.
 * Respects user's choice and persists to localStorage.
 */

import { useState, useEffect } from "react";
import { Banner, Button, InlineStack, Text } from "@shopify/polaris";
import {
  grantAnalyticsConsent,
  revokeAnalyticsConsent,
  hasAnalyticsConsent,
} from "../lib/analytics";
import { useI18n } from "../i18n";

interface AnalyticsConsentBannerProps {
  onConsentChange?: (consented: boolean) => void;
}

const CONSENT_DISMISSED_KEY = "agentic_consent_dismissed";

export function AnalyticsConsentBanner({ onConsentChange }: AnalyticsConsentBannerProps) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Check if user has already made a choice
    const dismissed = localStorage.getItem(CONSENT_DISMISSED_KEY);
    const currentConsent = hasAnalyticsConsent();
    
    // Show banner only if not previously dismissed
    if (!dismissed && !currentConsent) {
      setVisible(true);
    }
  }, []);

  const handleAccept = () => {
    grantAnalyticsConsent();
    setVisible(false);
    localStorage.setItem(CONSENT_DISMISSED_KEY, "true");
    onConsentChange?.(true);
  };

  const handleDecline = () => {
    revokeAnalyticsConsent();
    setVisible(false);
    localStorage.setItem(CONSENT_DISMISSED_KEY, "true");
    onConsentChange?.(false);
  };

  if (!visible) {
    return null;
  }

  return (
    <div
      style={{
        position: "fixed",
        bottom: 16,
        left: 16,
        right: 16,
        zIndex: 1000,
        maxWidth: 600,
        margin: "0 auto",
      }}
    >
      <Banner
        title={t.consent_title || "Cookies & Analytics"}
        tone="info"
        onDismiss={handleDecline}
      >
        <Text as="p" variant="bodyMd">
          {t.consent_message ||
            "We use analytics to improve your experience. Your data stays anonymous and is never sold."}
        </Text>
        <div style={{ marginTop: 12 }}>
          <InlineStack gap="300">
            <Button onClick={handleAccept} variant="primary">
              {t.consent_accept || "Accept"}
            </Button>
            <Button onClick={handleDecline}>
              {t.consent_decline || "Decline"}
            </Button>
          </InlineStack>
        </div>
      </Banner>
    </div>
  );
}

/**
 * Hook to manage consent state
 */
export function useAnalyticsConsent() {
  const [consented, setConsented] = useState(() => hasAnalyticsConsent());

  const grant = () => {
    grantAnalyticsConsent();
    setConsented(true);
  };

  const revoke = () => {
    revokeAnalyticsConsent();
    setConsented(false);
  };

  return {
    consented,
    grant,
    revoke,
    hasConsent: hasAnalyticsConsent,
  };
}

export default AnalyticsConsentBanner;
