// ============================================================
// /api/employees — พนักงาน (HR)  [ต้องล็อกอิน]
// GET | POST | PUT | DELETE (พร้อมลบข้อมูลเชื่อมโยง)
// รูปโปรไฟล์: PUT {action:"photo"} — พนักงานทุกคนอัปโหลดรูปของตัวเองได้
// แก้ข้อมูลพนักงาน: ฝ่ายบุคคล (HR) + ผู้บริหาร | หัวหน้าฝ่ายอื่น/พนักงาน = แก้ได้แค่รูป
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";

function isManager(user) { return user && (user.role === "executive" || user.role === "head" || user.role === "org_admin"); }
function maskSensitive(row) { const { salary, bank_account, ssn, ...safe } = row; return safe; }

// ตรวจว่า id นี้มีอยู่แล้วหรือไม่ (ทั้งตาราง เพราะ PRIMARY KEY เป็น global ทุกองค์กร)
async function empIdTaken(env, id) {
  const row = await env.DB.prepare("SELECT 1 FROM employees WHERE id=? LIMIT 1").bind(id).first();
  return !!row;
}

// คำนวณรหัสพนักงานถัดไป EMP-NNN แบบไม่ซ้ำทั้งระบบ (ทุกองค์กรใช้ id ร่วมกัน = ต้อง unique ทั้งตาราง)
async function nextEmpId(env) {
  const { results } = await env.DB.prepare("SELECT id FROM employees WHERE id LIKE 'EMP-%'").all();
  let max = 0;
  for (const r of results || []) {
    const n = parseInt(String(r.id).replace(/^EMP-/i, ""), 10);
    if (!isNaN(n) && n > max) max = n;
  }
  let n = max + 1;
  let id = "EMP-" + String(n).padStart(3, "0");
  while (await empIdTaken(env, id)) { n++; id = "EMP-" + String(n).padStart(3, "0"); }
  return id;
}

async function ensureCols(env) {
  try {
    const info = await env.DB.prepare("PRAGMA table_info(employees)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    if (!have.has("photo")) { try { await env.DB.prepare("ALTER TABLE employees ADD COLUMN photo TEXT DEFAULT ''").run(); } catch (e) {} }
    if (!have.has("org")) { try { await env.DB.prepare("ALTER TABLE employees ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    if (!have.has("depts")) { try { await env.DB.prepare("ALTER TABLE employees ADD COLUMN depts TEXT DEFAULT ''").run(); } catch (e) {} }
  } catch (e) {}
}
async function resolveEmployee(env, user, org) {
  if (!user || !user.email) return null;
  const e = (user.email || "").toLowerCase();
  return await env.DB.prepare("SELECT id,name FROM employees WHERE (lower(user_email)=? OR lower(email)=?) AND org=? LIMIT 1").bind(e, e, org || "").first();
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const user = data.user;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    if (method === "GET") {
      const { results } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM employees ORDER BY id").all()
        : await env.DB.prepare("SELECT * FROM employees WHERE org=? ORDER BY id").bind(org).all();
      const rows = results || [];
      // หัวหน้าฝ่าย (ยกเว้น HR/การเงิน): เห็นเฉพาะพนักงานในฝ่ายของตัวเอง
      if (user && user.role === "head" && user.dept !== "hr" && user.dept !== "finance" && !data.isSuper) {
        return jsonResponse(rows.filter((r) => (r.dept || "") === (user.dept || "")));
      }
      return jsonResponse((isManager(user) || data.isSuper || data.org === "b" || (user && user.dept === "hr")) ? rows : rows.map(maskSensitive));
    }

    const b = await request.json();

    // อัปโหลดรูปโปรไฟล์ของตัวเอง — อนุญาตทุกคน (ก่อนด่านสิทธิ์)
    if (method === "PUT" && b.action === "photo") {
      await ensureCols(env);
      let targetId = b.id;
      if (!isManager(user)) {
        const self = await resolveEmployee(env, user, org);
        if (!self) return jsonResponse({ error: "บัญชีนี้ยังไม่ผูกกับข้อมูลพนักงาน — ให้ HR ตั้งค่าอีเมลบัญชีก่อน" }, 400);
        targetId = self.id; // พนักงานแก้ได้เฉพาะรูปของตัวเอง
      }
      if (!targetId) return jsonResponse({ error: "ต้องระบุพนักงาน" }, 400);
      await env.DB.prepare("UPDATE employees SET photo=? WHERE id=? AND org LIKE ?").bind(b.photo || "", targetId, mOrg).run();
      return jsonResponse({ ok: true });
    }

    // เจ้าของการ์ดแก้ข้อมูลของตัวเองได้ทุกฟิลด์ (self-service) — สำหรับ PUT เท่านั้น
    let selfEdit = false;
    if (method === "PUT" && b.id && !(data.isSuper || (user && (user.role === "executive" || user.role === "org_admin" || user.dept === "hr")))) {
      const self = await resolveEmployee(env, user, org);
      if (self && String(self.id) === String(b.id)) selfEdit = true;
    }
    // แก้ไขข้อมูลพนักงาน: ฝ่ายบุคคล (HR) + ผู้บริหารองค์กร/สูงสุด + super | หรือเจ้าของแก้การ์ดตัวเอง
    if (!selfEdit && data.org !== "b" && !(data.isSuper || (user && (user.role === "executive" || user.role === "org_admin" || user.dept === "hr"))))
      return jsonResponse({ error: "ไม่มีสิทธิ์แก้ไขข้อมูลพนักงาน (เฉพาะฝ่ายบุคคล/ผู้บริหาร หรือแก้การ์ดของตัวเอง)" }, 403);

    if (method === "POST") {
      if (!b.name) return jsonResponse({ error: "ต้องระบุ ชื่อ" }, 400);
      await ensureCols(env);
      let id = (b.id || "").trim();
      if (!id || await empIdTaken(env, id)) {
        id = await nextEmpId(env);
      }
      await env.DB.prepare(
        `INSERT INTO employees (id,name,position,dept,depts,employment_type,status,start_date,email,phone,salary,bank_account,ssn,emergency,skills,leave_quota,user_email,photo,org)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(
        id, b.name, b.position || "", b.dept || "creative", b.depts || "", b.employment_type || "full-time",
        b.status || "active", b.start_date || "", b.email || "", b.phone || "",
        Number(b.salary) || 0, b.bank_account || "", b.ssn || "", b.emergency || "",
        b.skills || "", Number(b.leave_quota) || 10, b.user_email || "", b.photo || "", org
      ).run();
      return jsonResponse({ ok: true, id });
    }

    if (method === "PUT") {
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await ensureCols(env);
      await env.DB.prepare(
        `UPDATE employees SET name=?,position=?,dept=?,depts=?,employment_type=?,status=?,start_date=?,email=?,phone=?,salary=?,bank_account=?,ssn=?,emergency=?,skills=?,leave_quota=?,user_email=?,photo=COALESCE(?,photo) WHERE id=? AND org LIKE ?`
      ).bind(
        b.name, b.position, b.dept, b.depts || "", b.employment_type, b.status, b.start_date, b.email, b.phone,
        Number(b.salary) || 0, b.bank_account || "", b.ssn || "", b.emergency || "",
        b.skills || "", Number(b.leave_quota) || 10, b.user_email || "", (b.photo != null ? b.photo : null), b.id, mOrg
      ).run();
      return jsonResponse({ ok: true });
    }

    if (method === "DELETE") {
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      const emp = await env.DB.prepare("SELECT id,name,user_email FROM employees WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      if (!emp) return jsonResponse({ error: "ไม่พบพนักงานนี้" }, 404);
      const cleaned = { attendance: 0, leave: 0, tasks: 0, notifications: 0 };
      // soft-delete: ก็อปเข้าถังขยะก่อนลบ (กู้คืนได้)
      try { cleaned.attendance = await softDelete(env, data, "attendance", "emp_id=?", [emp.id], "emp_name"); } catch (e) {}
      try { cleaned.leave = await softDelete(env, data, "leave_requests", "emp_id=?", [emp.id], "emp_name"); } catch (e) {}
      if (emp.name) { try { const r = await env.DB.prepare("UPDATE tasks SET assignee='' WHERE assignee=?").bind(emp.name).run(); cleaned.tasks = (r.meta && r.meta.changes) || 0; } catch (e) {} }
      if (emp.user_email) { try { const r = await env.DB.prepare("DELETE FROM notifications WHERE lower(recipient_email)=?").bind((emp.user_email || "").toLowerCase()).run(); cleaned.notifications = (r.meta && r.meta.changes) || 0; } catch (e) {} }
      await softDelete(env, data, "employees", "id=? AND org LIKE ?", [b.id, mOrg], "name");
      return jsonResponse({ ok: true, cleaned });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
