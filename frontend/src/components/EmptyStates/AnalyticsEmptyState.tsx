import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface AnalyticsEmptyStateProps {
  onAction?: () => void;
}

export function AnalyticsEmptyState({ onAction }: AnalyticsEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_analytics_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_analytics_cta,
                onAction,
              }
            : {
                content: t.empty_analytics_secondary_cta,
                url: "https://docs.agenticcommerce.com/attribution",
                external: true,
              }
        }
      >
        <p>{t.empty_analytics_description}</p>
      </EmptyState>
    </Card>
  );
}
