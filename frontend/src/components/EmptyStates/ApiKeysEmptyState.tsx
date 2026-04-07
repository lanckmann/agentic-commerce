import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface ApiKeysEmptyStateProps {
  onAction?: () => void;
}

export function ApiKeysEmptyState({ onAction }: ApiKeysEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_api_keys_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_api_keys_cta,
                onAction,
              }
            : undefined
        }
        secondaryAction={{
          content: t.empty_api_keys_secondary_cta,
          url: "https://docs.agenticcommerce.com/api",
          external: true,
        }}
      >
        <p>{t.empty_api_keys_description}</p>
      </EmptyState>
    </Card>
  );
}
