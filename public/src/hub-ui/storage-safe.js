export function safeGetItem(storage, key) {
  try {
    if (!storage || typeof storage.getItem !== "function") return null;
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(storage, key, value) {
  try {
    if (!storage || typeof storage.setItem !== "function") return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveItem(storage, key) {
  try {
    if (!storage || typeof storage.removeItem !== "function") return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function getBrowserStorage(kind = "local") {
  try {
    if (typeof window === "undefined") return null;
    const storage = kind === "session" ? window.sessionStorage : window.localStorage;
    // probe
    const probe = "__muliyon_probe__";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

export function loadJson(storage, key, fallback) {
  const raw = safeGetItem(storage, key);
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJson(storage, key, value) {
  try {
    return safeSetItem(storage, key, JSON.stringify(value));
  } catch {
    return false;
  }
}
