import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface A2AInboxEmptyStateProps {
  onAction?: () => void;
}

export function A2AInboxEmptyState({ onAction }: A2AInboxEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_a2a_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_a2a_cta,
                onAction,
              }
            : undefined
        }
      >
        <p>{t.empty_a2a_description}</p>
      </EmptyState>
    </Card>
  );
}
