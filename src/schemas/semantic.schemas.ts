import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

const MissingDataLiteral = z.literal("MISSING_DATA");

const StringOrMissing = z.union([z.string(), MissingDataLiteral]);
const NumberOrMissing = z.union([z.number(), MissingDataLiteral]);
const BooleanOrMissing = z.union([z.boolean(), MissingDataLiteral]);
const StringArrayOrMissing = z.union([z.array(z.string()), MissingDataLiteral]);

export const AgenticDescriptionSchema = z.object({
  facts: z.string().describe("First 60 words with raw facts only: product type, specs, dimensions, materials"),
  feel: z.string().describe("Use-case scenarios and sensory descriptions anchored to stated attributes"),
  proof: z.string().describe("Certifications, warranties, test results mentioned in source"),
  fullDescription: z.string().describe("Complete restructured description combining all sections"),
});

export const DimensionsSchema = z.object({
  length: StringOrMissing.describe("Length with unit or MISSING_DATA"),
  width: StringOrMissing.describe("Width with unit or MISSING_DATA"),
  height: StringOrMissing.describe("Height with unit or MISSING_DATA"),
  unit: StringOrMissing.describe("Unit of measurement (cm/in/mm) or MISSING_DATA"),
});

export const WeightSchema = z.union([
  z.object({
    value: z.number().describe("Numeric weight value"),
    unit: z.string().describe("Weight unit (kg/lb/g)"),
  }),
  MissingDataLiteral,
]);

export const ProductFactsSchema = z.object({
  productType: StringOrMissing.describe("Type of product or MISSING_DATA"),
  dimensions: DimensionsSchema,
  weight: WeightSchema.describe("Weight object or MISSING_DATA"),
  materials: StringArrayOrMissing.describe("Array of materials or MISSING_DATA"),
  quantitativeSpecs: z.record(z.union([z.string(), z.number()])).describe("Key-value pairs of quantitative specifications"),
});

export const EstimatedDeliverySchema = z.union([
  z.object({
    min: z.number().describe("Minimum delivery days"),
    max: z.number().describe("Maximum delivery days"),
  }),
  MissingDataLiteral,
]);

export const ShippingPolicySchema = z.object({
  freeShippingThreshold: NumberOrMissing.describe("Minimum order amount for free shipping or MISSING_DATA"),
  estimatedDeliveryDays: EstimatedDeliverySchema.describe("Delivery time range or MISSING_DATA"),
  shippingCost: NumberOrMissing.describe("Shipping cost or MISSING_DATA"),
  internationalAvailable: BooleanOrMissing.describe("Whether international shipping is available or MISSING_DATA"),
  carriers: StringArrayOrMissing.describe("List of shipping carriers or MISSING_DATA"),
  restrictions: StringArrayOrMissing.describe("Shipping restrictions or MISSING_DATA"),
});

export const ReturnPolicySchema = z.object({
  returnWindowDays: NumberOrMissing.describe("Number of days for returns or MISSING_DATA"),
  refundType: z.union([
    z.literal("full"),
    z.literal("store_credit"),
    z.literal("exchange_only"),
    MissingDataLiteral,
  ]).describe("Type of refund offered or MISSING_DATA"),
  conditionsRequired: StringArrayOrMissing.describe("Conditions required for return or MISSING_DATA"),
  returnShippingPaidBy: z.union([
    z.literal("customer"),
    z.literal("seller"),
    MissingDataLiteral,
  ]).describe("Who pays return shipping or MISSING_DATA"),
  restockingFeePercent: NumberOrMissing.describe("Restocking fee percentage or MISSING_DATA"),
  nonReturnableItems: StringArrayOrMissing.describe("Items that cannot be returned or MISSING_DATA"),
  applicableCountryIso: StringOrMissing.describe("ISO 3166-1 alpha-2 country code where policy applies (e.g., US, FR, GB) or MISSING_DATA"),
});

export const SemanticToolInputSchema = z.object({
  agenticDescription: AgenticDescriptionSchema,
  productFacts: ProductFactsSchema,
  shippingPolicy: ShippingPolicySchema,
  returnPolicy: ReturnPolicySchema,
  warnings: z.array(z.string()).describe("Array of data quality issues or missing critical info"),
});

export type SemanticToolInput = z.infer<typeof SemanticToolInputSchema>;

export function getToolJsonSchema(): Record<string, unknown> {
  return zodToJsonSchema(SemanticToolInputSchema, {
    name: "SemanticToolInput",
    $refStrategy: "none",
  });
}
