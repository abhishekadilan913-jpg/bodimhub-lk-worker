export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-key",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (url.pathname === "/api/health") {
      return json({ ok: true, db: Boolean(env.DB) }, 200, cors);
    }

    if (url.pathname === "/api/listings" && request.method === "GET") {
      try {
        const includeAll = url.searchParams.get("all") === "1";
        if (includeAll) {
          const adminKey = request.headers.get("x-admin-key") || "";
          if (!env.ADMIN_KEY || adminKey !== env.ADMIN_KEY) {
            return json({ error: "Unauthorized" }, 401, cors);
          }
        }

        const q = (url.searchParams.get("q") || "").trim().toLowerCase();
        const category = url.searchParams.get("category") || "all";
        const district = url.searchParams.get("district") || "all";
        const city = url.searchParams.get("city") || "all";

        let sql = includeAll
          ? "SELECT * FROM listings WHERE 1=1"
          : "SELECT * FROM listings WHERE status = 'approved'";
        const params = [];

        if (category !== "all") {
          sql += " AND category = ?";
          params.push(category);
        }
        if (district !== "all") {
          sql += " AND district = ?";
          params.push(district);
        }
        if (city !== "all") {
          sql += " AND city = ?";
          params.push(city);
        }

        sql += " ORDER BY is_premium DESC, datetime(created_at) DESC LIMIT 200";
        const { results } = await env.DB.prepare(sql).bind(...params).all();

        const listings = q
          ? (results || []).filter((r) =>
              `${r.title} ${r.district} ${r.city} ${r.description}`
                .toLowerCase()
                .includes(q)
            )
          : results || [];

        return json({ listings }, 200, cors);
      } catch (err) {
        return json({ error: "DB read failed", details: err.message }, 500, cors);
      }
    }

    if (url.pathname === "/api/listings" && request.method === "POST") {
      try {
        const body = await request.json();
        const title = String(body.title || "").trim();
        const district = String(body.district || "").trim();
        const city = String(body.city || "").trim();
        const phone = String(body.phone || "").trim();
        const category = body.category === "student_goods" ? "student_goods" : "boarding";
        const price = Number(body.price || 0);
        const description = String(body.description || "").trim();
        const isPremium = body.is_premium ? 1 : 0;

        if (!title || !district || !city || !phone) {
          return json({ error: "Title, district, city, and phone are required" }, 400, cors);
        }

        const id = "lst_" + crypto.randomUUID().slice(0, 12);
        const status = "approved";

        await env.DB.prepare(
          `INSERT INTO listings
           (id, category, title, district, city, price, phone, description, is_premium, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(id, category, title, district, city, price, phone, description, isPremium, status)
          .run();

        return json({ ok: true, id, status }, 201, cors);
      } catch (err) {
        return json({ error: "DB insert failed", details: err.message }, 500, cors);
      }
    }

    if (url.pathname.startsWith("/api/listings/") && request.method === "PATCH") {
      const adminKey = request.headers.get("x-admin-key") || "";
      if (!env.ADMIN_KEY || adminKey !== env.ADMIN_KEY) {
        return json({ error: "Unauthorized" }, 401, cors);
      }
      const id = url.pathname.split("/").pop();
      const body = await request.json();
      const isPremium = body.is_premium ? 1 : 0;
      const status = body.status === "pending" ? "pending" : "approved";

      await env.DB.prepare("UPDATE listings SET is_premium = ?, status = ? WHERE id = ?")
        .bind(isPremium, status, id)
        .run();

      return json({ ok: true, id, is_premium: isPremium, status }, 200, cors);
    }

    if (url.pathname.startsWith("/api/listings/") && request.method === "DELETE") {
      const adminKey = request.headers.get("x-admin-key") || "";
      if (!env.ADMIN_KEY || adminKey !== env.ADMIN_KEY) {
        return json({ error: "Unauthorized" }, 401, cors);
      }
      const id = url.pathname.split("/").pop();
      await env.DB.prepare("DELETE FROM listings WHERE id = ?").bind(id).run();
      return json({ ok: true, deleted: id }, 200, cors);
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(HTML_APP, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    return json({ error: "Not found" }, 404, cors);
  },
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

const HTML_APP = `<!doctype html>
<html lang="si">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>BodimHub LK</title>
  <style>
    body{font-family:system-ui,sans-serif;margin:0;background:#f4f6f5;color:#111}
    header{background:#0f766e;color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:center}
    .wrap{max-width:820px;margin:0 auto;padding:14px}
    .card{background:#fff;border-radius:12px;padding:14px;margin-bottom:12px;box-shadow:0 1px 4px rgba(0,0,0,.08)}
    .badge{display:inline-block;background:#f59e0b;color:#111;font-weight:700;padding:2px 8px;border-radius:999px;font-size:12px}
    .pill{display:inline-block;background:#e2e8f0;color:#111;padding:2px 8px;border-radius:999px;font-size:12px;margin-left:6px}
    input,select,textarea,button{width:100%;padding:10px;margin-top:6px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box}
    button{background:#0f766e;color:#fff;border:none;font-weight:700;cursor:pointer}
    button.sec{background:#334155}
    button.warn{background:#b91c1c}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .row-btns{display:flex;gap:8px;margin-top:8px}
    .err{color:#b91c1c;font-weight:700}
    .ok{color:#0f766e;font-weight:700}
  </style>
</head>
<body>
  <header>
    <strong>BodimHub LK</strong>
    <span>BOC: 95043888 (Rs. 100 Boost)</span>
  </header>
  <div class="wrap">
    <div class="card">
      <h3>දැන්වීමක් දාන්න</h3>
      <form id="postForm">
        <div class="grid">
          <select id="category">
            <option value="boarding">බෝඩිම්</option>
            <option value="student_goods">සිසු බඩු</option>
          </select>
          <input id="price" type="number" placeholder="මිල (Rs.)" required />
        </div>
        <input id="title" placeholder="මාතෘකාව" required />
        <div class="grid">
          <input id="district" placeholder="දිස්ත්‍රික්කය" required />
          <input id="city" placeholder="නගරය" required />
        </div>
        <input id="phone" placeholder="දුරකථන අංකය" required />
        <textarea id="description" rows="2" placeholder="විස්තරය"></textarea>
        <label style="display:flex;gap:8px;align-items:center;margin-top:8px">
          <input id="is_premium" type="checkbox" style="width:auto;margin:0" />
          Premium Boost (මුලින්ම පෙන්වන්න)
        </label>
        <button type="submit">Publish කරන්න</button>
      </form>
      <div id="msg" style="margin-top:8px"></div>
    </div>

    <div class="card">
      <div class="grid">
        <select id="filterCategory">
          <option value="all">සියලු වර්ග</option>
          <option value="boarding">බෝඩිම්</option>
          <option value="student_goods">සිසු බඩු</option>
        </select>
        <input id="q" placeholder="සොයන්න (නගරය, දිස්ත්‍රික්කය)..." />
      </div>
      <div class="row-btns">
        <button id="reloadBtn" type="button">Refresh</button>
        <button id="toggleAdmin" type="button" class="sec">Admin Panel</button>
      </div>
    </div>

    <div id="adminCard" class="card" style="display:none">
      <h3>Admin Controls</h3>
      <input id="adminKey" type="password" placeholder="ADMIN_KEY ඇතුළත් කරන්න" />
      <div class="row-btns">
        <button id="loadAllBtn" type="button">All Listings Load</button>
      </div>
      <div id="adminMsg" style="margin-top:8px"></div>
      <div id="adminList"></div>
    </div>

    <div id="list"></div>
  </div>
  <script>
    const listEl = document.getElementById("list");
    const msgEl = document.getElementById("msg");
    const adminCard = document.getElementById("adminCard");
    const adminListEl = document.getElementById("adminList");
    const adminMsgEl = document.getElementById("adminMsg");

    function esc(s) {
      return String(s || "").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
    }

    async function loadListings() {
      listEl.innerHTML = "<div class='card'>Load වෙමින් පවතී...</div>";
      const q = encodeURIComponent(document.getElementById("q").value.trim());
      const cat = encodeURIComponent(document.getElementById("filterCategory").value);
      const res = await fetch("/api/listings?category=" + cat + "&q=" + q);
      const data = await res.json();
      if (!res.ok) {
        listEl.innerHTML = "<div class='card err'>" + esc(data.error || "Load error") + "</div>";
        return;
      }
      const items = data.listings || [];
      if (!items.length) {
        listEl.innerHTML = "<div class='card'>දැන්වීම් නැත.</div>";
        return;
      }
      listEl.innerHTML = items.map(it => \`
        <div class="card">
          \${it.is_premium ? "<span class='badge'>PREMIUM TOP</span>" : ""}
          <span class="pill">\${it.category === "student_goods" ? "සිසු බඩු" : "බෝඩිම්"}</span>
          <h4 style="margin:6px 0">\${esc(it.title)}</h4>
          <div>\${esc(it.district)} • \${esc(it.city)} • <strong>Rs. \${Number(it.price).toLocaleString()}</strong></div>
          <p style="margin:6px 0">\${esc(it.description)}</p>
          <div>📞 \${esc(it.phone)}</div>
        </div>
      \`).join("");
    }

    document.getElementById("postForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      msgEl.textContent = "Publish වෙමින් පවතී...";
      const payload = {
        category: document.getElementById("category").value,
        price: Number(document.getElementById("price").value || 0),
        title: document.getElementById("title").value.trim(),
        district: document.getElementById("district").value.trim(),
        city: document.getElementById("city").value.trim(),
        phone: document.getElementById("phone").value.trim(),
        description: document.getElementById("description").value.trim(),
        is_premium: document.getElementById("is_premium").checked
      };
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        msgEl.innerHTML = "<span class='err'>" + esc(data.error || "Save failed") + "</span>";
        return;
      }
      msgEl.innerHTML = "<span class='ok'>Published! දැන් හැමෝටම පේනවා.</span>";
      e.target.reset();
      loadListings();
    });

    document.getElementById("toggleAdmin").addEventListener("click", () => {
      adminCard.style.display = adminCard.style.display === "none" ? "block" : "none";
    });

    document.getElementById("loadAllBtn").addEventListener("click", async () => {
      const key = document.getElementById("adminKey").value.trim();
      const res = await fetch("/api/listings?all=1", { headers: { "x-admin-key": key } });
      const data = await res.json();
      if (!res.ok) {
        adminMsgEl.innerHTML = "<span class='err'>" + esc(data.error || "Unauthorized") + "</span>";
        return;
      }
      adminMsgEl.innerHTML = "<span class='ok'>Loaded " + (data.listings || []).length + " items</span>";
      adminListEl.innerHTML = (data.listings || []).map(it => \`
        <div class="card">
          <strong>\${esc(it.title)}</strong> (\${esc(it.status)}) — Premium: \${it.is_premium ? "YES" : "NO"}
          <div class="row-btns">
            <button type="button" onclick="patchItem('\${it.id}', \${it.is_premium ? 0 : 1}, 'approved')">Toggle Premium</button>
            <button type="button" class="warn" onclick="deleteItem('\${it.id}')">Delete</button>
          </div>
        </div>
      \`).join("");
    });

    window.patchItem = async (id, isPremium, status) => {
      const key = document.getElementById("adminKey").value.trim();
      await fetch("/api/listings/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-admin-key": key },
        body: JSON.stringify({ is_premium: isPremium, status })
      });
      document.getElementById("loadAllBtn").click();
      loadListings();
    };

    window.deleteItem = async (id) => {
      const key = document.getElementById("adminKey").value.trim();
      await fetch("/api/listings/" + id, {
        method: "DELETE",
        headers: { "x-admin-key": key }
      });
      document.getElementById("loadAllBtn").click();
      loadListings();
    };

    document.getElementById("reloadBtn").addEventListener("click", loadListings);
    document.getElementById("filterCategory").addEventListener("change", loadListings);
    document.getElementById("q").addEventListener("input", loadListings);
    loadListings();
  </script>
</body>
</html>`;
