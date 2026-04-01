import { useEffect, useCallback } from "react";

/**
 * Keyboard shortcut handler configuration.
 * Shortcuts are ignored when an input/textarea/select is focused.
 * Does not override browser-native shortcuts (Ctrl/Cmd combinations).
 */

export interface KeyboardShortcutActions {
  onRefresh?: () => void;
  onToggleNotifications?: () => void;
  onNavigatePlans?: () => void;
  onShowHelp?: () => void;
  onEscape?: () => void;
}

const INPUT_TAG_NAMES = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function useKeyboardShortcuts(actions: KeyboardShortcutActions) {
  const handler = useCallback(
    (e: KeyboardEvent) => {
      // Skip if modifier keys are held (avoid overriding browser shortcuts)
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Skip if an input field is focused
      const tag = document.activeElement?.tagName;
      if (tag && INPUT_TAG_NAMES.has(tag)) return;

      // Also skip contenteditable elements
      if (document.activeElement?.getAttribute("contenteditable") === "true") return;

      switch (e.key) {
        case "r":
        case "R":
          e.preventDefault();
          actions.onRefresh?.();
          break;
        case "n":
        case "N":
          e.preventDefault();
          actions.onToggleNotifications?.();
          break;
        case "p":
        case "P":
          e.preventDefault();
          actions.onNavigatePlans?.();
          break;
        case "?":
          e.preventDefault();
          actions.onShowHelp?.();
          break;
        case "Escape":
          actions.onEscape?.();
          break;
      }
    },
    [actions],
  );

  useEffect(() => {
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [handler]);
}
