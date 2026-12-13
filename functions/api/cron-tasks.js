// ปิดใช้งาน — ระบบแจ้งเตือนงานครบกำหนดทำงานอัตโนมัติใน /api/notifications แล้ว (ไม่ต้องใช้ตัวตั้งเวลาภายนอก)
import { jsonResponse } from "../_shared/auth.js";
export async function onRequest() {
  return jsonResponse({ error: "endpoint นี้ถูกปิด — ระบบแจ้งเตือนงานครบกำหนดทำงานอัตโนมัติแล้ว" }, 410);
}
