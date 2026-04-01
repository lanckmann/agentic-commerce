import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface RateLimitEmptyStateProps {
  onAction?: () => void;
}

export function RateLimitEmptyState({ onAction }: RateLimitEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_rate_limit_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_rate_limit_cta,
                onAction,
              }
            : undefined
        }
      >
        <p>{t.empty_rate_limit_description}</p>
      </EmptyState>
    </Card>
  );
}
