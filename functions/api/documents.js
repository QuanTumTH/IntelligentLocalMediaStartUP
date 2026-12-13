// ============================================================
// /api/documents — เอกสารการเงิน (Finance) + การตลาด (Marketing)
//   ตารางเดียวยืดหยุ่น ครอบคลุมทุกประเภทเอกสาร (สร้างอัตโนมัติ)
//   GET ?module=finance|marketing  : รายการเอกสาร
//   POST   : สร้างเอกสารใหม่ (ออกเลขที่อัตโนมัติ) — เฉพาะหัวหน้า/ผู้บริหาร
//   PUT    : แก้ไข/เปลี่ยนสถานะ — เฉพาะหัวหน้า/ผู้บริหาร
//   DELETE : ลบ — เฉพาะหัวหน้า/ผู้บริหาร
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";

function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }

async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT, module TEXT, doc_type TEXT, title TEXT DEFAULT '', party TEXT DEFAULT '', amount REAL DEFAULT 0, doc_date TEXT DEFAULT '', due_date TEXT DEFAULT '', status TEXT DEFAULT 'draft', detail TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')))"
  ).run();
  // เพิ่มคอลัมน์รายการสินค้า (items JSON) + VAT + meta + ภาพใบเสร็จ อัตโนมัติ ถ้ายังไม่มี
  try {
    const info = await env.DB.prepare("PRAGMA table_info(documents)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    const need = { items: "TEXT DEFAULT ''", vat: "INTEGER DEFAULT 0", meta: "TEXT DEFAULT ''", receipt: "TEXT DEFAULT ''", org: "TEXT DEFAULT ''" };
    for (const [c, ty] of Object.entries(need)) {
      if (!have.has(c)) { try { await env.DB.prepare("ALTER TABLE documents ADD COLUMN " + c + " " + ty).run(); } catch (e) {} }
    }
  } catch (e) {}
}

// คำนวณยอดรวมจากรายการ (+VAT 7% ถ้าเปิด) — ถ้าไม่มีรายการใช้ amount ที่ส่งมา
function computeAmount(b) {
  let items = [];
  try { items = typeof b.items === "string" ? JSON.parse(b.items || "[]") : (b.items || []); } catch (e) { items = []; }
  if (Array.isArray(items) && items.length) {
    const sub = items.reduce((s, it) => s + (Number(it.q) || 0) * (Number(it.p) || 0), 0);
    const total = (Number(b.vat) ? sub * 1.07 : sub);
    return Math.round(total * 100) / 100;
  }
  return Number(b.amount) || 0;
}
function itemsStr(b) {
  if (typeof b.items === "string") return b.items;
  try { return JSON.stringify(b.items || []); } catch (e) { return ""; }
}
function metaStr(b) {
  if (typeof b.meta === "string") return b.meta;
  try { return JSON.stringify(b.meta || {}); } catch (e) { return ""; }
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  const url = new URL(request.url);

  try {
    await ensureTable(env);

    if (method === "GET") {
      const mod = url.searchParams.get("module");
      let rows;
      if (mod) {
        rows = data.allOrg
          ? (await env.DB.prepare("SELECT * FROM documents WHERE module=? ORDER BY id DESC").bind(mod).all()).results
          : (await env.DB.prepare("SELECT * FROM documents WHERE module=? AND org=? ORDER BY id DESC").bind(mod, org).all()).results;
      } else {
        rows = data.allOrg
          ? (await env.DB.prepare("SELECT * FROM documents ORDER BY id DESC").all()).results
          : (await env.DB.prepare("SELECT * FROM documents WHERE org=? ORDER BY id DESC").bind(org).all()).results;
      }
      return jsonResponse(rows || []);
    }

    if (!isManager(data.user) && !data.isSuper && data.org !== "b")
      return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้นที่จัดการเอกสารได้" }, 403);

    if (method === "POST") {
      const b = await request.json();
      if (!b.module || !b.doc_type) return jsonResponse({ error: "ต้องระบุ module และ doc_type" }, 400);
      const prefix = (b.prefix || "DOC").toUpperCase();
      const cnt = await env.DB.prepare("SELECT COUNT(*) AS n FROM documents WHERE doc_type=? AND org=?").bind(b.doc_type, org).first();
      const doc_no = prefix + "-" + String((cnt ? cnt.n : 0) + 1).padStart(4, "0");
      const ins = await env.DB.prepare(
        "INSERT INTO documents (doc_no,module,doc_type,title,party,amount,doc_date,due_date,status,detail,created_by,items,vat,meta,receipt,org) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
      ).bind(
        doc_no, b.module, b.doc_type, b.title || "", b.party || "", computeAmount(b),
        b.doc_date || "", b.due_date || "", b.status || "draft", b.detail || "",
        (data.user && (data.user.name || data.user.email)) || "", itemsStr(b), Number(b.vat) ? 1 : 0, metaStr(b), b.receipt || "", org
      ).run();
      return jsonResponse({ ok: true, id: ins.meta.last_row_id, doc_no });
    }

    if (method === "PUT") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      // อนุมัติ/แก้ไข/ปฏิเสธ: เฉพาะผู้บริหาร หรือหัวหน้าฝ่ายของโมดูลนั้น (เช่น หัวหน้าการเงินจัดการเอกสารการเงิน)
      const cur = await env.DB.prepare("SELECT module FROM documents WHERE id=? AND org LIKE ?").bind(b.id, mOrg).first();
      const mod = (cur && cur.module) || b.module;
      const u = data.user || {};
      const okScope = data.isSuper || u.role === "executive" || u.role === "org_admin" || (u.role === "head" && u.dept === mod) || data.org === "b";
      if (!okScope) return jsonResponse({ error: "เฉพาะผู้บริหารหรือหัวหน้าฝ่ายของโมดูลนี้เท่านั้นที่จัดการเอกสารได้" }, 403);
      await env.DB.prepare(
        "UPDATE documents SET title=?,party=?,amount=?,doc_date=?,due_date=?,status=?,detail=?,items=?,vat=?,meta=?,receipt=COALESCE(?,receipt) WHERE id=? AND org LIKE ?"
      ).bind(b.title || "", b.party || "", computeAmount(b), b.doc_date || "", b.due_date || "", b.status || "draft", b.detail || "", itemsStr(b), Number(b.vat) ? 1 : 0, metaStr(b), (b.receipt != null ? b.receipt : null), b.id, mOrg).run();
      return jsonResponse({ ok: true });
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "documents", "id=? AND org LIKE ?", [b.id, mOrg], "title");
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
