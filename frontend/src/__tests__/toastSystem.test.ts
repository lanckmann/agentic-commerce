/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach } from "vitest";
import { useAppStore } from "../stores/useAppStore";

describe("Toast notification system (Zustand store)", () => {
  beforeEach(() => {
    // Reset store toasts between tests
    useAppStore.setState({ toasts: [] });
  });

  it("addToast creates a toast with a unique id", () => {
    const { addToast } = useAppStore.getState();
    addToast({ content: "Hello", tone: "success" });

    const { toasts } = useAppStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].content).toBe("Hello");
    expect(toasts[0].tone).toBe("success");
    expect(toasts[0].id).toMatch(/^toast_/);
  });

  it("addToast defaults tone to 'default' and duration to 3000", () => {
    useAppStore.getState().addToast({ content: "Default toast" });

    const toast = useAppStore.getState().toasts[0];
    expect(toast.tone).toBe("default");
    expect(toast.duration).toBe(3000);
  });

  it("addToast respects custom duration", () => {
    useAppStore.getState().addToast({ content: "Slow toast", duration: 8000 });

    const toast = useAppStore.getState().toasts[0];
    expect(toast.duration).toBe(8000);
  });

  it("addToast supports error tone", () => {
    useAppStore.getState().addToast({ content: "Error!", tone: "error" });

    const toast = useAppStore.getState().toasts[0];
    expect(toast.tone).toBe("error");
  });

  it("removeToast removes a specific toast by id", () => {
    const { addToast } = useAppStore.getState();
    addToast({ content: "First" });
    addToast({ content: "Second" });

    const toasts = useAppStore.getState().toasts;
    expect(toasts).toHaveLength(2);

    useAppStore.getState().removeToast(toasts[0].id);

    const remaining = useAppStore.getState().toasts;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].content).toBe("Second");
  });

  it("removeToast with non-existent id does not remove anything", () => {
    useAppStore.getState().addToast({ content: "Stay" });
    useAppStore.getState().removeToast("non_existent_id");

    expect(useAppStore.getState().toasts).toHaveLength(1);
  });

  it("multiple toasts are enqueued in order", () => {
    const { addToast } = useAppStore.getState();
    addToast({ content: "A" });
    addToast({ content: "B" });
    addToast({ content: "C" });

    const contents = useAppStore.getState().toasts.map((t) => t.content);
    expect(contents).toEqual(["A", "B", "C"]);
  });

  it("each toast gets a unique id", () => {
    const { addToast } = useAppStore.getState();
    addToast({ content: "One" });
    addToast({ content: "Two" });

    const ids = useAppStore.getState().toasts.map((t) => t.id);
    expect(ids[0]).not.toBe(ids[1]);
  });
});
