// ============================================================
// /api/vp-values — Value Propositions ขององค์กร (ใช้เป็นโจทย์ให้ AI ประเมิน VP Score)
//   GET    : อ่านค่าขององค์กรปัจจุบัน (ทุกคนในองค์กรอ่านได้)
//   PUT    : บันทึก/แก้ไข  [เฉพาะผู้บริหารสูงสุด / ผู้บริหารองค์กร / ผู้ดูแลระบบ]
//   DELETE : ล้างค่า        [สิทธิ์เดียวกับ PUT]
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS org_settings (org TEXT PRIMARY KEY, vp_values TEXT, updated_at TEXT, updated_by TEXT)"
  ).run();
}

function canEdit(data) {
  const u = (data && data.user) || {};
  return !!(data.isSuper || u.role === "executive" || u.role === "org_admin");
}

export async function onRequest(context) {
  const { request, env, data } = context;
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  const org = data.org || "__base__";
  const method = request.method;

  try {
    await ensureTable(env);

    if (method === "GET") {
      const r = await env.DB.prepare("SELECT * FROM org_settings WHERE org=?").bind(org).first();
      return jsonResponse({
        values: (r && r.vp_values) || "",
        updated_at: (r && r.updated_at) || "",
        updated_by: (r && r.updated_by) || "",
        can_edit: canEdit(data),
      });
    }

    if (method === "PUT") {
      if (!canEdit(data))
        return jsonResponse({ error: "เฉพาะผู้บริหารและผู้ดูแลระบบเท่านั้นที่แก้ไข Value Propositions ได้" }, 403);
      const b = await request.json();
      const text = String(b.values || "").slice(0, 8000);
      const who = (data.user && (data.user.name || data.user.email)) || "";
      const now = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
      await env.DB.prepare(
        "INSERT INTO org_settings (org,vp_values,updated_at,updated_by) VALUES (?,?,?,?) " +
        "ON CONFLICT(org) DO UPDATE SET vp_values=excluded.vp_values, updated_at=excluded.updated_at, updated_by=excluded.updated_by"
      ).bind(org, text, now, who).run();
      return jsonResponse({ ok: true, values: text, updated_at: now, updated_by: who, can_edit: true });
    }

    if (method === "DELETE") {
      if (!canEdit(data))
        return jsonResponse({ error: "เฉพาะผู้บริหารและผู้ดูแลระบบเท่านั้นที่ลบ Value Propositions ได้" }, 403);
      await env.DB.prepare("DELETE FROM org_settings WHERE org=?").bind(org).run();
      return jsonResponse({ ok: true, values: "", can_edit: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
