// Pure click resolution for hub game cards (2D arcade + classic 3D).
// No DOM access: the caller passes an event-like target with closest(),
// so this logic is unit-testable in Node with fake targets.

export function gameCardHrefFromClickTarget(target) {
  if (!target || typeof target.closest !== "function") return null;
  if (target.closest("a")) return null;
  const card = target.closest(".game-card[data-href]");
  if (!card || !card.dataset || !card.dataset.href) return null;
  return card.dataset.href;
}

export function handleGameCardClick(event, navigate) {
  const href = gameCardHrefFromClickTarget(event ? event.target : null);
  if (href && typeof navigate === "function") navigate(href);
  return href;
}
