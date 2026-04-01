/**
 * OpenTelemetry type declarations for dynamic imports
 */

declare module '@opentelemetry/resources' {
  export interface ResourceAttributes {
    [key: string]: string | number | boolean | string[];
  }

  export class Resource {
    constructor(attributes: ResourceAttributes);
    static default(): Resource;
    attributes: ResourceAttributes;
    merge(other: Resource): Resource;
    getRawAttributes(): ResourceAttributes;
  }

  export function detectResources(config?: unknown): Resource;
  export function defaultServiceName(): string;
}

declare module '@opentelemetry/semantic-conventions' {
  export const SemanticResourceAttributes: {
    SERVICE_NAME: string;
    SERVICE_VERSION: string;
    DEPLOYMENT_ENVIRONMENT: string;
    [key: string]: string;
  };

  export const SEMRESATTRS_SERVICE_NAME: string;
  export const SEMRESATTRS_SERVICE_VERSION: string;
  export const SEMRESATTRS_DEPLOYMENT_ENVIRONMENT: string;
}
