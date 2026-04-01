import { useState, useCallback } from "react";
import {
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
  Badge,
  Box,
  Divider,
  Collapsible,
  List,
} from "@shopify/polaris";
import { ExternalIcon, ClipboardIcon, CheckIcon } from "@shopify/polaris-icons";
import { useI18n } from "../i18n";

interface EmbedGuideProps {
  integrationGuideUrl: string;
  isEmbedInstalled?: boolean;
  onToast?: (message: string) => void;
}

export function EmbedGuide({ integrationGuideUrl, isEmbedInstalled = false, onToast }: EmbedGuideProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(!isEmbedInstalled);
  const [copiedStep, setCopiedStep] = useState<number | null>(null);

  const copyToClipboard = useCallback(async (text: string, stepIndex: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStep(stepIndex);
      onToast?.(t.toast_code_copied);
      setTimeout(() => setCopiedStep(null), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement("textarea");
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedStep(stepIndex);
      onToast?.(t.toast_code_copied);
      setTimeout(() => setCopiedStep(null), 2000);
    }
  }, [onToast, t.toast_code_copied]);

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <InlineStack gap="200" blockAlign="center">
            <Text as="h2" variant="headingMd">{t.embed_guide_title}</Text>
            {isEmbedInstalled && (
              <Badge tone="success">{t.embed_installed}</Badge>
            )}
          </InlineStack>
          <Button
            variant="plain"
            onClick={() => setOpen((prev) => !prev)}
            ariaExpanded={open}
          >
            {open ? "▲" : "▼"}
          </Button>
        </InlineStack>

        <Collapsible open={open} id="embed-guide-collapsible">
          <BlockStack gap="400">
            <Divider />
            <List type="number">
              {/* Step 1 */}
              <List.Item>
                <BlockStack gap="100">
                  <Text as="p" variant="bodyMd" fontWeight="semibold">
                    {t.embed_step1_title}
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t.embed_step1_desc}
                  </Text>
                </BlockStack>
              </List.Item>

              {/* Step 2 */}
              <List.Item>
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd" fontWeight="semibold">
                    {t.embed_step2_title}
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t.embed_step2_desc}
                  </Text>
                  <Box
                    padding="300"
                    background="bg-surface-secondary"
                    borderRadius="200"
                    borderWidth="025"
                    borderColor="border"
                  >
                    <InlineStack align="space-between" blockAlign="center">
                      <code style={{ fontFamily: "monospace", fontSize: 13 }}>
                        {t.embed_code_snippet}
                      </code>
                      <Button
                        variant="plain"
                        icon={copiedStep === 2 ? CheckIcon : ClipboardIcon}
                        onClick={() => copyToClipboard(t.embed_code_snippet, 2)}
                        accessibilityLabel={t.copy}
                      />
                    </InlineStack>
                  </Box>
                </BlockStack>
              </List.Item>

              {/* Step 3 */}
              <List.Item>
                <BlockStack gap="100">
                  <Text as="p" variant="bodyMd" fontWeight="semibold">
                    {t.embed_step3_title}
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t.embed_step3_desc}
                  </Text>
                </BlockStack>
              </List.Item>
            </List>

            <Box paddingBlockStart="200">
              <Button variant="plain" icon={ExternalIcon} url={integrationGuideUrl} external>
                {t.embed_view_docs}
              </Button>
            </Box>
          </BlockStack>
        </Collapsible>
      </BlockStack>
    </Card>
  );
}
