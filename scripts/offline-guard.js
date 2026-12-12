// Application-level verification guard, not a claim of OS/firewall isolation.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw new Error("OFFLINE_GUARD_BLOCKED_EXTERNAL_FETCH");
  return originalFetch(input, options);
};
