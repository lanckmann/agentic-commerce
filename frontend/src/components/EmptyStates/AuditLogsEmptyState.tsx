import { EmptyState, Card } from "@shopify/polaris";
import { useI18n } from "../../i18n";

interface AuditLogsEmptyStateProps {
  onAction?: () => void;
}

export function AuditLogsEmptyState({ onAction }: AuditLogsEmptyStateProps) {
  const { t } = useI18n();

  return (
    <Card>
      <EmptyState
        heading={t.empty_audit_logs_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={
          onAction
            ? {
                content: t.empty_audit_logs_cta,
                onAction,
              }
            : undefined
        }
      >
        <p>{t.empty_audit_logs_description}</p>
      </EmptyState>
    </Card>
  );
}
