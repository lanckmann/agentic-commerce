import {
  Card,
  Grid,
  BlockStack,
  SkeletonBodyText,
  SkeletonDisplayText,
  Box,
  Divider,
} from "@shopify/polaris";

export function AnalyticsSkeleton() {
  return (
    <Card>
      <BlockStack gap="400">
        <SkeletonDisplayText size="small" />
        <Divider />

        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="300" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="100">
                <SkeletonBodyText lines={1} />
                <SkeletonDisplayText size="medium" />
              </BlockStack>
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="300" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="100">
                <SkeletonBodyText lines={1} />
                <SkeletonDisplayText size="medium" />
              </BlockStack>
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="300" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="100">
                <SkeletonBodyText lines={1} />
                <SkeletonDisplayText size="medium" />
              </BlockStack>
            </Box>
          </Grid.Cell>
        </Grid>

        <Box padding="300" background="bg-surface-info" borderRadius="200">
          <SkeletonBodyText lines={1} />
        </Box>

        <BlockStack gap="200">
          <SkeletonDisplayText size="small" />
          <Box padding="200">
            <SkeletonBodyText lines={3} />
          </Box>
        </BlockStack>

        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <SkeletonBodyText lines={3} />
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <SkeletonBodyText lines={3} />
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <SkeletonBodyText lines={3} />
            </Box>
          </Grid.Cell>
        </Grid>
      </BlockStack>
    </Card>
  );
}
