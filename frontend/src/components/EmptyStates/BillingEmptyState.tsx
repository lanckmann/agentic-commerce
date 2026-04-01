import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface BillingEmptyStateProps {
  onAction?: () => void;
}

export function BillingEmptyState({ onAction }: BillingEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_billing_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_billing_cta,
                onAction,
              }
            : undefined
        }
      >
        <p>{t.empty_billing_description}</p>
      </EmptyState>
    </Card>
  );
}
