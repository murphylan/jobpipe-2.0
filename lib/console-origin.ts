/** Compare exact normalized origin, including protocol/port and bracketed IPv6. */
export function checkConsoleOrigin(req: Request): { ok: true } | { ok: false; reason: string } {
  const host = req.headers.get("host");
  let target: URL;
  try {
    target = new URL(req.url);
    if (!host || /[\s/@?#]/.test(host)) return { ok: false, reason: "forbidden-host" };
    const parsed = new URL(`${target.protocol}//${host}`);
    if (!["http:", "https:"].includes(target.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname.toLowerCase()) || parsed.origin !== target.origin) return { ok: false, reason: "forbidden-host" };
  } catch { return { ok: false, reason: "forbidden-host" }; }
  const site = req.headers.get("sec-fetch-site");
  if (site && !["same-origin", "none"].includes(site)) return { ok: false, reason: "forbidden-site" };
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.origin !== target.origin || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) return { ok: false, reason: "forbidden-origin" };
    } catch { return { ok: false, reason: "forbidden-origin" }; }
  }
  return { ok: true };
}
