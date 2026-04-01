import { useState, useCallback } from "react";

/**
 * Dashboard layout customization hook.
 * Persists widget order and visibility in localStorage.
 */

export type WidgetId = "performance" | "roi" | "funnel" | "ttv";

export interface DashboardLayout {
  order: WidgetId[];
  hidden: WidgetId[];
}

const STORAGE_KEY = "dashboard_layout";

const DEFAULT_LAYOUT: DashboardLayout = {
  order: ["performance", "roi", "funnel", "ttv"],
  hidden: [],
};

function loadLayout(): DashboardLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYOUT, order: [...DEFAULT_LAYOUT.order], hidden: [] };
    const parsed = JSON.parse(raw) as DashboardLayout;
    // Validate: ensure all widget IDs are present
    const validIds = new Set<WidgetId>(DEFAULT_LAYOUT.order);
    const order = parsed.order?.filter((id) => validIds.has(id)) ?? [];
    const hidden = parsed.hidden?.filter((id) => validIds.has(id)) ?? [];
    // Add any missing IDs at the end
    for (const id of DEFAULT_LAYOUT.order) {
      if (!order.includes(id)) order.push(id);
    }
    return { order, hidden };
  } catch {
    return { ...DEFAULT_LAYOUT, order: [...DEFAULT_LAYOUT.order], hidden: [] };
  }
}

function saveLayout(layout: DashboardLayout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // localStorage full or unavailable — silent fail
  }
}

export function useDashboardLayout() {
  const [layout, setLayout] = useState<DashboardLayout>(loadLayout);
  const [editMode, setEditMode] = useState(false);

  const toggleVisibility = useCallback((widgetId: WidgetId) => {
    setLayout((prev) => {
      const hidden = prev.hidden.includes(widgetId)
        ? prev.hidden.filter((id) => id !== widgetId)
        : [...prev.hidden, widgetId];
      const next = { ...prev, hidden };
      saveLayout(next);
      return next;
    });
  }, []);

  const moveWidget = useCallback((widgetId: WidgetId, direction: "up" | "down") => {
    setLayout((prev) => {
      const order = [...prev.order];
      const idx = order.indexOf(widgetId);
      if (idx < 0) return prev;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= order.length) return prev;
      [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
      const next = { ...prev, order };
      saveLayout(next);
      return next;
    });
  }, []);

  const resetLayout = useCallback(() => {
    const defaultCopy: DashboardLayout = {
      order: [...DEFAULT_LAYOUT.order],
      hidden: [],
    };
    setLayout(defaultCopy);
    saveLayout(defaultCopy);
    setEditMode(false);
  }, []);

  const visibleWidgets = layout.order.filter((id) => !layout.hidden.includes(id));

  return {
    layout,
    editMode,
    setEditMode,
    toggleVisibility,
    moveWidget,
    resetLayout,
    visibleWidgets,
  };
}
