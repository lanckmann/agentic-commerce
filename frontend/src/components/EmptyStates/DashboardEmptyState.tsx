import {
  EmptyState,
  Card,
  BlockStack,
  InlineStack,
  Text,
  Icon,
  Box,
} from "@shopify/polaris";
import {
  CheckCircleIcon,
  MinusCircleIcon,
  SettingsIcon,
  ProductIcon,
  ConnectIcon,
} from "@shopify/polaris-icons";
import { useI18n } from "../../i18n";

interface OnboardingStep {
  title: string;
  description: string;
  icon: typeof SettingsIcon;
  completed: boolean;
}

interface DashboardEmptyStateProps {
  onStartSetup: () => void;
  completedSteps?: number[];
}

export function DashboardEmptyState({
  onStartSetup,
  completedSteps = [],
}: DashboardEmptyStateProps) {
  const { t } = useI18n();

  const steps: OnboardingStep[] = [
    {
      title: t.empty_dashboard_step1_title,
      description: t.empty_dashboard_step1_desc,
      icon: SettingsIcon,
      completed: completedSteps.includes(1),
    },
    {
      title: t.empty_dashboard_step2_title,
      description: t.empty_dashboard_step2_desc,
      icon: ProductIcon,
      completed: completedSteps.includes(2),
    },
    {
      title: t.empty_dashboard_step3_title,
      description: t.empty_dashboard_step3_desc,
      icon: ConnectIcon,
      completed: completedSteps.includes(3),
    },
  ];

  return (
    <Card>
      <EmptyState
        heading={t.empty_dashboard_title}
        image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        action={{
          content: t.empty_dashboard_cta,
          onAction: onStartSetup,
        }}
      >
        <p>{t.empty_dashboard_description}</p>
      </EmptyState>

      <Box paddingBlockStart="400" paddingBlockEnd="400" paddingInline="400">
        <BlockStack gap="400">
          {steps.map((step, index) => (
            <Box
              key={index}
              padding="400"
              background={step.completed ? "bg-surface-success" : "bg-surface-secondary"}
              borderRadius="200"
            >
              <InlineStack gap="400" align="start" blockAlign="center">
                <Box>
                  <Icon
                    source={step.completed ? CheckCircleIcon : MinusCircleIcon}
                    tone={step.completed ? "success" : "subdued"}
                  />
                </Box>
                <BlockStack gap="100">
                  <InlineStack gap="200" blockAlign="center">
                    <Icon source={step.icon} tone="base" />
                    <Text
                      as="h3"
                      variant="headingSm"
                      tone={step.completed ? "success" : undefined}
                    >
                      {step.title}
                    </Text>
                  </InlineStack>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {step.description}
                  </Text>
                </BlockStack>
              </InlineStack>
            </Box>
          ))}
        </BlockStack>
      </Box>
    </Card>
  );
}
