import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  InlineStack,
  TextField,
  Button,
  Banner,
  SkeletonBodyText,
  Box,
  Divider,
  Icon,
  Spinner,
} from "@shopify/polaris";
import { StoreIcon, LockIcon, AlertCircleIcon } from "@shopify/polaris-icons";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useI18n } from "../i18n";

// ── Types ──────────────────────────────────────────────────────────────

interface LoginSession {
  session_id: string;
  shop: string;
  redirect_uri: string;
  scope: string;
  state?: string;
  code_challenge?: string;
  expires_at: string;
}

interface LoginError {
  error: string;
  error_description: string;
  error_code?: "INVALID_DOMAIN" | "RATE_LIMIT_EXCEEDED" | "SESSION_EXPIRED" | "SESSION_NOT_FOUND" | "INTERNAL_ERROR";
}

type LoginState = "loading" | "ready" | "validating" | "submitting" | "error" | "expired";

// ── Shop Domain Validation ──────────────────────────────────────────────

const SHOP_DOMAIN_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

function validateShopDomain(domain: string): { valid: boolean; error?: string } {
  if (!domain || domain.trim().length === 0) {
    return { valid: false, error: undefined };
  }
  
  const trimmed = domain.trim().toLowerCase();
  
  if (trimmed.length > 255) {
    return { valid: false, error: "Domain is too long" };
  }
  
  if (!SHOP_DOMAIN_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: "Invalid format. Example: your-store.myshopify.com",
    };
  }
  
  return { valid: true };
}

// ── Component ──────────────────────────────────────────────────────────

export function LoginPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // State
  const [loginState, setLoginState] = useState<LoginState>("loading");
  const [session, setSession] = useState<LoginSession | null>(null);
  const [shopDomain, setShopDomain] = useState("");
  const [domainError, setDomainError] = useState<string | undefined>();
  const [apiError, setApiError] = useState<LoginError | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const authSession = searchParams.get("auth_session");

  // Memoized domain validation
  const domainValidation = useMemo(() => {
    return validateShopDomain(shopDomain);
  }, [shopDomain]);

  // Fetch session on mount
  useEffect(() => {
    async function fetchSession() {
      if (!authSession) {
        setLoginState("error");
        setApiError({
          error: "missing_session",
          error_description: t.login_no_session || "No authentication session provided. Please start the login flow from your application.",
          error_code: "SESSION_NOT_FOUND",
        });
        return;
      }

      try {
        setLoginState("loading");
        
        const response = await fetch(`/api/login/session?auth_session=${encodeURIComponent(authSession)}`);
        const data = await response.json();

        if (!response.ok) {
          setLoginState("error");
          setApiError(data as LoginError);
          
          if (data.error_code === "SESSION_EXPIRED") {
            setLoginState("expired");
          }
          return;
        }

        setSession(data as LoginSession);
        setLoginState("ready");
      } catch (error) {
        setLoginState("error");
        setApiError({
          error: "network_error",
          error_description: t.login_network_error || "Unable to connect to the server. Please check your connection and try again.",
          error_code: "INTERNAL_ERROR",
        });
      }
    }

    fetchSession();
  }, [authSession, t]);

  // Handle domain input change with debounced validation
  const handleDomainChange = useCallback((value: string) => {
    setShopDomain(value);
    setDomainError(undefined);
    setApiError(null);
  }, []);

  // Validate domain on blur
  const handleDomainBlur = useCallback(() => {
    if (shopDomain.trim()) {
      const validation = validateShopDomain(shopDomain);
      if (!validation.valid && validation.error) {
        setDomainError(validation.error);
      }
    }
  }, [shopDomain]);

  // Server-side domain validation
  const validateDomainOnServer = useCallback(async (): Promise<boolean> => {
    if (!domainValidation.valid) {
      setDomainError(domainValidation.error);
      return false;
    }

    setIsValidating(true);
    try {
      const response = await fetch("/api/login/validate-domain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shop: shopDomain.trim().toLowerCase() }),
      });

      const data = await response.json();

      if (response.status === 429) {
        setApiError({
          error: "rate_limit_exceeded",
          error_description: t.login_rate_limit || "Too many attempts. Please wait a moment and try again.",
          error_code: "RATE_LIMIT_EXCEEDED",
        });
        return false;
      }

      if (!data.valid) {
        setDomainError(data.error || t.login_invalid_domain || "Invalid shop domain");
        return false;
      }

      return true;
    } catch (error) {
      setApiError({
        error: "validation_error",
        error_description: t.login_validation_error || "Failed to validate domain",
        error_code: "INTERNAL_ERROR",
      });
      return false;
    } finally {
      setIsValidating(false);
    }
  }, [shopDomain, domainValidation, t]);

  // Handle form submission
  const handleSubmit = useCallback(async () => {
    if (!authSession || !session) return;

    // Validate domain
    const isValid = await validateDomainOnServer();
    if (!isValid) return;

    setLoginState("submitting");
    setApiError(null);

    try {
      const response = await fetch("/api/login/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shop: shopDomain.trim().toLowerCase(),
          auth_session: authSession,
        }),
      });

      const data = await response.json();

      if (response.status === 429) {
        setLoginState("ready");
        setApiError({
          error: "rate_limit_exceeded",
          error_description: t.login_rate_limit || "Too many login attempts. Please wait and try again.",
          error_code: "RATE_LIMIT_EXCEEDED",
        });
        return;
      }

      if (response.status === 410) {
        setLoginState("expired");
        setApiError({
          error: "session_expired",
          error_description: t.login_session_expired || "Your session has expired. Please start over.",
          error_code: "SESSION_EXPIRED",
        });
        return;
      }

      if (!response.ok) {
        setLoginState("ready");
        setApiError(data as LoginError);
        return;
      }

      // Redirect to Shopify OAuth
      if (data.authorization_url) {
        window.location.href = data.authorization_url;
      }
    } catch (error) {
      setLoginState("ready");
      setApiError({
        error: "network_error",
        error_description: t.login_network_error || "Network error. Please try again.",
        error_code: "INTERNAL_ERROR",
      });
    }
  }, [authSession, session, shopDomain, validateDomainOnServer, t]);

  // Handle form submit (Enter key)
  const handleFormSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      if (domainValidation.valid && loginState === "ready") {
        handleSubmit();
      }
    },
    [domainValidation.valid, loginState, handleSubmit]
  );

  // Render error banner based on error code
  const renderErrorBanner = () => {
    if (!apiError) return null;

    let tone: "critical" | "warning" = "critical";
    let icon = AlertCircleIcon;

    if (apiError.error_code === "RATE_LIMIT_EXCEEDED") {
      tone = "warning";
    }

    return (
      <Banner tone={tone} icon={icon}>
        <Text as="p" variant="bodyMd">
          {apiError.error_description}
        </Text>
      </Banner>
    );
  };

  // Loading state
  if (loginState === "loading") {
    return (
      <Page narrowWidth>
        <Card>
          <BlockStack gap="400">
            <Box paddingBlockStart="400" paddingBlockEnd="400">
              <BlockStack gap="400" align="center">
                <Spinner size="large" />
                <Text as="p" variant="bodyMd" tone="subdued">
                  {t.loading || "Loading..."}
                </Text>
              </BlockStack>
            </Box>
            <SkeletonBodyText lines={3} />
          </BlockStack>
        </Card>
      </Page>
    );
  }

  // Expired session state
  if (loginState === "expired") {
    return (
      <Page narrowWidth>
        <Card>
          <BlockStack gap="400">
            <Box paddingBlockStart="200">
              <InlineStack align="center">
                <Icon source={AlertCircleIcon} tone="critical" />
              </InlineStack>
            </Box>
            <BlockStack gap="200" align="center">
              <Text as="h1" variant="headingLg" alignment="center">
                {t.login_session_expired_title || "Session Expired"}
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued" alignment="center">
                {t.login_session_expired_message || "Your authentication session has expired. Please return to your application and start the login process again."}
              </Text>
            </BlockStack>
            <Box paddingBlockStart="200">
              <InlineStack align="center">
                <Button onClick={() => navigate("/")} variant="primary">
                  {t.login_go_home || "Go to Home"}
                </Button>
              </InlineStack>
            </Box>
          </BlockStack>
        </Card>
      </Page>
    );
  }

  // Error state (no session)
  if (loginState === "error" && !session) {
    return (
      <Page narrowWidth>
        <Card>
          <BlockStack gap="400">
            <Banner tone="critical">
              <Text as="p" variant="bodyMd">
                {apiError?.error_description || t.login_generic_error || "An error occurred"}
              </Text>
            </Banner>
            <Box paddingBlockStart="200">
              <InlineStack align="center">
                <Button onClick={() => navigate("/")} variant="primary">
                  {t.login_go_home || "Go to Home"}
                </Button>
              </InlineStack>
            </Box>
          </BlockStack>
        </Card>
      </Page>
    );
  }

  // Main login form
  return (
    <Page narrowWidth>
      <BlockStack gap="400">
        <Card>
          <BlockStack gap="500">
            {/* Header */}
            <BlockStack gap="200">
              <Box paddingBlockStart="200">
                <InlineStack align="center">
                  <div style={{ 
                    background: "var(--p-color-bg-fill-success)", 
                    borderRadius: "50%", 
                    padding: "12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}>
                    <Icon source={StoreIcon} tone="success" />
                  </div>
                </InlineStack>
              </Box>
              <Text as="h1" variant="headingLg" alignment="center">
                {t.login_title || "Connect Your Store"}
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued" alignment="center">
                {t.login_subtitle || "Enter your Shopify store domain to continue"}
              </Text>
            </BlockStack>

            <Divider />

            {/* Error Banner */}
            {renderErrorBanner()}

            {/* Form */}
            <form onSubmit={handleFormSubmit}>
            <BlockStack gap="400">
              <TextField
                label={t.login_shop_domain || "Shop Domain"}
                placeholder="your-store.myshopify.com"
                value={shopDomain}
                onChange={handleDomainChange}
                onBlur={handleDomainBlur}
                error={domainError}
                autoComplete="url"
                helpText={t.login_domain_help || "Enter your myshopify.com domain"}
                disabled={loginState === "submitting"}
                prefix={<Icon source={StoreIcon} tone="base" />}
                autoFocus
              />

              <Button
                variant="primary"
                size="large"
                fullWidth
                submit
                loading={loginState === "submitting" || isValidating}
                disabled={!domainValidation.valid || loginState === "submitting"}
              >
                {loginState === "submitting" 
                  ? (t.login_connecting || "Connecting...") 
                  : (t.login_continue || "Continue with Shopify")}
              </Button>
            </BlockStack>
            </form>

            <Divider />

            {/* Security Notice */}
            <Box paddingBlockEnd="200">
              <InlineStack gap="200" align="center" blockAlign="center">
                <Icon source={LockIcon} tone="subdued" />
                <Text as="p" variant="bodySm" tone="subdued">
                  {t.login_security_notice || "Secure authentication powered by Shopify OAuth 2.0"}
                </Text>
              </InlineStack>
            </Box>
          </BlockStack>
        </Card>

        {/* Session Info (for debugging, can be removed in production) */}
        {session && process.env.NODE_ENV === "development" && (
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">
                Session Info (Dev Only)
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Scope: {session.scope}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Expires: {new Date(session.expires_at).toLocaleString()}
              </Text>
            </BlockStack>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
