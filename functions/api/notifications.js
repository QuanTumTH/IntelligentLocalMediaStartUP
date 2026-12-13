// ============================================================
// /api/notifications — แจ้งเตือน (ของผู้ใช้ปัจจุบัน)  [ต้องล็อกอิน]
//   GET            : รายการแจ้งเตือนของฉัน + ตรวจงานครบกำหนด + เตือนจ่ายเงินเดือน (อัตโนมัติ)
//   PUT {id}/{all} : ทำเครื่องหมายอ่านแล้ว
//   DELETE {id}/{clearRead} : ลบ / ลบข้อความที่อ่านแล้วทั้งหมด
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, recipient_email TEXT, recipient_role TEXT DEFAULT 'head', dept TEXT, type TEXT DEFAULT 'task_done', title TEXT, body TEXT, task_id INTEGER, is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))"
  ).run();
}

function bkkNow() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), day: d.getUTCDay() };
}
async function dueSent(env, email, type) {
  const r = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM notifications WHERE lower(recipient_email)=? AND type=? AND created_at >= datetime('now','-18 hours')"
  ).bind((email || "").toLowerCase(), type).first();
  return r && r.n > 0;
}

// แจ้งเตือนงานครบกำหนดวันนี้ที่ยังไม่เสร็จ — 9:00 หัวหน้าฝ่าย | 12:00 ผู้บริหาร (กันซ้ำ 18 ชม.)
async function runDueNotifications(env, org) {
  const { date, hour } = bkkNow();
  if (hour < 9) return;
  const tasks = (await env.DB.prepare(
    "SELECT * FROM tasks WHERE due_date=? AND org=? AND (status IS NULL OR status != 'done')"
  ).bind(date, org || "").all()).results || [];
  if (!tasks.length) return;

  const byDept = {};
  tasks.forEach((t) => { (byDept[t.dept] = byDept[t.dept] || []).push(t); });
  for (const dept of Object.keys(byDept)) {
    const heads = (await env.DB.prepare("SELECT email FROM users WHERE role='head' AND dept=? AND org=?").bind(dept, org || "").all()).results || [];
    const list = byDept[dept];
    const body = "มีงานครบกำหนดส่งวันนี้ที่ยังไม่เสร็จ " + list.length + " งาน (แผนก " + dept + "): " +
      list.map((t) => "“" + t.title + "”" + (t.assignee ? " — " + t.assignee : "")).join(", ");
    for (const h of heads) {
      if (!h.email || await dueSent(env, h.email, "due_head")) continue;
      await env.DB.prepare("INSERT INTO notifications (recipient_email,recipient_role,dept,type,title,body) VALUES (?,?,?,?,?,?)")
        .bind(h.email, "head", dept, "due_head", "⏰ งานครบกำหนดวันนี้ (" + list.length + ")", body).run();
    }
  }

  if (hour >= 12) {
    const execs = (await env.DB.prepare("SELECT email FROM users WHERE role IN ('executive','org_admin') AND org=?").bind(org || "").all()).results || [];
    const body = "มีงานครบกำหนดส่งวันนี้ที่ยังไม่เสร็จรวม " + tasks.length + " งาน: " +
      tasks.map((t) => "“" + t.title + "” (" + t.dept + ")").join(", ");
    for (const ex of execs) {
      if (!ex.email || await dueSent(env, ex.email, "due_exec")) continue;
      await env.DB.prepare("INSERT INTO notifications (recipient_email,recipient_role,type,title,body) VALUES (?,?,?,?,?)")
        .bind(ex.email, "executive", "due_exec", "⏰ สรุปงานครบกำหนดวันนี้ (" + tasks.length + ")", body).run();
    }
  }
}

// เตือนเตรียมจ่ายเงินเดือน — ทุกวันพฤหัสบดี ตั้งแต่ 9:00 น. → หัวหน้าฝ่ายการเงิน + ผู้บริหาร (กันซ้ำ 18 ชม.)
async function runPayrollReminder(env, org) {
  const { hour, day } = bkkNow();
  if (day !== 4 || hour < 9) return;   // 4 = วันพฤหัสบดี
  let emps = [];
  try { emps = (await env.DB.prepare("SELECT salary FROM employees WHERE org=? AND (status='active' OR status IS NULL OR status='')").bind(org || "").all()).results || []; } catch (e) {}
  const n = emps.length;
  const total = emps.reduce((a, e) => a + (Number(e.salary) || 0), 0);
  const recips = (await env.DB.prepare(
    "SELECT email FROM users WHERE org=? AND (role IN ('executive','org_admin') OR (role='head' AND dept='finance'))"
  ).bind(org || "").all()).results || [];
  const body = "วันนี้วันพฤหัสบดี — เตรียมจ่ายเงินเดือนพนักงานทุกคน (" + n + " คน · ยอดรวมโดยประมาณ " + total.toLocaleString() + " บาท) ไปที่เมนู การเงิน → จ่ายเงินเดือน";
  for (const r of recips) {
    if (!r.email || await dueSent(env, r.email, "payroll")) continue;
    await env.DB.prepare("INSERT INTO notifications (recipient_email,recipient_role,type,title,body) VALUES (?,?,?,?,?)")
      .bind(r.email, "finance", "payroll", "🗓️ เตรียมจ่ายเงินเดือนพนักงาน", body).run();
  }
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const user = data.user;
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  const email = (user && user.email || "").toLowerCase();

  try {
    await ensureTable(env);

    if (method === "GET") {
      try { await runDueNotifications(env, data.org || ""); } catch (e) { /* ไม่ให้ล้มทั้งการดึงแจ้งเตือน */ }
      try { await runPayrollReminder(env, data.org || ""); } catch (e) {}
      const r = await env.DB.prepare(
        "SELECT * FROM notifications WHERE lower(recipient_email)=? ORDER BY id DESC LIMIT 50"
      ).bind(email).all();
      return jsonResponse(r.results || []);
    }

    if (method === "PUT") {
      const b = await request.json();
      if (b.all) {
        await env.DB.prepare("UPDATE notifications SET is_read=1 WHERE lower(recipient_email)=?").bind(email).run();
        return jsonResponse({ ok: true });
      }
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await env.DB.prepare("UPDATE notifications SET is_read=1 WHERE id=? AND lower(recipient_email)=?").bind(b.id, email).run();
      return jsonResponse({ ok: true });
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (b.clearRead) {   // ลบข้อความที่อ่านแล้วทั้งหมดของผู้ใช้
        await env.DB.prepare("DELETE FROM notifications WHERE lower(recipient_email)=? AND is_read=1").bind(email).run();
        return jsonResponse({ ok: true });
      }
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await env.DB.prepare("DELETE FROM notifications WHERE id=? AND lower(recipient_email)=?").bind(b.id, email).run();
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
