const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(",");

export function getFocusableDialogElements(root) {
  if (!root || typeof root.querySelectorAll !== "function") return [];
  return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (!el || el.hidden) return false;
    if (el.getAttribute?.("aria-hidden") === "true") return false;
    // Guard inert for older browsers / test DOM shims.
    if ("inert" in el && el.inert) return false;
    if (typeof el.closest === "function" && el.closest("[inert]")) return false;
    return true;
  });
}

export function trapDialogTabFocus(event, root) {
  if (!event || event.key !== "Tab" || !root || root.hidden) return false;
  const focusables = getFocusableDialogElements(root);
  if (focusables.length === 0) {
    event.preventDefault?.();
    if (typeof root.focus === "function") root.focus();
    return true;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = root.ownerDocument?.activeElement ?? globalThis.document?.activeElement;
  if (event.shiftKey) {
    if (active === first || !root.contains?.(active)) {
      event.preventDefault?.();
      last.focus?.();
      return true;
    }
    return false;
  }
  if (active === last || !root.contains?.(active)) {
    event.preventDefault?.();
    first.focus?.();
    return true;
  }
  return false;
}
