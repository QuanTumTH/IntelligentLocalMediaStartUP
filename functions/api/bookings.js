// ============================================================
// /api/bookings — การจองอุปกรณ์ (ต้องอนุมัติก่อน)  [ต้องล็อกอิน]
//   GET               : รายการจอง
//   POST              : ผู้ใช้ยื่นคำขอจอง (status=pending) + แจ้งหัวหน้า/ผู้บริหาร
//   PUT {id,action}   : approve/reject (เฉพาะหัวหน้า/ผู้บริหาร) — reject ใส่เหตุผล
//   DELETE {id}       : คืน/ยกเลิกการจอง (เจ้าของหรือหัวหน้า/ผู้บริหาร)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";

function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }

async function ensureCols(env) {
  const cols = { status: "TEXT DEFAULT 'pending'", reject_reason: "TEXT DEFAULT ''", approver: "TEXT DEFAULT ''", org: "TEXT DEFAULT ''" };
  try {
    const info = await env.DB.prepare("PRAGMA table_info(bookings)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    for (const [c, ty] of Object.entries(cols)) {
      if (!have.has(c)) { try { await env.DB.prepare("ALTER TABLE bookings ADD COLUMN " + c + " " + ty).run(); } catch (e) {} }
    }
  } catch (e) {}
}

async function ensureNotif(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, recipient_email TEXT, recipient_role TEXT DEFAULT 'head', dept TEXT, type TEXT DEFAULT 'task_done', title TEXT, body TEXT, task_id INTEGER, is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))"
  ).run();
}
async function notifyManagers(env, title, body, org) {
  try {
    await ensureNotif(env);
    const recs = (await env.DB.prepare("SELECT email FROM users WHERE role IN ('head','executive','org_admin') AND org=?").bind(org || "").all()).results || [];
    for (const r of recs) {
      if (!r.email) continue;
      await env.DB.prepare(
        "INSERT INTO notifications (recipient_email,recipient_role,type,title,body) VALUES (?,?,?,?,?)"
      ).bind(r.email, "manager", "booking", title, body).run();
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
        ? await env.DB.prepare("SELECT * FROM bookings ORDER BY id DESC").all()
        : await env.DB.prepare("SELECT * FROM bookings WHERE org=? ORDER BY id DESC").bind(org).all();
      return jsonResponse(results || []);
    }

    if (method === "POST") {
      const b = await request.json();
      if (!b.equipment_id || !b.start_date || !b.end_date)
        return jsonResponse({ error: "ต้องระบุ equipment_id, start_date, end_date" }, 400);
      if (b.start_date > b.end_date)
        return jsonResponse({ error: "วันเริ่มต้องไม่หลังวันสิ้นสุด" }, 400);

      // ตรวจการจองชนกัน (ไม่นับที่ถูกปฏิเสธ)
      const clash = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM bookings WHERE equipment_id=? AND org=? AND (status IS NULL OR status!='rejected') AND NOT (end_date < ? OR start_date > ?)"
      ).bind(b.equipment_id, org, b.start_date, b.end_date).first();
      if (clash && clash.n > 0)
        return jsonResponse({ error: "อุปกรณ์ถูกจอง/มีคำขอในช่วงวันดังกล่าวแล้ว" }, 409);

      const uname = user.name || user.email || "";
      const r = await env.DB.prepare(
        "INSERT INTO bookings (equipment_id,booking_user,start_date,end_date,status,org) VALUES (?,?,?,?, 'pending', ?)"
      ).bind(b.equipment_id, b.booking_user || uname, b.start_date, b.end_date, org).run();

      const eq = await env.DB.prepare("SELECT name FROM equipment WHERE id=? AND org=?").bind(b.equipment_id, org).first();
      await notifyManagers(env,
        "📷 คำขอจองอุปกรณ์ใหม่",
        (uname || "พนักงาน") + " ขอจอง " + (eq ? eq.name : b.equipment_id) + " (" + b.start_date + " → " + b.end_date + ") — รออนุมัติ", org);

      return jsonResponse({ ok: true, id: r.meta.last_row_id, status: "pending" });
    }

    if (method === "PUT") {
      if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้นที่อนุมัติได้" }, 403);
      const b = await request.json();
      if (!b.id || !b.action) return jsonResponse({ error: "ต้องระบุ id และ action" }, 400);
      const bk = await env.DB.prepare("SELECT * FROM bookings WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      if (!bk) return jsonResponse({ error: "ไม่พบการจองนี้" }, 404);
      const approver = user.name || user.email || "";

      if (b.action === "approve") {
        await env.DB.prepare("UPDATE bookings SET status='approved', approver=?, reject_reason='' WHERE id=? AND org LIKE ?").bind(approver, b.id, mOrg).run();
        await env.DB.prepare("UPDATE equipment SET status='In-Use', due_date=? WHERE id=? AND org LIKE ?").bind(bk.end_date, bk.equipment_id, mOrg).run();
        return jsonResponse({ ok: true, status: "approved" });
      }
      if (b.action === "reject") {
        await env.DB.prepare("UPDATE bookings SET status='rejected', approver=?, reject_reason=? WHERE id=? AND org LIKE ?")
          .bind(approver, b.reason || "", b.id, mOrg).run();
        return jsonResponse({ ok: true, status: "rejected" });
      }
      return jsonResponse({ error: "action ไม่ถูกต้อง" }, 400);
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      const row = await env.DB.prepare("SELECT * FROM bookings WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      // เจ้าของยกเลิกได้เฉพาะของตน (ที่ยังไม่อนุมัติ) — หัวหน้า/ผู้บริหารคืน/ยกเลิกได้ทุกอัน
      if (row && !isManager(user) && data.org !== "b") {
        const mine = (row.booking_user || "").toLowerCase() === (user.name || user.email || "").toLowerCase();
        if (!mine) return jsonResponse({ error: "ยกเลิกได้เฉพาะการจองของตนเอง" }, 403);
      }
      await softDelete(env, data, "bookings", "id=? AND org LIKE ?", [b.id, mOrg], "equipment_name");
      if (row) {
        const remain = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM bookings WHERE equipment_id=? AND status='approved' AND org LIKE ?"
        ).bind(row.equipment_id, mOrg).first();
        if (!remain || remain.n === 0)
          await env.DB.prepare("UPDATE equipment SET status='Available', due_date='-' WHERE id=? AND org LIKE ?").bind(row.equipment_id, mOrg).run();
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
