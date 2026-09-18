import { useEffect, type RefObject } from "react";

/**
 * Closes on outside click and Escape.
 * Uses `click` (not `mousedown`) so unmounting an overlay cannot let the same
 * gesture's click land on a board/table card underneath (ghost open).
 *
 * The click listener is deferred one macrotask so an open-via-click control
 * cannot be closed by the same gesture. Clicks inside `[data-overlay-root]`
 * (portaled nested dialogs) are ignored so a parent panel does not dismiss.
 */
export function useDismiss(open: boolean, onClose: () => void, root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!open) {
      return;
    }

    const onPointerClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (root.current?.contains(target)) {
        return;
      }
      if (target instanceof Element && target.closest("[data-overlay-root]")) {
        return;
      }
      onClose();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    // Defer past the opening click (and React's flush) before listening.
    const timer = window.setTimeout(() => {
      document.addEventListener("click", onPointerClick);
    }, 0);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("click", onPointerClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, root]);
}
