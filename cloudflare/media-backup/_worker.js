// The second server for the site's files, on another company's network than the first (src/lib/delivery.ts and
// index.html ask it when the first one fails or falls silent).
//   /<version>/<path>  a picture, film or font by the first ten hex digits of its SHA-256
//   /a/<path>          a file of the build, whose name changes with its contents
// scripts/backup.mjs puts a copy of the site here with every update. Should the site be ahead of the copy, the file
// is fetched from the site, compared with the version asked for, and kept for the next visitor. A page opened before
// an update asks for versions that are gone: it gets the file as it is now, and sees that by its digest.
const SITE = "https://renjun.one";
const ADDRESS = /^\/([0-9a-f]{10}|a)(\/(?:media|fonts|assets)\/[\w@./-]+)$/;
const COMMON = {
  "Access-Control-Allow-Headers": "Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range",
  "Access-Control-Allow-Credentials": "true", // there are none; it lets the page open a second connection (delivery.ts)
  "Vary": "Origin",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Timing-Allow-Origin": "*",
  "X-Robots-Tag": "noindex",
};
const FOR_GOOD = "public, max-age=31536000, immutable";
const NOT_AT_ALL = "no-store";
const sizes = {}; // of the copy's files, in bytes: filled in by scripts/backup.mjs (the copy itself does not tell)

/** From the copy. */
async function own(env, url) {
  const file = await env.ASSETS.fetch(new Request(new URL(url.pathname, url)));
  return file.ok ? file : null;
}

/** From the site. */
async function fetched(version, path, url, context) {
  const key = new Request(new URL(url.pathname, url));
  const before = await caches.default.match(key);
  if (before) return before;
  const response = await fetch(`${SITE}${path}${version === "a" ? "" : `?v=${version}`}`);
  const type = response.headers.get("Content-Type") ?? "";
  if (!response.ok || type.startsWith("text/html")) return null;
  const bytes = await response.arrayBuffer();
  let same = true;
  if (version !== "a") {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    same = Array.from(digest.subarray(0, 5), (byte) => byte.toString(16).padStart(2, "0")).join("") === version;
  }
  const file = new Response(bytes, { headers: { "Content-Type": type, "Content-Length": String(bytes.byteLength), "Cache-Control": same ? FOR_GOOD : NOT_AT_ALL } });
  if (same) context.waitUntil(caches.default.put(key, file.clone()));
  return file;
}

/** `length` bytes of a body, from `from` on. */
function piece(body, from, length) {
  const { readable, writable } = new FixedLengthStream(length);
  (async () => {
    const reader = body.getReader(), writer = writable.getWriter();
    try {
      for (let at = 0; at < from + length;) {
        const { done, value } = await reader.read();
        if (done) break;
        const start = Math.max(0, from - at), end = Math.min(value.length, from + length - at);
        if (end > start) await writer.write(value.subarray(start, end));
        at += value.length;
      }
      await writer.close();
      await reader.cancel();
    } catch (error) {
      await writer.abort(error).catch(() => {});
      await reader.cancel(error).catch(() => {});
    }
  })();
  return readable;
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const common = { ...COMMON, "Access-Control-Allow-Origin": request.headers.get("Origin") ?? "*" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...common, "Access-Control-Max-Age": "86400" } });
    const [, version, path] = ADDRESS.exec(url.pathname) ?? [];
    const known = path && !path.includes("..") && (request.method === "GET" || request.method === "HEAD");
    const file = known ? await own(env, url) ?? await fetched(version, path, url, context).catch(() => null) : null;
    if (!file) return new Response("Not here.\n", { status: 404, headers: { ...common, "Cache-Control": NOT_AT_ALL } });

    const lasting = file.headers.get("Cache-Control") !== NOT_AT_ALL;
    const headers = new Headers({ ...common, "Content-Type": file.headers.get("Content-Type") ?? "application/octet-stream", "Cache-Control": lasting ? FOR_GOOD : NOT_AT_ALL, "Accept-Ranges": "bytes" });
    // Parts of a film are kept for the next visit only if the server says of which state of the file they are, and tells
    // the browser that asks (Chromium 161 does on every visit) that this is still the one.
    const state = lasting && version !== "a" ? `"${version}"` : null;
    if (state) headers.set("ETag", state);
    if (state && request.headers.get("If-None-Match")?.split(",").some((one) => one.trim().replace("W/", "") === state)) {
      return new Response(null, { status: 304, headers });
    }
    const size = sizes[url.pathname] ?? Number(file.headers.get("Content-Length"));
    // Films are read in parts, and an iPhone plays none from a server that does not hand out parts. Whoever holds a part of
    // another state of the file (If-Range) gets all of this one.
    const ranged = size && [null, state].includes(request.headers.get("If-Range"));
    const asked = ranged ? /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "") : null;
    if (!asked || (!asked[1] && !asked[2])) {
      if (size) headers.set("Content-Length", String(size));
      return new Response(request.method === "HEAD" ? null : file.body, { headers });
    }
    const from = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
    const to = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
    if (from > to) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${from}-${to}/${size}`);
    headers.set("Content-Length", String(to - from + 1));
    return new Response(request.method === "HEAD" ? null : piece(file.body, from, to - from + 1), { status: 206, headers });
  },
};
