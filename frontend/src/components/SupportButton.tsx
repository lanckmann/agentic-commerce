import { useState, useCallback } from "react";
import {
  Button,
  Text,
  BlockStack,
  TextField,
  Select,
  InlineStack,
} from "@shopify/polaris";
import { QuestionCircleIcon } from "@shopify/polaris-icons";
import { useI18n } from "../i18n";
import { useApiClient } from "../hooks/useApiClient";

interface SupportButtonProps {
  supportEmail?: string;
  helpCenterUrl?: string;
  onToast?: (message: string) => void;
}

const FAB_STYLE: React.CSSProperties = {
  position: "fixed",
  bottom: 24,
  right: 24,
  zIndex: 1000,
};

const PANEL_STYLE: React.CSSProperties = {
  position: "fixed",
  bottom: 80,
  right: 24,
  zIndex: 1001,
  width: 340,
  maxWidth: "calc(100vw - 48px)",
  background: "var(--p-color-bg-surface)",
  borderRadius: 12,
  boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
  border: "1px solid var(--p-color-border)",
  padding: 20,
};

export function SupportButton({ supportEmail, helpCenterUrl, onToast }: SupportButtonProps) {
  const { t } = useI18n();
  const api = useApiClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("question");
  const [sending, setSending] = useState(false);

  const categoryOptions = [
    { label: t.support_category_bug, value: "bug" },
    { label: t.support_category_question, value: "question" },
    { label: t.support_category_suggestion, value: "suggestion" },
  ];

  const handleSubmit = useCallback(async () => {
    if (!description.trim()) return;
    setSending(true);
    try {
      const response = await api.post("/api/support/ticket", {
        email: email || undefined,
        description,
        category,
      });
      if (response.ok) {
        onToast?.(t.support_sent);
        setDescription("");
        setOpen(false);
      }
    } catch {
      // Silently fail — user can try again
    } finally {
      setSending(false);
    }
  }, [api, email, description, category, onToast, t.support_sent]);

  return (
    <>
      {open && (
        <div style={PANEL_STYLE}>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h3" variant="headingSm">{t.support_title}</Text>
              <Button variant="plain" onClick={() => setOpen(false)}>✕</Button>
            </InlineStack>

            <TextField
              label={t.support_email}
              value={email}
              onChange={setEmail}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
            />

            <Select
              label={t.support_category}
              options={categoryOptions}
              value={category}
              onChange={setCategory}
            />

            <TextField
              label={t.support_description}
              value={description}
              onChange={setDescription}
              multiline={3}
              autoComplete="off"
            />

            <InlineStack gap="200">
              <Button variant="primary" onClick={handleSubmit} loading={sending} disabled={!description.trim()}>
                {t.support_send}
              </Button>
              {supportEmail && (
                <Button variant="plain" url={`mailto:${supportEmail}`}>
                  {t.support_email}
                </Button>
              )}
              {helpCenterUrl && (
                <Button variant="plain" url={helpCenterUrl} external>
                  {t.support_help_center}
                </Button>
              )}
            </InlineStack>
          </BlockStack>
        </div>
      )}

      <div style={FAB_STYLE}>
        <Button
          icon={QuestionCircleIcon}
          variant="primary"
          size="large"
          onClick={() => setOpen((prev) => !prev)}
          accessibilityLabel={t.support_title}
        />
      </div>
    </>
  );
}
