import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface ProductsEmptyStateProps {
  onConnectStore?: () => void;
}

export function ProductsEmptyState({ onConnectStore }: ProductsEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_products_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onConnectStore
            ? {
                content: t.empty_products_cta,
                onAction: onConnectStore,
              }
            : undefined
        }
      >
        <p>{t.empty_products_description}</p>
      </EmptyState>
    </Card>
  );
}
