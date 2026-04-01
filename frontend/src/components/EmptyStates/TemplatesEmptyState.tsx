import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface TemplatesEmptyStateProps {
  onAction?: () => void;
}

export function TemplatesEmptyState({ onAction }: TemplatesEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_templates_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_templates_cta,
                onAction,
              }
            : undefined
        }
      >
        <p>{t.empty_templates_description}</p>
      </EmptyState>
    </Card>
  );
}
