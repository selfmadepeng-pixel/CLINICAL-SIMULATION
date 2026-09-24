// Mirrors src/server/api.ts HEADER_COOKIES: keeps login working when the preview iframe blocks cookies.
const TOKEN_HEADERS = ["x-auth-token", "x-case-session"] as const;
const storageKey = (header: string) => `anesthesia:${header}`;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isApiRequest(input: RequestInfo | URL) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, window.location.href);
  return url.origin === window.location.origin && url.pathname.startsWith("/api/");
}

export function installApiTokenBridge() {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isApiRequest(input)) return nativeFetch(input, init);
    const store = storage();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    for (const header of TOKEN_HEADERS) {
      const value = store?.getItem(storageKey(header));
      if (value && !headers.has(header)) headers.set(header, value);
    }
    const response = await nativeFetch(input, { ...init, headers, credentials: "include" });
    for (const header of TOKEN_HEADERS) {
      const value = response.headers.get(header);
      if (value === null) continue;
      if (value) store?.setItem(storageKey(header), value);
      else store?.removeItem(storageKey(header));
    }
    return response;
  };
}
