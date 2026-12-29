import test from "node:test";
import assert from "node:assert/strict";

test("fetchWithTimeout keeps timeout active until response body read completes", async () => {
  const prevFetch = globalThis.fetch;
  try {
    let abortSeen = null;
    globalThis.fetch = async (_url, options = {}) => {
      const signal = options.signal;
      return {
        ok: true,
        status: 200,
        json() {
          return new Promise((resolve, reject) => {
            const onAbort = () => {
              abortSeen = signal?.reason || new Error("aborted");
              reject(signal?.reason || new Error("aborted"));
            };
            if (signal?.aborted) {
              onAbort();
              return;
            }
            signal?.addEventListener("abort", onAbort, { once: true });
            // never resolve on its own; timeout should abort
          });
        },
        text() { return Promise.resolve(""); },
        arrayBuffer() { return Promise.resolve(new ArrayBuffer(0)); }
      };
    };

    const { fetchWithTimeout } = await import("../public/src/core/fetch-with-timeout.js?test=body-timeout");
    const res = await fetchWithTimeout("http://example.test/data.json", {}, 30);
    await assert.rejects(() => res.json(), (err) => {
      // AbortError / DOMException / Error depending on runtime
      return Boolean(err);
    });
    assert.ok(abortSeen, "timeout should abort while body read is pending");
  } finally {
    if (prevFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = prevFetch;
  }
});

test("fetchWithTimeout still resolves normal json body reads", async () => {
  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
      text: async () => "ok",
      arrayBuffer: async () => new ArrayBuffer(0)
    });

    const { fetchWithTimeout } = await import("../public/src/core/fetch-with-timeout.js?test=body-timeout-ok");
    const res = await fetchWithTimeout("http://example.test/data.json", {}, 1000);
    const data = await res.json();
    assert.deepEqual(data, { ok: true });
  } finally {
    if (prevFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = prevFetch;
  }
});

test("fetchWithTimeout preserves native Response getters without Illegal invocation", async () => {
  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });

    const { fetchWithTimeout } = await import("../public/src/core/fetch-with-timeout.js?test=native-response");
    const res = await fetchWithTimeout("http://example.test/native.json", {}, 1000);
    assert.equal(res.ok, true);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/json");
    assert.deepEqual(await res.json(), { ok: true });
  } finally {
    if (prevFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = prevFetch;
  }
});
