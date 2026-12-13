// ============================================================
// /api/leave — คำขอลา (HR)  [ต้องล็อกอิน]
// GET ทั้งหมด | POST ยื่นคำขอ | PUT อนุมัติ/ปฏิเสธ (เฉพาะหัวหน้า/ผู้บริหาร) | DELETE
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";
let _orgReady = false;
async function ensureOrg(env) {
  if (_orgReady) return;
  try { const i = await env.DB.prepare("PRAGMA table_info(leave_requests)").all();
    const h = new Set((i.results || []).map((r) => r.name));
    if (!h.has("org")) { try { await env.DB.prepare("ALTER TABLE leave_requests ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    _orgReady = true;
  } catch (e) {}
}


function isManager(user) {
  return user && (user.role === "executive" || user.role === "head" || user.role === "org_admin");
}

async function resolveEmployee(env, user, org) {
  if (!user || !user.email) return null;
  const e = (user.email || "").toLowerCase();
  return await env.DB.prepare("SELECT id FROM employees WHERE (lower(user_email)=? OR lower(email)=?) AND org=? LIMIT 1").bind(e, e, org || "").first();
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const user = data.user;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    await ensureOrg(env);
    if (method === "GET") {
      if (!isManager(user) && data.org !== "b") {
        const emp = await resolveEmployee(env, user, org);
        if (!emp) return jsonResponse([]);
        const r = await env.DB.prepare("SELECT * FROM leave_requests WHERE emp_id=? AND org=? ORDER BY id DESC").bind(emp.id, org).all();
        return jsonResponse(r.results || []);
      }
      let list = (data.allOrg
        ? await env.DB.prepare("SELECT * FROM leave_requests ORDER BY id DESC").all()
        : await env.DB.prepare("SELECT * FROM leave_requests WHERE org=? ORDER BY id DESC").bind(org).all()).results || [];
      // หัวหน้าฝ่าย: เห็นเฉพาะคำขอลาของพนักงานในฝ่ายตัวเอง
      if (user.role === "head" && user.dept !== "hr" && !data.isSuper) {
        const de = (await env.DB.prepare("SELECT id FROM employees WHERE org=? AND dept=?").bind(org, user.dept || "").all()).results || [];
        const ids = new Set(de.map((e) => e.id));
        list = list.filter((l) => ids.has(l.emp_id));
      }
      return jsonResponse(list);
    }
    if (method === "POST") {
      const b = await request.json();
      if (!b.emp_id || !b.start_date || !b.end_date)
        return jsonResponse({ error: "ต้องระบุ พนักงาน, วันเริ่ม, วันสิ้นสุด" }, 400);
      if (b.start_date > b.end_date)
        return jsonResponse({ error: "วันเริ่มต้องไม่หลังวันสิ้นสุด" }, 400);
      // คำนวณจำนวนวัน (รวมวันเริ่มและวันสิ้นสุด)
      const days = b.days || (Math.round((new Date(b.end_date) - new Date(b.start_date)) / 86400000) + 1);
      await env.DB.prepare(
        `INSERT INTO leave_requests (emp_id,emp_name,leave_type,start_date,end_date,days,reason,status,org)
         VALUES (?,?,?,?,?,?,?, 'pending', ?)`
      ).bind(b.emp_id, b.emp_name || "", b.leave_type || "personal", b.start_date, b.end_date, days, b.reason || "", org).run();
      return jsonResponse({ ok: true });
    }
    if (method === "PUT") {
      // อนุมัติ/ปฏิเสธ — เฉพาะหัวหน้า/ผู้บริหาร
      if (!isManager(user) && !data.isSuper && data.org !== "b")
        return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้นที่อนุมัติ/ปฏิเสธได้" }, 403);
      const b = await request.json();
      if (!b.id || !b.status) return jsonResponse({ error: "ต้องระบุ id และ status" }, 400);
      if (!["approved", "rejected", "pending"].includes(b.status))
        return jsonResponse({ error: "สถานะไม่ถูกต้อง" }, 400);
      await env.DB.prepare("UPDATE leave_requests SET status=?, approver=? WHERE id=? AND org LIKE ?")
        .bind(b.status, user.name || user.email || "", b.id, mOrg).run();
      return jsonResponse({ ok: true });
    }
    if (method === "DELETE") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "leave_requests", "id=? AND org LIKE ?", [b.id, mOrg], "emp_name");
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
