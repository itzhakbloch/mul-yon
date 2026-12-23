// Minimal fake DOM/storage used by browser-shell panel tests (no jsdom needed).

export function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key)
  };
}

export function makeElement(id, tagName = "DIV") {
  const listeners = new Map();
  return {
    id,
    tagName,
    hidden: false,
    disabled: false,
    textContent: "",
    dir: "",
    lang: "",
    value: "",
    max: "0",
    checked: false,
    focused: false,
    children: [],
    isConnected: true,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    focus() {
      this.focused = true;
    }
  };
}
