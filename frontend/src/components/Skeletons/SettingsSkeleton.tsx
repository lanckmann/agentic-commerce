import {
  Card,
  BlockStack,
  SkeletonBodyText,
  SkeletonDisplayText,
  Box,
} from "@shopify/polaris";

export function SettingsSkeleton() {
  return (
    <BlockStack gap="400">
      <Card>
        <BlockStack gap="300">
          <SkeletonDisplayText size="small" />
          <SkeletonBodyText lines={2} />
          <Box paddingBlockStart="200">
            <BlockStack gap="300">
              {Array.from({ length: 4 }).map((_, index) => (
                <Box
                  key={index}
                  padding="300"
                  background="bg-surface-secondary"
                  borderRadius="200"
                >
                  <BlockStack gap="200">
                    <SkeletonDisplayText size="small" />
                    <SkeletonBodyText lines={1} />
                  </BlockStack>
                </Box>
              ))}
            </BlockStack>
          </Box>
        </BlockStack>
      </Card>

      <Card>
        <BlockStack gap="300">
          <SkeletonDisplayText size="small" />
          <SkeletonBodyText lines={3} />
        </BlockStack>
      </Card>
    </BlockStack>
  );
}
