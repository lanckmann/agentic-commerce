import React, { Component, ReactNode } from "react";
import { Card, Banner, Button, Text, BlockStack, InlineStack, Link, Box } from "@shopify/polaris";
import { AlertCircleIcon } from "@shopify/polaris-icons";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const SUPPORT_EMAIL = import.meta.env.VITE_HELP_SUPPORT_EMAIL || "support@agenticcommerce.com";
const SUPPORT_URL = import.meta.env.VITE_HELP_DOCS_URL || "https://docs.agenticcommerce.com";

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  handleRetry = () => {
    this.setState({
      hasError: false,
      error: null,
    });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div style={{ padding: "24px", maxWidth: "600px", margin: "0 auto" }}>
          <Card>
            <BlockStack gap="400">
              <Banner tone="critical" icon={AlertCircleIcon}>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingLg" fontWeight="bold">
                    Something Went Wrong
                  </Text>
                  <Text as="p" variant="bodyMd">
                    An unexpected error occurred. Please try again or contact support if the problem persists.
                  </Text>
                  {import.meta.env.DEV && this.state.error && (
                    <Box background="bg-surface-critical" padding="200" borderRadius="200">
                      <Text as="p" variant="bodySm">
                        <code style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                          {this.state.error.toString()}
                        </code>
                      </Text>
                    </Box>
                  )}
                </BlockStack>
              </Banner>
              
              <InlineStack gap="300" align="start">
                <Button onClick={this.handleRetry} variant="primary">
                  Retry
                </Button>
                <Button url={`mailto:${SUPPORT_EMAIL}?subject=Error Report&body=Error: ${encodeURIComponent(this.state.error?.toString() || 'Unknown error')}`}>
                  Contact Support
                </Button>
              </InlineStack>

              <Box paddingBlockStart="200">
                <Text as="p" variant="bodySm" tone="subdued">
                  Need help? Visit our{" "}
                  <Link url={SUPPORT_URL} external>
                    Help Center
                  </Link>{" "}
                  or email us at{" "}
                  <Link url={`mailto:${SUPPORT_EMAIL}`}>
                    {SUPPORT_EMAIL}
                  </Link>
                </Text>
              </Box>
            </BlockStack>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
