const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/listings" || path === "/api/listings/") {
      if (request.method === "GET") {
        const { results } = await env.DB
          .prepare("SELECT * FROM listings ORDER BY id DESC")
          .all();
        return json({ listings: results ?? [] });
      }

      if (request.method === "POST") {
        const body = await request.json().catch(() => null);
        if (!body || !body.title) {
          return json({ error: "title is required" }, 400);
        }

        const result = await env.DB
          .prepare(
            "INSERT INTO listings (title, location, price, description) VALUES (?, ?, ?, ?)"
          )
          .bind(
            body.title,
            body.location ?? "",
            body.price ?? 0,
            body.description ?? ""
          )
          .run();

        return json({ ok: true, id: result.meta?.last_row_id ?? null }, 201);
      }
    }

    return json({ error: "Not found" }, 404);
  },
};
