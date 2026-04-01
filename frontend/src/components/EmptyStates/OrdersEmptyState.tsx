import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface OrdersEmptyStateProps {
  onEnableMCP?: () => void;
}

export function OrdersEmptyState({ onEnableMCP }: OrdersEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_orders_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onEnableMCP
            ? {
                content: t.empty_orders_cta,
                onAction: onEnableMCP,
              }
            : undefined
        }
      >
        <p>{t.empty_orders_description}</p>
      </EmptyState>
    </Card>
  );
}
