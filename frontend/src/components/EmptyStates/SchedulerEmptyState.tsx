import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface SchedulerEmptyStateProps {
  onAction?: () => void;
}

export function SchedulerEmptyState({ onAction }: SchedulerEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_scheduler_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_scheduler_cta,
                onAction,
              }
            : undefined
        }
      >
        <p>{t.empty_scheduler_description}</p>
      </EmptyState>
    </Card>
  );
}
