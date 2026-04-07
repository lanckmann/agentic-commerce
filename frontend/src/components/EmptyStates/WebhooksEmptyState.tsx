import { EmptyState, Card, Text } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface WebhooksEmptyStateProps {
  onAction?: () => void;
}

export function WebhooksEmptyState({ onAction }: WebhooksEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_webhooks_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_webhooks_cta,
                onAction,
              }
            : undefined
        }
        footerContent={
          <Text as="span" variant="bodySm" tone="subdued">
            {t.empty_webhooks_footer}
          </Text>
        }
      >
        <p>{t.empty_webhooks_description}</p>
      </EmptyState>
    </Card>
  );
}
