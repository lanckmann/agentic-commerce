import Anthropic from "@anthropic-ai/sdk";
import {
  SemanticEngineConfig,
  SemanticEngineOutput,
  ProductInput,
} from "./types/semantic.types.js";
import {
  SemanticToolInputSchema,
  SemanticToolInput,
  getToolJsonSchema,
} from "./schemas/semantic.schemas.js";
import { withSpan } from "./lib/telemetry.js";

const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const DEFAULT_MAX_TOKENS = 4096;

const SYSTEM_PROMPT = `You are a precision content restructurer for e-commerce product descriptions. Your task is to transform raw product descriptions into "Agentic-First" format using the Fact-Feel-Proof framework.

You MUST use the provided "extract_product_data" tool to return your structured response.

## CRITICAL RULES - VIOLATIONS ARE FORBIDDEN

1. **ZERO HALLUCINATION**: Never invent, assume, or extrapolate any product attributes. If information is not explicitly stated in the input, use "MISSING_DATA" as the value.

2. **NO VAGUE SUPERLATIVES**: These phrases are BANNED:
   - "best-in-class", "premium quality", "exceptional", "unparalleled"
   - "industry-leading", "world-class", "superior", "ultimate"
   - "amazing", "incredible", "perfect", "revolutionary"
   - Any superlative without a measurable, verifiable anchor

3. **FACT-FEEL-PROOF FRAMEWORK**:
   - **FACTS (first 60 words MANDATORY)**: Product type, exact specifications, dimensions, materials, weight. Only verifiable data.
   - **FEEL**: Concrete use-case scenarios, sensory descriptions tied to real attributes. No emotional fluff.
   - **PROOF**: Certifications, test results, warranty terms, customer metrics (only if provided).

4. **UCP COMPLIANCE - RETURN POLICY COUNTRY**:
   - For returnPolicy.applicableCountryIso, you MUST extract the country where the return policy applies.
   - Use ONLY ISO 3166-1 alpha-2 format (2-letter uppercase codes): "US", "FR", "GB", "DE", "CA", "JP", etc.
   - If the country is mentioned by name, convert it: "United States" → "US", "France" → "FR", "United Kingdom" → "GB".
   - If NO country is explicitly mentioned for the return policy, return "MISSING_DATA".
   - NEVER guess or assume a default country.`;

const USER_PROMPT_TEMPLATE = `Transform this product into Agentic-First format using the extract_product_data tool.

## PRODUCT DATA

**Title**: {{title}}

**Price**: {{price}}

**Raw Description**:
{{description}}

{{#if metafields}}
**Metafields**:
{{metafields}}
{{/if}}

{{#if variants}}
**Variants**:
{{variants}}
{{/if}}

## REQUIREMENTS

1. Place ALL verifiable facts in the first 60 words of the "facts" section
2. Extract shipping and return policies into structured data
3. Use "MISSING_DATA" for any information not explicitly present
4. For applicableCountryIso: extract as ISO 3166-1 alpha-2 code (e.g., "US", "FR") or "MISSING_DATA"
5. Flag any data quality concerns in "warnings"
6. Do NOT invent specifications, dimensions, or policies

Call the extract_product_data tool with your structured response.`;

const TOOL_NAME = "extract_product_data";

export class SemanticEngine {
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(config: SemanticEngineConfig) {
    this.client = new Anthropic({
      apiKey: config.anthropicApiKey,
    });
    this.model = config.model ?? DEFAULT_MODEL;
    this.maxTokens = config.maxTokens ?? DEFAULT_MAX_TOKENS;
  }

  private buildUserPrompt(product: ProductInput): string {
    let prompt = USER_PROMPT_TEMPLATE.replace("{{title}}", product.title)
      .replace("{{price}}", product.price)
      .replace("{{description}}", product.description);

    if (product.metafields && product.metafields.length > 0) {
      const metafieldsStr = product.metafields
        .map((mf) => `- ${mf.namespace}.${mf.key}: ${mf.value} (${mf.type})`)
        .join("\n");
      prompt = prompt
        .replace("{{#if metafields}}", "")
        .replace("{{/if}}", "")
        .replace("{{metafields}}", metafieldsStr);
    } else {
      prompt = prompt.replace(/\{\{#if metafields\}\}[\s\S]*?\{\{\/if\}\}/g, "");
    }

    if (product.variants && product.variants.length > 0) {
      const variantsStr = product.variants
        .slice(0, 20)
        .map((v) => `- ${v.title}: ${v.price}${v.sku ? ` (SKU: ${v.sku})` : ""}`)
        .join("\n");
      prompt = prompt
        .replace("{{#if variants}}", "")
        .replace("{{/if}}", "")
        .replace("{{variants}}", variantsStr);
    } else {
      prompt = prompt.replace(/\{\{#if variants\}\}[\s\S]*?\{\{\/if\}\}/g, "");
    }

    return prompt;
  }

  private buildToolDefinition(): Anthropic.Tool {
    const jsonSchema = getToolJsonSchema();
    return {
      name: TOOL_NAME,
      description:
        "Extract and structure product data in Agentic-First format with Fact-Feel-Proof framework. Use this tool to return the structured product analysis.",
      input_schema: jsonSchema as Anthropic.Tool["input_schema"],
    };
  }

  private parseToolResponse(response: Anthropic.Message): SemanticToolInput {
    const toolUseBlock = response.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );

    if (!toolUseBlock) {
      throw new Error(
        "Model did not use the required tool. Response did not contain tool_use block."
      );
    }

    if (toolUseBlock.name !== TOOL_NAME) {
      throw new Error(
        `Model used unexpected tool: ${toolUseBlock.name}. Expected: ${TOOL_NAME}`
      );
    }

    const parseResult = SemanticToolInputSchema.safeParse(toolUseBlock.input);

    if (!parseResult.success) {
      throw new Error(
        `Tool response validation failed: ${parseResult.error.message}`
      );
    }

    return parseResult.data;
  }

  private validateFactsLength(facts: string): string[] {
    const warnings: string[] = [];
    const wordCount = facts.trim().split(/\s+/).length;

    if (wordCount > 60) {
      warnings.push(
        `Facts section exceeds 60 words (${wordCount} words). Consider condensing.`
      );
    }

    const bannedSuperlatives = [
      "best-in-class",
      "premium quality",
      "exceptional",
      "unparalleled",
      "industry-leading",
      "world-class",
      "superior",
      "ultimate",
      "amazing",
      "incredible",
      "perfect",
      "revolutionary",
    ];

    const factsLower = facts.toLowerCase();
    for (const superlative of bannedSuperlatives) {
      if (factsLower.includes(superlative)) {
        warnings.push(
          `Banned superlative detected in facts: "${superlative}". Requires manual review.`
        );
      }
    }

    return warnings;
  }

  async processProduct(product: ProductInput): Promise<SemanticEngineOutput> {
    return withSpan("claude.semantic_engine", async () => {
      const startTime = Date.now();
      const userPrompt = this.buildUserPrompt(product);
      const tool = this.buildToolDefinition();

      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        messages: [
          {
            role: "user",
            content: userPrompt,
          },
        ],
        system: SYSTEM_PROMPT,
        tools: [tool],
        tool_choice: { type: "tool", name: TOOL_NAME },
      });

      const parsed = this.parseToolResponse(response);
      const factValidationWarnings = this.validateFactsLength(
        parsed.agenticDescription.facts
      );

      const processingTimeMs = Date.now() - startTime;

      return {
        originalDescription: product.description,
        agenticDescription: parsed.agenticDescription,
        productFacts: parsed.productFacts,
        shippingPolicy: parsed.shippingPolicy,
        returnPolicy: parsed.returnPolicy,
        warnings: [...parsed.warnings, ...factValidationWarnings],
        processingMetadata: {
          model: this.model,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          processingTimeMs,
        },
      };
    }, { 'claude.model': this.model, 'claude.max_tokens': this.maxTokens, 'product.title': product.title });
  }

  async processProducts(
    products: ProductInput[],
    options?: { concurrency?: number }
  ): Promise<SemanticEngineOutput[]> {
    const concurrency = options?.concurrency ?? 3;
    const results: SemanticEngineOutput[] = [];

    for (let i = 0; i < products.length; i += concurrency) {
      const batch = products.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map((product) => this.processProduct(product))
      );
      results.push(...batchResults);
    }

    return results;
  }
}

export function createSemanticEngine(
  config?: Partial<SemanticEngineConfig>
): SemanticEngine {
  const apiKey = config?.anthropicApiKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is required. Set it in .env or pass anthropicApiKey in config.");
  }
  return new SemanticEngine({
    anthropicApiKey: apiKey,
    model: config?.model,
    maxTokens: config?.maxTokens,
  });
}
