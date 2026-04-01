import {
  Card,
  BlockStack,
  SkeletonBodyText,
  SkeletonDisplayText,
  SkeletonThumbnail,
  InlineStack,
  Box,
} from "@shopify/polaris";

interface ProductsListSkeletonProps {
  count?: number;
}

export function ProductsListSkeleton({ count = 5 }: ProductsListSkeletonProps) {
  return (
    <Card>
      <BlockStack gap="400">
        <SkeletonDisplayText size="small" />
        <BlockStack gap="300">
          {Array.from({ length: count }).map((_, index) => (
            <Box key={index} paddingBlockEnd="300" borderBlockEndWidth="025" borderColor="border">
              <InlineStack gap="400" blockAlign="center">
                <SkeletonThumbnail size="small" />
                <BlockStack gap="200">
                  <SkeletonDisplayText size="small" />
                  <SkeletonBodyText lines={1} />
                </BlockStack>
              </InlineStack>
            </Box>
          ))}
        </BlockStack>
      </BlockStack>
    </Card>
  );
}
