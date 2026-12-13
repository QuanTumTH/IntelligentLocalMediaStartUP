// ============================================================
// /api/equipment — อุปกรณ์  [ต้องล็อกอิน]
//   POST            : เพิ่มอุปกรณ์ (แนบรูป) — หัวหน้า=รออนุมัติ, ผู้บริหาร=อนุมัติทันที
//   PUT {action:approve} : ผู้บริหารอนุมัติอุปกรณ์ที่หัวหน้าเพิ่ม
//   PUT (แก้ไข)     : หัวหน้า/ผู้บริหาร
//   DELETE          : เฉพาะผู้บริหารเท่านั้น
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";

function isExec(u) { return u && (u.role === "executive" || u.role === "org_admin"); }
function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }

async function ensureCols(env) {
  const cols = { photo: "TEXT DEFAULT ''", approval: "TEXT DEFAULT 'approved'", added_by: "TEXT DEFAULT ''", org: "TEXT DEFAULT ''" };
  try {
    const info = await env.DB.prepare("PRAGMA table_info(equipment)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    for (const [c, ty] of Object.entries(cols)) {
      if (!have.has(c)) { try { await env.DB.prepare("ALTER TABLE equipment ADD COLUMN " + c + " " + ty).run(); } catch (e) {} }
    }
  } catch (e) {}
}
async function ensureNotif(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, recipient_email TEXT, recipient_role TEXT DEFAULT 'head', dept TEXT, type TEXT DEFAULT 'task_done', title TEXT, body TEXT, task_id INTEGER, is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))"
  ).run();
}
async function notifyExecs(env, title, body, org) {
  try {
    await ensureNotif(env);
    const recs = (await env.DB.prepare("SELECT email FROM users WHERE role IN ('executive','org_admin') AND org=?").bind(org || "").all()).results || [];
    for (const r of recs) {
      if (!r.email) continue;
      await env.DB.prepare("INSERT INTO notifications (recipient_email,recipient_role,type,title,body) VALUES (?,?,?,?,?)")
        .bind(r.email, "executive", "equipment", title, body).run();
    }
  } catch (e) {}
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const user = data.user || {};
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    await ensureCols(env);

    if (method === "GET") {
      const { results } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM equipment ORDER BY id").all()
        : await env.DB.prepare("SELECT * FROM equipment WHERE org=? ORDER BY id").bind(org).all();
      return jsonResponse(results || []);
    }

    if (method === "POST") {
      if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้าฝ่าย/ผู้บริหารเท่านั้นที่เพิ่มอุปกรณ์ได้" }, 403);
      const b = await request.json();
      if (!b.id || !b.name) return jsonResponse({ error: "ต้องระบุ รหัส และ ชื่ออุปกรณ์" }, 400);
      const approval = isExec(user) ? "approved" : "pending";
      const addedBy = user.name || user.email || "";
      await env.DB.prepare(
        "INSERT INTO equipment (id,name,category,status,due_date,photo,approval,added_by,org) VALUES (?,?,?,?,?,?,?,?,?)"
      ).bind(b.id, b.name, b.category || "", b.status || "Available", b.due_date || "-", b.photo || "", approval, addedBy, org).run();
      if (approval === "pending") {
        await notifyExecs(env, "📦 อุปกรณ์ใหม่รออนุมัติ", (addedBy || "หัวหน้าฝ่าย") + " เพิ่มอุปกรณ์ " + b.name + " (" + b.id + ") — รอผู้บริหารอนุมัติ", org);
      }
      return jsonResponse({ ok: true, approval });
    }

    if (method === "PUT") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      if (b.action === "approve") {
        if (!isExec(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะผู้บริหารเท่านั้นที่อนุมัติอุปกรณ์ได้" }, 403);
        await env.DB.prepare("UPDATE equipment SET approval='approved' WHERE id=? AND org LIKE ?").bind(b.id, mOrg).run();
        return jsonResponse({ ok: true, approval: "approved" });
      }
      if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "ไม่มีสิทธิ์แก้ไขอุปกรณ์" }, 403);
      await env.DB.prepare(
        "UPDATE equipment SET name=?,category=?,status=?,due_date=?,photo=COALESCE(?,photo) WHERE id=? AND org LIKE ?"
      ).bind(b.name, b.category, b.status, b.due_date || "-", (b.photo != null ? b.photo : null), b.id, mOrg).run();
      return jsonResponse({ ok: true });
    }

    if (method === "DELETE") {
      if (!isExec(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะผู้บริหารเท่านั้นที่ลบอุปกรณ์ได้" }, 403);
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "equipment", "id=? AND org LIKE ?", [b.id, mOrg], "name");
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
