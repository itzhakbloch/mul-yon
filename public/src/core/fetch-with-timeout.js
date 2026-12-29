// Shared fetch helper with an AbortController timeout so hung requests
// cannot stall world travel or companion initialization indefinitely.
// Platform-neutral ES module (uses global fetch + AbortController only).

export const DEFAULT_FETCH_TIMEOUT_MS = 15000;

function wrapResponseBodyTimeout(response, cleanup) {
  if (!response || typeof response !== "object") {
    cleanup();
    return response;
  }
  const bodyMethods = ["json", "text", "arrayBuffer", "blob", "formData"];
  const wrapMethod = (name) => {
    const original = response[name];
    if (typeof original !== "function") return null;
    return async function wrappedBodyRead(...args) {
      try {
        return await original.apply(response, args);
      } finally {
        cleanup();
      }
    };
  };
  if (Object.isExtensible(response)) {
    for (const name of bodyMethods) {
      const wrapped = wrapMethod(name);
      if (!wrapped) continue;
      try {
        Object.defineProperty(response, name, {
          value: wrapped,
          configurable: true,
          writable: true,
          enumerable: false
        });
      } catch {
        // Ignore if a test mock locks the property.
      }
    }
    return response;
  }
  const wrappedMap = Object.create(null);
  for (const name of bodyMethods) {
    const w = wrapMethod(name);
    if (w) wrappedMap[name] = w;
  }
  return new Proxy(response, {
    get(target, prop) {
      if (Object.prototype.hasOwnProperty.call(wrappedMap, prop)) {
        return wrappedMap[prop];
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  let timerDone = false;
  const cleanupTimer = () => {
    if (timerDone) return;
    timerDone = true;
    clearTimeout(timer);
  };
  const cleanupExternal = () => {
    externalSignal?.removeEventListener?.("abort", onExternalAbort);
  };
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    // Keep the timeout active across body reads, but release the external
    // listener once the fetch itself has settled.
    cleanupExternal();
    return wrapResponseBodyTimeout(response, cleanupTimer);
  } catch (error) {
    cleanupTimer();
    cleanupExternal();
    throw error;
  }
}
