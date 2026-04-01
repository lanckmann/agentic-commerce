import { Page, Card, Text, BlockStack, Button } from "@shopify/polaris";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../i18n";

export function NotFoundPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  return (
    <Page title="404">
      <Card>
        <BlockStack gap="400" inlineAlign="center">
          <Text as="h1" variant="heading2xl">404</Text>
          <Text as="p" variant="bodyLg">{t.page_not_found}</Text>
          <Text as="p" variant="bodySm" tone="subdued">{t.page_not_found_desc}</Text>
          <Button variant="primary" onClick={() => navigate("/")} accessibilityLabel={t.back_to_dashboard}>
            {t.back_to_dashboard}
          </Button>
        </BlockStack>
      </Card>
    </Page>
  );
}
