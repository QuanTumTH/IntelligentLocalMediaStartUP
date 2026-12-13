// ============================================================
// /api/social-posts — ยอดวิวต่อแพลตฟอร์ม  [ต้องล็อกอิน]
// GET | POST (เพิ่ม/อัปเดตยอดวิวของ project+platform)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
let _orgReady = false;
async function ensureOrg(env) {
  if (_orgReady) return;
  try { const i = await env.DB.prepare("PRAGMA table_info(social_posts)").all();
    const h = new Set((i.results || []).map((r) => r.name));
    if (!h.has("org")) { try { await env.DB.prepare("ALTER TABLE social_posts ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    _orgReady = true;
  } catch (e) {}
}


export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const org = data.org || "";
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    await ensureOrg(env);
    if (method === "GET") {
      const { results } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM social_posts ORDER BY id").all()
        : await env.DB.prepare("SELECT * FROM social_posts WHERE org=? ORDER BY id").bind(org).all();
      return jsonResponse(results || []);
    }
    if (method === "POST") {
      const b = await request.json();
      if (!b.project || !b.platform) return jsonResponse({ error: "ต้องระบุ project และ platform" }, 400);
      const existing = await env.DB.prepare(
        "SELECT id FROM social_posts WHERE project=? AND platform=? AND org=?"
      ).bind(b.project, b.platform, org).first();
      if (existing) {
        await env.DB.prepare("UPDATE social_posts SET views=? WHERE id=?")
          .bind(b.views || 0, existing.id).run();
      } else {
        await env.DB.prepare("INSERT INTO social_posts (project,platform,views,org) VALUES (?,?,?,?)")
          .bind(b.project, b.platform, b.views || 0, org).run();
      }
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
