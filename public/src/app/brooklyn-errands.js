// Optional diegetic 1984 Brooklyn neighborhood errands tracker (J key toggle).
// Pure Node-testable state + zero-innerHTML compact corner DOM card.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_ERRANDS = Object.freeze([
  Object.freeze({ id: "headlines", label: "Read morning headlines (honor box)" }),
  Object.freeze({ id: "payphone", label: "Dial the sidewalk payphone" }),
  Object.freeze({ id: "mirror", label: "Check the Empire Barber mirror" }),
  Object.freeze({ id: "diner", label: "Play Grid Viper or flip the jukebox" }),
  Object.freeze({ id: "pier", label: "Watch the harbor from Greenpoint pier" })
]);

export function createErrandTracker() {
  const doneIds = new Set();
  return { doneIds };
}

export function markErrandDone(tracker, errandId) {
  if (!tracker || !(tracker.doneIds instanceof Set)) return { newlyDone: false, summary: getErrandSummary(tracker) };
  const valid = BROOKLYN_ERRANDS.some(item => item.id === errandId);
  if (!valid) return { newlyDone: false, summary: getErrandSummary(tracker) };
  if (tracker.doneIds.has(errandId)) return { newlyDone: false, summary: getErrandSummary(tracker) };
  tracker.doneIds.add(errandId);
  return { newlyDone: true, summary: getErrandSummary(tracker) };
}

export function getErrandSummary(tracker) {
  const doneIds = tracker?.doneIds instanceof Set ? tracker.doneIds : new Set();
  const total = BROOKLYN_ERRANDS.length;
  const completed = Math.min(total, doneIds.size);
  return {
    completed,
    total,
    allDone: completed >= total,
    items: BROOKLYN_ERRANDS.map(item => ({
      id: item.id,
      label: item.label,
      done: doneIds.has(item.id)
    }))
  };
}

function makeEl(doc, tag, styles = {}, text = "") {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(styles)) el.style[k] = v;
  if (text) el.textContent = text;
  return el;
}

export function createErrandOverlay({
  doc = typeof document !== "undefined" ? document : null,
  shell = null,
  getAudio = () => null,
  onMessage = () => {}
} = {}) {
  const tracker = createErrandTracker();
  let visible = false;
  let photoHidden = false;
  let disposed = false;

  if (!doc || !doc.body) {
    return {
      isVisible: () => visible && !photoHidden,
      toggle: () => { visible = !visible; return visible; },
      setPhotoMode: flag => { photoHidden = Boolean(flag); syncVisibility(); },
      complete: id => markErrandDone(tracker, id),
      getSummary: () => getErrandSummary(tracker),
      dispose: () => { disposed = true; }
    };
  }

  const card = makeEl(doc, "aside", {
    position: "fixed",
    top: "68px",
    right: "18px",
    width: "268px",
    padding: "12px 14px",
    background: "rgba(18, 15, 13, 0.88)",
    border: "1px solid rgba(212, 148, 58, 0.55)",
    borderRadius: "8px",
    color: "#f2e5cb",
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: "12px",
    lineHeight: "1.45",
    zIndex: "420",
    pointerEvents: "none",
    display: "none",
    boxShadow: "0 8px 24px rgba(0,0,0,0.45)"
  });
  card.id = "brooklyn-errands-card";
  card.setAttribute("aria-label", "Neighborhood Errands");
  card.hidden = true;

  const heading = makeEl(doc, "div", {
    display: "flex",
    justifyContent: "space-between",
    fontWeight: "700",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    fontSize: "11px",
    color: "#f6be58",
    marginBottom: "8px"
  });
  const titleSpan = makeEl(doc, "span", {}, "Brooklyn Errands (J)");
  const countSpan = makeEl(doc, "span", {}, `0 / ${BROOKLYN_ERRANDS.length}`);
  heading.appendChild(titleSpan);
  heading.appendChild(countSpan);

  const list = makeEl(doc, "ul", {
    listStyle: "none",
    margin: "0",
    padding: "0"
  });
  const rows = new Map();
  for (const item of BROOKLYN_ERRANDS) {
    const li = makeEl(doc, "li", {
      display: "flex",
      gap: "7px",
      alignItems: "flex-start",
      marginBottom: "5px",
      color: "#ded2bc"
    });
    const mark = makeEl(doc, "span", { color: "#a5967e", fontFamily: "ui-monospace, monospace" }, "[ ]");
    const text = makeEl(doc, "span", {}, item.label);
    li.appendChild(mark);
    li.appendChild(text);
    list.appendChild(li);
    rows.set(item.id, { li, mark, text });
  }

  card.appendChild(heading);
  card.appendChild(list);
  (shell || doc.body).appendChild(card);

  function render() {
    const summary = getErrandSummary(tracker);
    countSpan.textContent = `${summary.completed} / ${summary.total}`;
    for (const item of summary.items) {
      const row = rows.get(item.id);
      if (!row) continue;
      row.mark.textContent = item.done ? "[x]" : "[ ]";
      row.mark.style.color = item.done ? "#8be896" : "#a5967e";
      row.text.style.textDecoration = item.done ? "line-through" : "none";
      row.li.style.color = item.done ? "#a8cca9" : "#ded2bc";
    }
  }

  function syncVisibility() {
    const show = visible && !photoHidden && !disposed;
    card.hidden = !show;
    card.style.display = show ? "block" : "none";
  }

  function toggle() {
    if (disposed) return false;
    visible = !visible;
    render();
    syncVisibility();
    return visible;
  }

  function setPhotoMode(flag) {
    photoHidden = Boolean(flag);
    syncVisibility();
  }

  function complete(errandId) {
    const res = markErrandDone(tracker, errandId);
    if (res.newlyDone) {
      render();
      getAudio()?.playErrandChime?.();
      const matched = BROOKLYN_ERRANDS.find(item => item.id === errandId);
      const msg = res.summary.allDone
        ? `Errands complete (${res.summary.completed}/${res.summary.total})! You saw October 1984 Brooklyn.`
        : `Errand done (${res.summary.completed}/${res.summary.total}): ${matched?.label || errandId}`;
      onMessage(msg);
    }
    return res;
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    visible = false;
    syncVisibility();
    card.remove();
    return true;
  }

  render();
  return {
    isVisible: () => visible && !photoHidden,
    toggle,
    setPhotoMode,
    complete,
    getSummary: () => getErrandSummary(tracker),
    dispose
  };
}
