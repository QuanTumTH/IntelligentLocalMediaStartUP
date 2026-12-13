// ============================================================
// /api/orgs — จัดการองค์กร (เฉพาะ super admin)
//   GET            : รายชื่อองค์กร (+ จำนวนผู้ใช้)
//   POST {code,name}: เพิ่มองค์กร (code = subdomain เช่น a/b/c/d)
//   PUT  {code,name}: แก้ชื่อ
//   DELETE {code}   : ลบองค์กร (ข้อมูลที่ผูก org นี้ยังอยู่ ต้องย้าย/ลบเอง)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS orgs (code TEXT PRIMARY KEY, name TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')))"
  ).run();
}

export async function onRequest(context) {
  const { request, env, data } = context;
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  if (!data.isSuper) return jsonResponse({ error: "เฉพาะผู้ดูแลระบบสูงสุด (super admin) เท่านั้น" }, 403);
  const method = request.method;
  try {
    await ensureTable(env);
    if (method === "GET") {
      const rows = (await env.DB.prepare("SELECT * FROM orgs ORDER BY code").all()).results || [];
      // นับผู้ใช้ต่อองค์กร
      let counts = [];
      try { counts = (await env.DB.prepare("SELECT org, COUNT(*) AS n FROM users GROUP BY org").all()).results || []; } catch (e) {}
      const map = {}; counts.forEach((c) => { map[c.org || ""] = c.n; });
      return jsonResponse(rows.map((r) => ({ ...r, users: map[r.code] || 0 })));
    }
    if (method === "POST") {
      const b = await request.json();

      // ── ย้าย/รวมข้อมูลข้ามองค์กร: เปลี่ยน org=from → org=to ทุกตาราง ──
      if (b.action === "remap") {
        const from = (b.from || "").trim().toLowerCase();
        const to = (b.to || "").trim().toLowerCase();
        if (from === to) return jsonResponse({ error: "รหัสต้นทางและปลายทางต้องต่างกัน" }, 400);
        const tables = ["users","tasks","equipment","bookings","campaigns","social_posts","employees","leave_requests","attendance","content_analysis","documents","maintenance"];
        const moved = {};
        for (const t of tables) {
          try {
            const r = await env.DB.prepare("UPDATE " + t + " SET org=? WHERE org=?").bind(to, from).run();
            const n = (r.meta && r.meta.changes) || 0; if (n) moved[t] = n;
          } catch (e) { /* ตารางอาจยังไม่มี/ไม่มีคอลัมน์ org */ }
        }
        return jsonResponse({ ok: true, from, to, moved });
      }

      const code = (b.code || "").trim().toLowerCase();
      if (!code) return jsonResponse({ error: "ต้องระบุรหัสองค์กร (subdomain)" }, 400);
      await env.DB.prepare("INSERT OR REPLACE INTO orgs (code,name) VALUES (?,?)").bind(code, b.name || code).run();
      return jsonResponse({ ok: true, code });
    }
    if (method === "PUT") {
      const b = await request.json();
      if (!b.code) return jsonResponse({ error: "ต้องระบุ code" }, 400);
      await env.DB.prepare("UPDATE orgs SET name=? WHERE code=?").bind(b.name || "", b.code).run();
      return jsonResponse({ ok: true });
    }
    if (method === "DELETE") {
      const b = await request.json();
      if (!b.code) return jsonResponse({ error: "ต้องระบุ code" }, 400);
      await env.DB.prepare("DELETE FROM orgs WHERE code=?").bind(b.code).run();
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
