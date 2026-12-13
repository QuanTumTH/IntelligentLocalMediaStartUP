// ============================================================
// /api/maintenance — แจ้งซ่อม/ซ่อมบำรุงอุปกรณ์  [ต้องล็อกอิน]
//   POST                 : แจ้งซ่อม (ทุก user + หัวหน้า) → status=reported + แจ้งผู้บริหาร/หัวหน้า
//   PUT {id,action}      : approve/reject (เฉพาะผู้บริหาร) | receive/complete (หัวหน้า+ผู้บริหาร)
//   DELETE {id}          : ลบ (หัวหน้า+ผู้บริหาร)
// ขั้นตอน: reported → approved → in_repair(รับเข้า) → done ; หรือ rejected
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";

function isExec(u) { return u && (u.role === "executive" || u.role === "org_admin"); }
function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }

async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS maintenance (id INTEGER PRIMARY KEY AUTOINCREMENT, equipment_id TEXT, equipment_name TEXT, reporter TEXT, issue TEXT DEFAULT '', status TEXT DEFAULT 'reported', approver TEXT DEFAULT '', receiver TEXT DEFAULT '', reject_reason TEXT DEFAULT '', cost REAL DEFAULT 0, note TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT '', org TEXT DEFAULT '')"
  ).run();
  try { const info = await env.DB.prepare("PRAGMA table_info(maintenance)").all(); const have = new Set((info.results || []).map((r) => r.name)); if (!have.has("org")) { try { await env.DB.prepare("ALTER TABLE maintenance ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} } } catch (e) {}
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
      await env.DB.prepare("INSERT INTO notifications (recipient_email,recipient_role,type,title,body) VALUES (?,?,?,?,?)")
        .bind(r.email, "manager", "maintenance", title, body).run();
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
    await ensureTable(env);

    if (method === "GET") {
      const { results } = data.allOrg
        ? await env.DB.prepare("SELECT * FROM maintenance ORDER BY id DESC").all()
        : await env.DB.prepare("SELECT * FROM maintenance WHERE org=? ORDER BY id DESC").bind(org).all();
      return jsonResponse(results || []);
    }

    if (method === "POST") {
      const b = await request.json();
      if (!b.equipment_id || !b.issue) return jsonResponse({ error: "ต้องระบุอุปกรณ์และอาการเสีย" }, 400);
      const eq = await env.DB.prepare("SELECT name FROM equipment WHERE id=? AND org=?").bind(b.equipment_id, org).first();
      const reporter = user.name || user.email || "";
      const r = await env.DB.prepare(
        "INSERT INTO maintenance (equipment_id,equipment_name,reporter,issue,status,org) VALUES (?,?,?,?, 'reported', ?)"
      ).bind(b.equipment_id, (eq && eq.name) || b.equipment_id, reporter, b.issue, org).run();
      await notifyManagers(env, "🔧 มีการแจ้งซ่อมอุปกรณ์",
        (reporter || "พนักงาน") + " แจ้งซ่อม " + ((eq && eq.name) || b.equipment_id) + ": " + b.issue + " — รอผู้บริหารอนุมัติ", org);
      return jsonResponse({ ok: true, id: r.meta.last_row_id, status: "reported" });
    }

    if (method === "PUT") {
      const b = await request.json();
      if (!b.id || !b.action) return jsonResponse({ error: "ต้องระบุ id และ action" }, 400);
      const m = await env.DB.prepare("SELECT * FROM maintenance WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      if (!m) return jsonResponse({ error: "ไม่พบรายการแจ้งซ่อม" }, 404);
      const who = user.name || user.email || "";
      const now = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");

      if (b.action === "approve" || b.action === "reject") {
        if (!isExec(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะผู้บริหารเท่านั้นที่อนุมัติซ่อมบำรุงได้" }, 403);
        if (b.action === "approve") {
          await env.DB.prepare("UPDATE maintenance SET status='approved', approver=?, reject_reason='', updated_at=? WHERE id=? AND org LIKE ?").bind(who, now, b.id, mOrg).run();
          return jsonResponse({ ok: true, status: "approved" });
        }
        await env.DB.prepare("UPDATE maintenance SET status='rejected', approver=?, reject_reason=?, updated_at=? WHERE id=? AND org LIKE ?").bind(who, b.reason || "", now, b.id, mOrg).run();
        return jsonResponse({ ok: true, status: "rejected" });
      }

      if (b.action === "receive") {
        if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้น" }, 403);
        await env.DB.prepare("UPDATE maintenance SET status='in_repair', receiver=?, updated_at=? WHERE id=? AND org LIKE ?").bind(who, now, b.id, mOrg).run();
        await env.DB.prepare("UPDATE equipment SET status='Maintenance', due_date='-' WHERE id=? AND org LIKE ?").bind(m.equipment_id, mOrg).run();
        return jsonResponse({ ok: true, status: "in_repair" });
      }
      if (b.action === "complete") {
        if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้น" }, 403);
        const cost = Number(b.cost) || 0;
        await env.DB.prepare("UPDATE maintenance SET status='done', cost=?, note=?, updated_at=? WHERE id=? AND org LIKE ?")
          .bind(cost, b.note || "", now, b.id, mOrg).run();
        await env.DB.prepare("UPDATE equipment SET status='Available', due_date='-' WHERE id=? AND org LIKE ?").bind(m.equipment_id, mOrg).run();
        // บันทึกค่าซ่อมเป็นค่าใช้จ่ายในหน้าการเงินขององค์กรนั้น (ครั้งเดียว ตอนปิดงาน)
        if (cost > 0 && m.status !== "done") {
          const dOrg = m.org || org;
          const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
          const eqName = m.equipment_name || m.equipment_id || "";
          try {
            await env.DB.prepare("CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT, module TEXT, doc_type TEXT, title TEXT DEFAULT '', party TEXT DEFAULT '', amount REAL DEFAULT 0, doc_date TEXT DEFAULT '', due_date TEXT DEFAULT '', status TEXT DEFAULT 'draft', detail TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')), items TEXT DEFAULT '', vat INTEGER DEFAULT 0, meta TEXT DEFAULT '', receipt TEXT DEFAULT '', org TEXT DEFAULT '')").run();
            const cnt = await env.DB.prepare("SELECT COUNT(*) AS n FROM documents WHERE doc_type='expense_claim' AND org=?").bind(dOrg).first();
            const doc_no = "EX-" + String((cnt ? cnt.n : 0) + 1).padStart(4, "0");
            await env.DB.prepare(
              "INSERT INTO documents (doc_no,module,doc_type,title,party,amount,doc_date,status,detail,created_by,org) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
            ).bind(doc_no, "finance", "expense_claim", "ค่าซ่อมบำรุงอุปกรณ์ — " + eqName, "งานซ่อมบำรุง", cost, today, "approved", (b.note || m.issue || ""), who, dOrg).run();
          } catch (e) {}
        }
        return jsonResponse({ ok: true, status: "done" });
      }
      return jsonResponse({ error: "action ไม่ถูกต้อง" }, 400);
    }

    if (method === "DELETE") {
      if (!isManager(user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้น" }, 403);
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "maintenance", "id=? AND org LIKE ?", [b.id, mOrg], "equipment_name");
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
