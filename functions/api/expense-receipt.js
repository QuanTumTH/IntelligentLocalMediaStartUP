// ============================================================
// /api/expense-receipt — บันทึกค่าใช้จ่ายจากใบเสร็จ  [ต้องล็อกอิน — ทุก user]
//   POST { category, amount, party, doc_date, note, receipt(dataURL) }
//        → สร้างเอกสาร expense_claim สถานะ pending เข้าตาราง documents
// แยกจาก /api/documents (ที่จำกัดเฉพาะหัวหน้า) เพื่อให้พนักงานทุกคนส่งใบเสร็จได้
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

async function ensureCols(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT, module TEXT, doc_type TEXT, title TEXT DEFAULT '', party TEXT DEFAULT '', amount REAL DEFAULT 0, doc_date TEXT DEFAULT '', due_date TEXT DEFAULT '', status TEXT DEFAULT 'draft', detail TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')))"
  ).run();
  try {
    const info = await env.DB.prepare("PRAGMA table_info(documents)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    const need = { items: "TEXT DEFAULT ''", vat: "INTEGER DEFAULT 0", meta: "TEXT DEFAULT ''", receipt: "TEXT DEFAULT ''", org: "TEXT DEFAULT ''" };
    for (const [c, ty] of Object.entries(need)) {
      if (!have.has(c)) { try { await env.DB.prepare("ALTER TABLE documents ADD COLUMN " + c + " " + ty).run(); } catch (e) {} }
    }
  } catch (e) {}
}

export async function onRequest(context) {
  const { request, env, data } = context;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  if (!data.user) return jsonResponse({ error: "unauthorized" }, 401);
  const org = data.org || "";
  try {
    await ensureCols(env);
    const b = await request.json();
    const amount = Number(b.amount) || 0;
    if (amount <= 0) return jsonResponse({ error: "กรุณาระบุจำนวนเงิน" }, 400);
    const category = b.category || "อื่นๆ";
    const title = b.note ? (category + " — " + b.note) : category;

    const cnt = await env.DB.prepare("SELECT COUNT(*) AS n FROM documents WHERE doc_type='expense_claim' AND org=?").bind(org).first();
    const doc_no = "EX-" + String((cnt ? cnt.n : 0) + 1).padStart(4, "0");
    const items = JSON.stringify([{ d: b.note || category, q: 1, p: amount }]);
    const meta = JSON.stringify({ category, by: (data.user.name || data.user.email || "") });

    const ins = await env.DB.prepare(
      "INSERT INTO documents (doc_no,module,doc_type,title,party,amount,doc_date,due_date,status,detail,created_by,items,vat,meta,receipt,org) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    ).bind(
      doc_no, "finance", "expense_claim", title, b.party || "", amount,
      b.doc_date || "", "", "pending", b.note || "", (data.user.name || data.user.email || ""),
      items, 0, meta, b.receipt || "", org
    ).run();
    return jsonResponse({ ok: true, id: ins.meta.last_row_id, doc_no });
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
