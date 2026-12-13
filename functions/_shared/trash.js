// ============================================================
// _shared/trash.js — ระบบถังขยะ (soft-delete)
//   แนวคิด: ก่อนลบแถวจริง ให้ "ก็อปทั้งแถวเป็น JSON" เก็บไว้ในตาราง trash ก่อน
//   แล้วค่อยลบออกจากตารางเดิม → กู้คืนได้ทีหลัง โดยไม่ต้องแก้ SELECT เดิมทั้งหมด
//   ถ้า archive ล้มเหลว จะ throw ก่อนถึงคำสั่งลบ → ข้อมูลไม่หาย (endpoint จะคืน error ให้ลองใหม่)
// ============================================================

// ตารางที่อนุญาตให้กู้คืนได้ (กันการยัด table แปลกปลอมตอน restore)
export const TRASH_TABLES = [
  "content_analysis", "tasks", "attendance", "documents", "employees",
  "leave_requests", "equipment", "bookings", "campaigns", "social_posts", "maintenance",
];

export async function ensureTrashTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS trash (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, src_table TEXT, src_id TEXT, org TEXT, " +
    "label TEXT, data_json TEXT, deleted_by TEXT, " +
    "deleted_at TEXT DEFAULT (datetime('now','+7 hours')))"
  ).run();
}

// soft-delete: ก็อปแถวที่ตรงเงื่อนไขเข้า trash ก่อน แล้วค่อยลบจริง
//   env, data(context.data), table, whereSql (เช่น "id=? AND org LIKE ?"), binds([...]), labelField(ชื่อคอลัมน์ไว้โชว์)
//   คืนจำนวนแถวที่ย้ายเข้าถังขยะ
export async function softDelete(env, data, table, whereSql, binds, labelField) {
  await ensureTrashTable(env);
  const rows = (await env.DB.prepare("SELECT * FROM " + table + " WHERE " + whereSql).bind(...binds).all()).results || [];
  const by = (data && data.user && (data.user.name || data.user.email)) || "";
  for (const r of rows) {
    const label = (labelField && r[labelField] != null) ? String(r[labelField]) : "";
    await env.DB.prepare(
      "INSERT INTO trash (src_table, src_id, org, label, data_json, deleted_by) VALUES (?,?,?,?,?,?)"
    ).bind(table, String(r.id != null ? r.id : ""), r.org || "", label.slice(0, 200), JSON.stringify(r), by).run();
  }
  await env.DB.prepare("DELETE FROM " + table + " WHERE " + whereSql).bind(...binds).run();
  return rows.length;
}
