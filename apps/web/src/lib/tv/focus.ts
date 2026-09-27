/**
 * Spatial / roving focus helpers for 10-foot D-pad navigation.
 * Items must be focusable and marked with `data-tv-focus`.
 */

export const TV_FOCUS_ATTR = "data-tv-focus";

export function getTvFocusables(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(
    root.querySelectorAll<HTMLElement>(`[${TV_FOCUS_ATTR}]`),
  ).filter((el) => {
    if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
      return false;
    }
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  });
}

export function focusTvIndex(items: HTMLElement[], index: number): void {
  if (!items.length) return;
  const i = ((index % items.length) + items.length) % items.length;
  const el = items[i];
  if (!el) return;
  el.focus({ preventScroll: false });
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
}

/**
 * Move focus in a CSS grid by arrow keys.
 * @param cols fixed column count (must match the rendered grid)
 */
export function moveTvFocus(
  items: HTMLElement[],
  currentIndex: number,
  key: string,
  cols: number,
): number | null {
  if (!items.length || cols < 1) return null;
  const rows = Math.ceil(items.length / cols);
  const row = Math.floor(currentIndex / cols);
  const col = currentIndex % cols;
  let next = currentIndex;

  switch (key) {
    case "ArrowRight":
      if (col < cols - 1 && currentIndex + 1 < items.length) next = currentIndex + 1;
      else return null;
      break;
    case "ArrowLeft":
      if (col > 0) next = currentIndex - 1;
      else return null;
      break;
    case "ArrowDown":
      if (row < rows - 1) {
        const candidate = currentIndex + cols;
        next = candidate < items.length ? candidate : items.length - 1;
      } else return null;
      break;
    case "ArrowUp":
      if (row > 0) next = currentIndex - cols;
      else return null;
      break;
    default:
      return null;
  }

  if (next === currentIndex) return null;
  focusTvIndex(items, next);
  return next;
}
