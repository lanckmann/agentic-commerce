import { EmptyState, Card, Text } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface HealthEmptyStateProps {
  onAction?: () => void;
}

export function HealthEmptyState({ onAction }: HealthEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_health_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_health_cta,
                onAction,
              }
            : undefined
        }
        footerContent={
          <Text as="span" variant="bodySm" tone="subdued">
            {t.empty_health_footer}
          </Text>
        }
      >
        <p>{t.empty_health_description}</p>
      </EmptyState>
    </Card>
  );
}
