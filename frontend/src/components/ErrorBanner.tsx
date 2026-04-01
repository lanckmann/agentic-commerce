/**
 * Reusable ErrorBanner component.
 * Displays a categorized error with actionable buttons (retry, reauth, support, dismiss).
 * Uses Polaris Banner + Button components and the centralized categorizeError utility.
 */

import { useState, useEffect, useCallback } from "react";
import { Banner, Button, InlineStack, Box, Text } from "@shopify/polaris";
import type { CategorizedError, ErrorAction } from "../utils/errorMessages";

interface ErrorBannerProps {
  error: CategorizedError;
  onRetry?: () => void;
  onDismiss?: () => void;
  supportEmail?: string;
}

export function ErrorBanner({
  error,
  onRetry,
  onDismiss,
  supportEmail = "support@example.com",
}: ErrorBannerProps) {
  const [countdown, setCountdown] = useState<number | null>(
    error.retryDelaySeconds ?? null,
  );
  const [autoRetryFired, setAutoRetryFired] = useState(false);

  // Countdown timer for 429 rate-limit errors
  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const id = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [countdown]);

  // Auto-retry when countdown reaches 0
  useEffect(() => {
    if (countdown === 0 && !autoRetryFired && onRetry) {
      setAutoRetryFired(true);
      onRetry();
    }
  }, [countdown, autoRetryFired, onRetry]);

  const handleAction = useCallback(
    (action: ErrorAction) => {
      switch (action.type) {
        case "retry":
          onRetry?.();
          break;
        case "reauth":
          // Redirect to Shopify auth
          window.location.href = "/auth";
          break;
        case "support":
          window.open(`mailto:${supportEmail}?subject=Error ${error.errorCode}`, "_blank");
          break;
        case "dismiss":
          onDismiss?.();
          break;
      }
    },
    [onRetry, onDismiss, supportEmail, error.errorCode],
  );

  return (
    <Banner tone={error.tone} title={error.title} onDismiss={onDismiss}>
      <Box paddingBlockEnd="200">
        <Text as="p" variant="bodyMd">{error.description}</Text>
      </Box>
      {countdown !== null && countdown > 0 && (
        <Box paddingBlockEnd="200">
          <Text as="p" variant="bodySm" tone="subdued">
            {countdown}s...
          </Text>
        </Box>
      )}
      <InlineStack gap="300">
        {error.actions.map((action, idx) => (
          <Button
            key={idx}
            onClick={() => handleAction(action)}
            variant={action.type === "retry" || action.type === "reauth" ? "primary" : "plain"}
            disabled={action.type === "retry" && countdown !== null && countdown > 0}
          >
            {action.label}
          </Button>
        ))}
      </InlineStack>
      <Box paddingBlockStart="200">
        <Text as="p" variant="bodySm" tone="subdued">
          {error.errorCode}
        </Text>
      </Box>
    </Banner>
  );
}
