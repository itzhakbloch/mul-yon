// Shared fetch helper with an AbortController timeout so hung requests
// cannot stall world travel or companion initialization indefinitely.
// Platform-neutral ES module (uses global fetch + AbortController only).

export const DEFAULT_FETCH_TIMEOUT_MS = 15000;

function wrapResponseBodyTimeout(response, cleanup) {
  if (!response || typeof response !== "object") {
    cleanup();
    return response;
  }
  const wrap = (name) => {
    const original = response[name];
    if (typeof original !== "function") return null;
    return async function wrappedBodyRead(...args) {
      try {
        return await original.apply(this, args);
      } finally {
        cleanup();
      }
    };
  };
  const wrappedJson = wrap("json");
  const wrappedText = wrap("text");
  const wrappedArrayBuffer = wrap("arrayBuffer");
  const wrappedBlob = wrap("blob");
  const wrappedFormData = wrap("formData");

  return new Proxy(response, {
    get(target, prop, receiver) {
      if (prop === "json" && wrappedJson) return wrappedJson.bind(target);
      if (prop === "text" && wrappedText) return wrappedText.bind(target);
      if (prop === "arrayBuffer" && wrappedArrayBuffer) return wrappedArrayBuffer.bind(target);
      if (prop === "blob" && wrappedBlob) return wrappedBlob.bind(target);
      if (prop === "formData" && wrappedFormData) return wrappedFormData.bind(target);
      const value = Reflect.get(target, prop, receiver);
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
