// ============================================================
// /api/tasks — งาน (Kanban)  [ต้องล็อกอิน — ผ่าน middleware]
// GET ทั้งหมด | POST เพิ่ม | PUT แก้ไข/ย้าย | DELETE ลบ
// สิทธิ์ย้าย/แก้:
//   - executive : ทุกงาน
//   - head      : เฉพาะงานในแผนกของตน
//   - staff     : เฉพาะงานที่ตนเป็นเจ้าของ (assignee) และเปลี่ยนได้แค่ "สถานะ"
// เมื่อย้ายงานเป็น "done" จะแจ้งเตือนหัวหน้าฝ่ายของงานนั้น
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";
let _orgReady = false;
async function ensureOrg(env) {
  if (_orgReady) return;
  try { const i = await env.DB.prepare("PRAGMA table_info(tasks)").all();
    const h = new Set((i.results || []).map((r) => r.name));
    if (!h.has("org")) { try { await env.DB.prepare("ALTER TABLE tasks ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    if (!h.has("created_at")) { try { await env.DB.prepare("ALTER TABLE tasks ADD COLUMN created_at TEXT").run(); } catch (e) {} }
    if (!h.has("updated_at")) { try { await env.DB.prepare("ALTER TABLE tasks ADD COLUMN updated_at TEXT").run(); } catch (e) {} }
    if (!h.has("done_at")) { try { await env.DB.prepare("ALTER TABLE tasks ADD COLUMN done_at TEXT").run(); } catch (e) {} }
    _orgReady = true;
  } catch (e) {}
}


function isExec(u) { return u && (u.role === "executive" || u.role === "org_admin"); }
function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }
function norm(x) { return String(x || "").trim().toLowerCase(); }

async function resolveEmployee(env, user) {
  if (!user || !user.email) return null;
  const e = (user.email || "").toLowerCase();
  return await env.DB.prepare(
    "SELECT id,name FROM employees WHERE lower(user_email)=? OR lower(email)=? LIMIT 1"
  ).bind(e, e).first();
}

async function ensureNotif(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, recipient_email TEXT, recipient_role TEXT DEFAULT 'head', dept TEXT, type TEXT DEFAULT 'task_done', title TEXT, body TEXT, task_id INTEGER, is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))"
  ).run();
}

// แจ้งเตือนหัวหน้าฝ่ายเมื่องานเสร็จ (ถ้าไม่มีหัวหน้าฝ่าย → แจ้งผู้บริหารแทน)
async function notifyTaskDone(env, task, byName, org) {
  try {
    await ensureNotif(env);
    // แจ้งทั้งหัวหน้าฝ่ายของงานนั้น + ผู้บริหารองค์กร/ผู้บริหารสูงสุด ในองค์กรเดียวกันเสมอ (กันซ้ำด้วยอีเมล)
    const heads = (await env.DB.prepare("SELECT email,name,role FROM users WHERE role='head' AND dept=? AND org=?").bind(task.dept, org || "").all()).results || [];
    const execs = (await env.DB.prepare("SELECT email,name,role FROM users WHERE role IN ('executive','org_admin') AND org=?").bind(org || "").all()).results || [];
    const seen = new Set();
    const recips = [];
    for (const r of [...heads, ...execs]) {
      const e = (r.email || "").toLowerCase();
      if (!e || seen.has(e)) continue;
      seen.add(e); recips.push(r);
    }
    const title = "✅ งานเสร็จสิ้น: " + (task.title || "");
    const body = 'งาน “' + (task.title || "") + '” (แผนก ' + (task.dept || "-") + ') ถูกย้ายเป็น “เสร็จสิ้น” โดย ' + (byName || "-");
    for (const r of recips) {
      await env.DB.prepare(
        "INSERT INTO notifications (recipient_email,recipient_role,dept,type,title,body,task_id) VALUES (?,?,?,?,?,?,?)"
      ).bind(r.email, r.role || "manager", task.dept || "", "task_done", title, body, task.id).run();
    }
  } catch (e) { /* แจ้งเตือนล้มเหลวไม่ควรทำให้การย้ายงานพัง */ }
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
      const { results } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM tasks ORDER BY id DESC").all()
        : await env.DB.prepare("SELECT * FROM tasks WHERE org=? ORDER BY id DESC").bind(org).all();
      return jsonResponse(results || []);
    }

    if (method === "POST") {
      // สร้างงานใหม่ — หัวหน้า/ผู้บริหาร | องค์กร Freelance (b) ทุกคนสร้างได้
      if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้างาน/ผู้บริหารเท่านั้นที่เพิ่มงานได้" }, 403);
      const b = await request.json();
      if (!b.title) return jsonResponse({ error: "ต้องระบุชื่องาน (title)" }, 400);
      const nowTh = "datetime('now','+7 hours')";
      const r = await env.DB.prepare(
        "INSERT INTO tasks (title,dept,assignee,due_date,status,org,created_at,updated_at) VALUES (?,?,?,?,?,?," + nowTh + "," + nowTh + ")"
      ).bind(b.title, b.dept || "creative", b.assignee || "", b.due_date || "", b.status || "brief", org).run();
      return jsonResponse({ ok: true, id: r.meta.last_row_id });
    }

    if (method === "PUT") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      const existing = await env.DB.prepare("SELECT * FROM tasks WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      if (!existing) return jsonResponse({ error: "ไม่พบงานนี้" }, 404);

      const emp = await resolveEmployee(env, user);
      const myName = (emp && emp.name) || user.name || "";
      const isOwner = norm(existing.assignee) && (norm(existing.assignee) === norm(myName) || norm(existing.assignee) === norm(user.name));
      const isDeptHead = user.role === "head" && user.dept && norm(user.dept) === norm(existing.dept);
      const canFullEdit = data.isSuper || isExec(user) || isDeptHead || (data.org === "b");   // แก้ได้ทุกฟิลด์ (Freelance = ทุกคน)
      const canMove = canFullEdit || isOwner;            // อย่างน้อยย้ายสถานะได้

      if (!canMove) return jsonResponse({ error: "คุณไม่มีสิทธิ์ย้าย/แก้ไขงานนี้ (เฉพาะเจ้าของงาน หัวหน้าฝ่าย หรือผู้บริหาร)" }, 403);

      let title, dept, assignee, due, status;
      if (canFullEdit) {
        title = b.title != null ? b.title : existing.title;
        dept = b.dept != null ? b.dept : existing.dept;
        assignee = b.assignee != null ? b.assignee : existing.assignee;
        due = b.due_date != null ? b.due_date : existing.due_date;
        status = b.status != null ? b.status : existing.status;
      } else {
        // เจ้าของงาน (staff): เปลี่ยนได้เฉพาะสถานะ ฟิลด์อื่นคงเดิม
        title = existing.title; dept = existing.dept; assignee = existing.assignee; due = existing.due_date;
        status = b.status != null ? b.status : existing.status;
      }

      const movedToDone = norm(status) === "done" && norm(existing.status) !== "done";
      const doneExpr = movedToDone ? ", done_at=datetime('now','+7 hours')" : "";
      await env.DB.prepare(
        "UPDATE tasks SET title=?,dept=?,assignee=?,due_date=?,status=?,updated_at=datetime('now','+7 hours')" + doneExpr + " WHERE id=? AND org LIKE ?"
      ).bind(title, dept, assignee, due, status, b.id, mOrg).run();

      // แจ้งเตือนหัวหน้าฝ่ายเมื่อเพิ่งเปลี่ยนเป็น done
      if (norm(status) === "done" && norm(existing.status) !== "done") {
        await notifyTaskDone(env, { id: b.id, title, dept }, myName || user.name || user.email, existing.org || org);
      }
      return jsonResponse({ ok: true });
    }

    if (method === "DELETE") {
      // ลบงาน — เฉพาะหัวหน้า/ผู้บริหาร
      if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "ไม่มีสิทธิ์ลบ (เฉพาะหัวหน้า/ผู้บริหาร)" }, 403);
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "tasks", "id=? AND org LIKE ?", [b.id, mOrg], "title");
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
