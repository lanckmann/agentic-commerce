import { describe, it, expect, vi, afterEach } from "vitest";
import { formatCurrency, formatRelativeTime } from "../utils/format";

describe("formatCurrency", () => {
  describe("fr-FR locale", () => {
    it("formats USD correctly", () => {
      const result = formatCurrency(1234.56, "USD", "fr-FR");
      // fr-FR uses non-breaking spaces and comma for decimals
      expect(result).toContain("1");
      expect(result).toContain("234");
      expect(result).toContain("56");
      expect(result).toContain("$");
    });

    it("formats EUR correctly", () => {
      const result = formatCurrency(99.99, "EUR", "fr-FR");
      expect(result).toContain("99");
      expect(result).toContain("€");
    });

    it("formats zero amount", () => {
      const result = formatCurrency(0, "USD", "fr-FR");
      expect(result).toContain("0");
      expect(result).toContain("$");
    });

    it("formats large amounts with grouping", () => {
      const result = formatCurrency(1000000, "EUR", "fr-FR");
      expect(result).toContain("1");
      expect(result).toContain("000");
      expect(result).toContain("€");
    });

    it("formats negative amounts", () => {
      const result = formatCurrency(-50.25, "USD", "fr-FR");
      expect(result).toContain("50");
      expect(result).toContain("25");
      expect(result).toContain("$");
    });
  });

  describe("en-US locale", () => {
    it("formats USD correctly", () => {
      const result = formatCurrency(1234.56, "USD", "en-US");
      expect(result).toBe("$1,234.56");
    });

    it("formats EUR correctly", () => {
      const result = formatCurrency(99.99, "EUR", "en-US");
      expect(result).toContain("99.99");
      expect(result).toContain("€");
    });

    it("formats zero amount", () => {
      const result = formatCurrency(0, "USD", "en-US");
      expect(result).toBe("$0.00");
    });

    it("formats large amounts with comma grouping", () => {
      const result = formatCurrency(1000000, "USD", "en-US");
      expect(result).toBe("$1,000,000.00");
    });

    it("formats negative amounts", () => {
      const result = formatCurrency(-50.25, "USD", "en-US");
      expect(result).toContain("50.25");
      expect(result).toContain("$");
    });
  });

  describe("defaults", () => {
    it("defaults to USD and fr-FR when no args provided", () => {
      const result = formatCurrency(10);
      expect(result).toContain("10");
      expect(result).toContain("$");
    });

    it("always outputs 2 decimal places", () => {
      const result = formatCurrency(10, "USD", "en-US");
      expect(result).toBe("$10.00");
    });
  });

  describe("consistency across locales", () => {
    it("same amount produces different formatting per locale", () => {
      const fr = formatCurrency(1234.56, "USD", "fr-FR");
      const en = formatCurrency(1234.56, "USD", "en-US");
      // Both should represent the same value but look different
      expect(fr).not.toBe(en);
    });
  });
});

describe("formatRelativeTime", () => {
  const translations = {
    last_updated_just_now: "à l'instant",
    last_updated_minutes: "il y a {n} min",
    last_updated_hours: "il y a {n}h",
  };

  const enTranslations = {
    last_updated_just_now: "just now",
    last_updated_minutes: "{n} min ago",
    last_updated_hours: "{n}h ago",
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 'just now' for dates less than 1 minute ago", () => {
    const now = new Date();
    expect(formatRelativeTime(now, translations)).toBe("à l'instant");
  });

  it("returns minutes ago for dates between 1-59 minutes ago", () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    expect(formatRelativeTime(fiveMinAgo, translations)).toBe("il y a 5 min");
  });

  it("returns hours ago for dates 60+ minutes ago", () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    expect(formatRelativeTime(twoHoursAgo, translations)).toBe("il y a 2h");
  });

  it("works with en-US translations", () => {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    expect(formatRelativeTime(tenMinAgo, enTranslations)).toBe("10 min ago");
  });

  it("returns 1h for exactly 60 minutes ago", () => {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    expect(formatRelativeTime(oneHourAgo, translations)).toBe("il y a 1h");
  });
});
