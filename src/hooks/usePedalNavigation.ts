import { useCallback, useEffect } from "react";

export interface UsePedalNavigationOptions {
  scrollFraction?: number; // Default 0.8 (80% of viewport height)
  enabled?: boolean;
  onPageTurn?: (direction: "down" | "up") => void;
}

export function usePedalNavigation({
  scrollFraction = 0.8,
  enabled = true,
  onPageTurn,
}: UsePedalNavigationOptions = {}): void {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) {
        return;
      }

      // Defensive guard: ignore keystrokes when focused on input, textarea, or contentEditable
      if (typeof document !== "undefined") {
        const activeEl = document.activeElement as HTMLElement | null;
        if (document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")) return;
        if (
          activeEl &&
          (activeEl.tagName === "INPUT" ||
            activeEl.tagName === "TEXTAREA" ||
            activeEl.tagName === "SELECT" ||
            (e.key === " " && ["BUTTON", "SUMMARY"].includes(activeEl.tagName)) ||
            activeEl.isContentEditable)
        ) {
          return;
        }
      }

      if (typeof globalThis === "undefined") return;

      const viewportHeight = globalThis.innerHeight ?? 800;
      const scrollDistance = viewportHeight * scrollFraction;

      switch (e.key) {
        case "PageDown":
        case "ArrowRight":
        case " ": // Spacebar
        case "ArrowDown": {
          e.preventDefault();
          if (onPageTurn) onPageTurn("down");
          else globalThis.scrollBy({ top: scrollDistance, behavior: "smooth" });
          break;
        }
        case "PageUp":
        case "ArrowLeft":
        case "ArrowUp": {
          e.preventDefault();
          if (onPageTurn) onPageTurn("up");
          else globalThis.scrollBy({ top: -scrollDistance, behavior: "smooth" });
          break;
        }
        default:
          break;
      }
    },
    [enabled, scrollFraction, onPageTurn],
  );

  useEffect(() => {
    if (typeof globalThis === "undefined" || typeof globalThis.addEventListener === "undefined") {
      return;
    }

    globalThis.addEventListener("keydown", handleKeyDown);
    return () => {
      globalThis.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleKeyDown]);
}
