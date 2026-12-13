// ============================================================
// /api/trash — ถังขยะ (ดูรายการที่ลบ / กู้คืน / ลบถาวร)
//   สิทธิ์: ผู้บริหารสูงสุด(super) / ผู้บริหารองค์กร(org_admin) / ผู้บริหาร(executive)
//   GET            → รายการในถังขยะ (super=ทุกองค์กร, อื่นๆ=เฉพาะองค์กรตน)
//   POST {id}      → กู้คืน (นำแถวกลับตารางเดิม แล้วลบออกจากถังขยะ)
//   DELETE {id}    → ลบถาวร (เอาออกจากถังขยะ)  | DELETE {purge:true} → ล้างถังขยะทั้งหมด(ในขอบเขต)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { ensureTrashTable, TRASH_TABLES } from "../_shared/trash.js";

function canManage(data) {
  const u = data.user || {};
  return !!(data.isSuper || u.role === "executive" || u.role === "org_admin");
}

export async function onRequest(context) {
  const { request, env, data } = context;
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  if (!canManage(data)) return jsonResponse({ error: "เฉพาะผู้บริหารเท่านั้น" }, 403);
  const method = request.method;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;   // super = ทุกองค์กร

  try {
    await ensureTrashTable(env);

    if (method === "GET") {
      const rows = (await env.DB.prepare(
        "SELECT id, src_table, src_id, org, label, deleted_by, deleted_at FROM trash WHERE org LIKE ? ORDER BY id DESC LIMIT 1000"
      ).bind(mOrg).all()).results || [];
      return jsonResponse(rows);
    }

    if (method === "POST") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      const t = await env.DB.prepare("SELECT * FROM trash WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      if (!t) return jsonResponse({ error: "ไม่พบรายการในถังขยะ" }, 404);
      if (!TRASH_TABLES.includes(t.src_table)) return jsonResponse({ error: "ตารางไม่ถูกต้อง" }, 400);
      let row;
      try { row = JSON.parse(t.data_json); } catch (e) { return jsonResponse({ error: "ข้อมูลเสียหาย กู้คืนไม่ได้" }, 500); }
      const cols = Object.keys(row);
      const ph = cols.map(() => "?").join(",");
      await env.DB.prepare(
        "INSERT OR IGNORE INTO " + t.src_table + " (" + cols.join(",") + ") VALUES (" + ph + ")"
      ).bind(...cols.map((c) => row[c])).run();
      await env.DB.prepare("DELETE FROM trash WHERE id=?").bind(t.id).run();
      return jsonResponse({ ok: true, restored: t.src_table });
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (b.purge) {
        await env.DB.prepare("DELETE FROM trash WHERE org LIKE ?").bind(mOrg).run();
        return jsonResponse({ ok: true, purged: true });
      }
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await env.DB.prepare("DELETE FROM trash WHERE id=? AND org LIKE ?").bind(b.id, mOrg).run();
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
