const ADS_KEY = "ads_v1";

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
      "access-control-allow-headers": "Content-Type,Authorization",
      ...extraHeaders,
    },
  });
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSign(secret, payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return toHex(sig);
}

async function verifyToken(env, token) {
  if (!token || !env.SESSION_SECRET) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = await hmacSign(env.SESSION_SECRET, expStr);
  return expected === sig;
}

function getBearerToken(request) {
  const auth = request.headers.get("authorization") || "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

async function readAds(env) {
  const raw = await env.ADS_KV.get(ADS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAds(env, ads) {
  await env.ADS_KV.put(ADS_KEY, JSON.stringify(ads));
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
          "access-control-allow-headers": "Content-Type,Authorization",
        },
      });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/login" && request.method === "POST") {
      if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
        return json({ error: "Server secrets not configured" }, 500);
      }
      const body = await request.json().catch(() => ({}));
      if (body.password !== env.ADMIN_PASSWORD) {
        return json({ error: "Invalid password" }, 401);
      }
      const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
      const sig = await hmacSign(env.SESSION_SECRET, String(exp));
      return json({ token: `${exp}.${sig}`, expiresAt: exp });
    }

    if (url.pathname === "/api/ads") {
      if (request.method === "GET") {
        const ads = await readAds(env);
        ads.sort(
          (a, b) =>
            Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
            (b.createdAt || 0) - (a.createdAt || 0)
        );
        return json({ ads });
      }

      if (request.method === "POST") {
        const token = getBearerToken(request);
        if (!(await verifyToken(env, token))) {
          return json({ error: "Unauthorized" }, 401);
        }
        const body = await request.json().catch(() => null);
        if (!body || !body.title) {
          return json({ error: "Title required" }, 400);
        }
        const ads = await readAds(env);
        const ad = {
          id: crypto.randomUUID(),
          title: String(body.title).slice(0, 140),
          price: String(body.price || "").slice(0, 60),
          location: String(body.location || "").slice(0, 100),
          phone: String(body.phone || "").slice(0, 40),
          description: String(body.description || "").slice(0, 1200),
          image: body.image || "",
          pinned: false,
          createdAt: Date.now(),
        };
        ads.unshift(ad);
        await writeAds(env, ads);
        return json({ ad }, 201);
      }
    }

    const adMatch = url.pathname.match(/^\/api\/ads\/([^/]+)(\/(pin))?$/);
    if (adMatch) {
      const token = getBearerToken(request);
      if (!(await verifyToken(env, token))) {
        return json({ error: "Unauthorized" }, 401);
      }
      const [, id, , action] = adMatch;
      const ads = await readAds(env);
      const idx = ads.findIndex((a) => a.id === id);
      if (idx === -1) {
        return json({ error: "Not found" }, 404);
      }
      if (request.method === "POST" && action === "pin") {
        const body = await request.json().catch(() => ({}));
        ads[idx].pinned = typeof body.pinned === "boolean" ? body.pinned : !ads[idx].pinned;
        await writeAds(env, ads);
        return json({ ad: ads[idx] });
      }
      if (request.method === "DELETE") {
        ads.splice(idx, 1);
        await writeAds(env, ads);
        return json({ ok: true });
      }
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }

    return json({ error: "Not found" }, 404);
  },
};
