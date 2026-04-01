/**
 * Shared formatting utilities.
 * Single source of truth for currency formatting across the app.
 */

export function formatCurrency(
  amount: number,
  currency = "USD",
  locale = "fr-FR",
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatRelativeTime(date: Date, t: {
  last_updated_just_now: string;
  last_updated_minutes: string;
  last_updated_hours: string;
}): string {
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return t.last_updated_just_now;
  if (diffMin < 60) return t.last_updated_minutes.replace("{n}", diffMin.toString());
  const diffH = Math.floor(diffMin / 60);
  return t.last_updated_hours.replace("{n}", diffH.toString());
}
