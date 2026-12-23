import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ApiError, apiRequest } from "./api";
import { bindAuthSession } from "./authSession";
import { readRefreshToken, writeRefreshToken } from "./sessionStorage";

const realFetch = globalThis.fetch;
let signedOut = false;

/** The API call always answers 401; the refresh answers with `refresh`. */
function serve(refresh: () => Response | Promise<Response>) {
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    String(input).endsWith("/auth/refresh")
      ? refresh()
      : failure(401, "AUTH_UNAUTHORIZED")) as typeof fetch;
}

function failure(status: number, code: string): Response {
  return new Response(JSON.stringify({ success: false, data: null, error: { code } }), { status });
}

describe("a failed token refresh", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as { sessionStorage?: unknown }).sessionStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    };
    signedOut = false;
    bindAuthSession({
      getAccessToken: () => "expired",
      setAccessToken: () => {},
      onSessionInvalid: () => {
        signedOut = true;
      },
    });
    writeRefreshToken("refresh-1");
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    bindAuthSession(null);
  });

  it("signs the user out when the server rejects the session", async () => {
    serve(() => failure(401, "AUTH_REFRESH_REVOKED"));
    await assert.rejects(apiRequest("/api/v1/orgs"), { code: "AUTH_UNAUTHORIZED", status: 401 });
    assert.equal(signedOut, true);
    assert.equal(readRefreshToken(), null);
  });

  it("keeps the session when the refresh is rate limited", async () => {
    serve(() => failure(429, "RATE_LIMITED"));
    await assert.rejects(apiRequest("/api/v1/orgs"), { code: "RATE_LIMITED", status: 429 });
    assert.equal(signedOut, false);
    assert.equal(readRefreshToken(), "refresh-1");
  });

  it("keeps the session when the server fails or cannot be reached", async () => {
    serve(() => new Response("Bad gateway", { status: 502 }));
    await assert.rejects(apiRequest("/api/v1/orgs"), ApiError);
    serve(() => Promise.reject(new TypeError("fetch failed")));
    await assert.rejects(apiRequest("/api/v1/orgs"), ApiError);
    assert.equal(signedOut, false);
    assert.equal(readRefreshToken(), "refresh-1");
  });
});
