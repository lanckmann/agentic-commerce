/**
 * MetricTooltip — wraps a metric label with a Polaris Tooltip
 * that explains what the metric measures and how to improve it.
 * Tooltip content is driven by i18n keys.
 */

import { Tooltip } from "@shopify/polaris";
import type { ReactNode } from "react";

interface MetricTooltipProps {
  /** i18n tooltip content string */
  content: string;
  /** The metric label element to wrap */
  children: ReactNode;
}

export function MetricTooltip({ content, children }: MetricTooltipProps) {
  return (
    <Tooltip content={content}>
      <span style={{ cursor: "help" }}>{children}</span>
    </Tooltip>
  );
}
