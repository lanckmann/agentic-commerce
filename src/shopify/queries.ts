/**
 * Shopify GraphQL Queries Module
 * Single Responsibility: GraphQL query definitions for Shopify API
 */

export const PRODUCTS_QUERY = `
  query GetProducts($first: Int!, $after: String, $metafieldIdentifiers: [HasMetafieldsIdentifier!]!) {
    products(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          description
          descriptionHtml
          handle
          productType
          vendor
          tags
          metafields(identifiers: $metafieldIdentifiers) {
            id
            namespace
            key
            value
            type
          }
          variants(first: 250) {
            pageInfo {
              hasNextPage
              endCursor
            }
            edges {
              node {
                id
                title
                price
                sku
                barcode
                inventoryQuantity
                metafields(identifiers: $metafieldIdentifiers) {
                  id
                  namespace
                  key
                  value
                  type
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const PRODUCT_VARIANTS_QUERY = `
  query GetProductVariants($productId: ID!, $first: Int!, $after: String, $metafieldIdentifiers: [HasMetafieldsIdentifier!]!) {
    product(id: $productId) {
      variants(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            price
            sku
            barcode
            inventoryQuantity
            metafields(identifiers: $metafieldIdentifiers) {
              id
              namespace
              key
              value
              type
            }
          }
        }
      }
    }
  }
`;

export const SINGLE_PRODUCT_QUERY = `
  query GetProduct($id: ID!, $metafieldIdentifiers: [HasMetafieldsIdentifier!]!) {
    product(id: $id) {
      id
      title
      description
      descriptionHtml
      handle
      productType
      vendor
      tags
      metafields(identifiers: $metafieldIdentifiers) {
        id
        namespace
        key
        value
        type
      }
      variants(first: 250) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            price
            sku
            inventoryQuantity
            metafields(identifiers: $metafieldIdentifiers) {
              id
              namespace
              key
              value
              type
            }
          }
        }
      }
    }
  }
`;

export const CUSTOMER_QUERY = `
  query GetCustomer($id: ID!) {
    customer(id: $id) {
      id
      email
      firstName
      lastName
    }
  }
`;

export const RECENT_ORDERS_QUERY = `
  query GetRecentOrders($first: Int!) {
    orders(first: $first, sortKey: CREATED_AT, reverse: true) {
      nodes {
        id
        name
        createdAt
        displayFinancialStatus
        totalPriceSet {
          shopMoney {
            amount
            currencyCode
          }
        }
        customAttributes {
          key
          value
        }
      }
    }
  }
`;

export const ACTIVE_SUBSCRIPTION_QUERY = `
  query GetActiveSubscription {
    currentAppInstallation {
      activeSubscriptions {
        id
        name
        status
        lineItems {
          plan {
            pricingDetails {
              ... on AppRecurringPricing {
                price {
                  amount
                  currencyCode
                }
              }
            }
          }
        }
      }
    }
  }
`;

export function getMetafieldIdentifiers(): Array<{ namespace: string; key: string }> {
  return [
    { namespace: "custom", key: "dimensions" },
    { namespace: "custom", key: "materials" },
    { namespace: "custom", key: "dimensions_length" },
    { namespace: "custom", key: "dimensions_width" },
    { namespace: "custom", key: "dimensions_height" },
    { namespace: "custom", key: "dimensions_weight" },
    { namespace: "custom", key: "material_type" },
    { namespace: "custom", key: "material_composition" },
    { namespace: "product", key: "dimensions" },
    { namespace: "product", key: "materials" },
    { namespace: "shopify", key: "dimensions" },
    { namespace: "shopify", key: "materials" },
  ];
}
