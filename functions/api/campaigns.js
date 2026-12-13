// ============================================================
// /api/campaigns — แคมเปญ/โครงการ  [ต้องล็อกอิน]
// GET (รวมยอดวิวต่อแพลตฟอร์ม) | POST | PUT | DELETE
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";
let _orgReady = false;
async function ensureOrg(env) {
  if (_orgReady) return;
  try { const i = await env.DB.prepare("PRAGMA table_info(campaigns)").all();
    const h = new Set((i.results || []).map((r) => r.name));
    if (!h.has("org")) { try { await env.DB.prepare("ALTER TABLE campaigns ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    _orgReady = true;
  } catch (e) {}
}


function canDelete(user) {
  return user && (user.role === "executive" || user.role === "head" || user.role === "org_admin");
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    await ensureOrg(env);
    if (method === "GET") {
      const { results: campaigns } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM campaigns").all()
        : await env.DB.prepare("SELECT * FROM campaigns WHERE org=?").bind(org).all();
      const { results: posts } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM social_posts").all()
        : await env.DB.prepare("SELECT * FROM social_posts WHERE org=?").bind(org).all();
      // แนบยอดวิวรวมต่อแคมเปญ
      const list = (campaigns || []).map((c) => {
        const cp = (posts || []).filter((p) => p.project === c.id);
        const views = cp.reduce((s, p) => s + (p.views || 0), 0);
        const byPlatform = {};
        cp.forEach((p) => { byPlatform[p.platform] = (byPlatform[p.platform] || 0) + (p.views || 0); });
        return { ...c, total_views: views, by_platform: byPlatform };
      });
      return jsonResponse(list);
    }
    if (method === "POST") {
      const b = await request.json();
      if (!b.id || !b.name) return jsonResponse({ error: "ต้องระบุ id และ name" }, 400);
      await env.DB.prepare(
        "INSERT INTO campaigns (id,name,prod_cost,sent_pos,sent_neu,sent_neg,top_comment,org) VALUES (?,?,?,?,?,?,?,?)"
      ).bind(b.id, b.name, b.prod_cost || 0, b.sent_pos || 0, b.sent_neu || 0, b.sent_neg || 0, b.top_comment || "", org).run();
      return jsonResponse({ ok: true });
    }
    if (method === "PUT") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await env.DB.prepare(
        "UPDATE campaigns SET name=?,prod_cost=?,sent_pos=?,sent_neu=?,sent_neg=?,top_comment=? WHERE id=? AND org LIKE ?"
      ).bind(b.name, b.prod_cost, b.sent_pos, b.sent_neu, b.sent_neg, b.top_comment, b.id, mOrg).run();
      return jsonResponse({ ok: true });
    }
    if (method === "DELETE") {
      if (!canDelete(data.user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "ไม่มีสิทธิ์ลบ (เฉพาะหัวหน้า/ผู้บริหาร)" }, 403);
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "campaigns", "id=? AND org LIKE ?", [b.id, mOrg], "name");
      await softDelete(env, data, "social_posts", "project=? AND org LIKE ?", [b.id, mOrg], "caption");
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
