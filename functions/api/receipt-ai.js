// ============================================================
// /api/receipt-ai — อ่านใบเสร็จด้วย AI (Gemini Vision)  [ต้องล็อกอิน — ทุก user]
//   POST { image: dataURL } → คืน {vendor,date,total,category,items,note}
//   คีย์ Gemini เก็บเป็น secret (GEMINI_API_KEY)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
// อ่าน JSON จาก AI แบบทนทาน (กันโค้ดฟองน้ำ/ตัดขาดกลางคัน)
function parseLenient(text) {
  let t = String(text || "").replace(/```json|```/g, "").trim();
  try { return JSON.parse(t); } catch (e) {}
  const last = t.lastIndexOf("}");
  if (last > 0) { try { return JSON.parse(t.slice(0, last + 1)); } catch (e) {} }
  throw new Error("อ่านผลจาก AI ไม่สำเร็จ (ผลลัพธ์ไม่สมบูรณ์) — กรุณาลองใหม่อีกครั้ง");
}


const CATEGORIES = [
  "ค่าอาหารและเครื่องดื่ม", "ค่าเดินทาง/ค่าน้ำมัน", "ค่าที่พัก",
  "ค่าอุปกรณ์/เครื่องมือถ่ายทำ", "ค่าวัสดุสิ้นเปลือง", "ค่าเช่าสถานที่/อุปกรณ์",
  "ค่าสาธารณูปโภค (น้ำ/ไฟ/อินเทอร์เน็ต)", "ค่าจ้างทีมงาน/ฟรีแลนซ์", "ค่าโฆษณา/การตลาด",
  "ค่าซ่อมบำรุง", "ค่าใช้จ่ายสำนักงาน", "ค่าอบรม/สัมมนา", "ค่ารับรอง/ต้อนรับลูกค้า",
  "ภาษี/ค่าธรรมเนียม", "อื่นๆ",
];

// ค้นหาโมเดล Gemini ที่ใช้ได้จริงจากคีย์ (auto — กันชื่อรุ่นล้าสมัย) + แคชไว้
let _cachedModel = null;
async function pickGeminiModel(key) {
  if (_cachedModel) return _cachedModel;
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(key));
    if (!r.ok) return null;
    const j = await r.json();
    const names = (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => (m.name || "").replace(/^models\//, ""));
    const bad = /image|tts|audio|embedding|imagen|veo|lyria|robotics|computer-use|deep-research|antigravity|aqa|thinking|native-audio/i;
    const flash = names.filter((n) => /flash/i.test(n) && !bad.test(n));
    const pick =
      flash.find((n) => /flash-lite$/i.test(n)) ||
      flash.find((n) => /flash-latest$/i.test(n)) ||
      flash.find((n) => /2\.5-flash$/i.test(n)) ||
      flash.find((n) => /flash$/i.test(n)) ||
      flash[0] ||
      names.find((n) => !bad.test(n)) ||
      null;
    if (pick) _cachedModel = pick;
    return pick;
  } catch (e) { return null; }
}

async function callGeminiVision(base64, mime, env) {
  const key = (env.GEMINI_API_KEY || "").trim();
  if (!key) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY");
  const auto = await pickGeminiModel(key);
  const models = [...new Set([
    env.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-2.0-flash-lite", "gemini-flash-lite-latest",
    auto, "gemini-2.0-flash", "gemini-2.5-flash",
  ].filter(Boolean))];
  const prompt = `คุณเป็นผู้ช่วยบัญชีขององค์กรสื่อไทย อ่านข้อมูลจากภาพใบเสร็จ/บิลนี้ แล้วตอบกลับเป็น JSON เท่านั้น (ห้ามมีข้อความอื่น):
{
  "vendor": "<ชื่อร้าน/ผู้ขาย ถ้าอ่านไม่ได้ให้เว้นว่าง>",
  "date": "<วันที่ในรูปแบบ YYYY-MM-DD ถ้าระบุได้ ไม่งั้นเว้นว่าง>",
  "total": <ยอดเงินรวมสุทธิเป็นตัวเลขเท่านั้น ไม่มีคอมมา>,
  "category": "<เลือกหมวดที่เหมาะสมที่สุด 1 หมวดจากรายการนี้: ${CATEGORIES.join(" | ")}>",
  "items": "<สรุปรายการสินค้า/บริการโดยย่อ>",
  "note": "<หมายเหตุสั้น ๆ ถ้ามี>"
}`;
  const variants = [
    { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 1024, thinkingConfig: { thinkingBudget: 0 } },
    { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 1024 },
    { temperature: 0.2, maxOutputTokens: 1024 },
  ];
  let sawQuota = false, lastErr = "";
  for (const model of models) {
    for (const gc of variants) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const init = {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime || "image/jpeg", data: base64 } }] }],
          generationConfig: gc,
        }),
      };
      let res;
      try { res = await fetch(url, init); }
      catch (e) { lastErr = "เชื่อมต่อ Google ไม่สำเร็จ: " + e.message; continue; }
      if (res.status === 429) {
        sawQuota = true;
        await new Promise((r) => setTimeout(r, 1500));
        try { res = await fetch(url, init); } catch (e) { continue; }
      }
      if (res.ok) {
        const dataR = await res.json();
        const cand = dataR && dataR.candidates && dataR.candidates[0];
        const text = cand && cand.content && cand.content.parts && cand.content.parts.map((x) => x.text || "").join("");
        if (!text) { lastErr = model + ": ไม่มีข้อความตอบกลับ (finishReason=" + ((cand && cand.finishReason) || "-") + ")"; continue; }
        _cachedModel = model;
        return parseLenient(text);
      }
      const t = await res.text();
      let msg = t;
      try { const j = JSON.parse(t); msg = (j.error && (j.error.message || j.error.status)) || t; } catch (e) {}
      lastErr = model + " → " + res.status + ": " + String(msg).replace(/\s+/g, " ").slice(0, 300);
      if (res.status === 429) { sawQuota = true; break; }
      if (res.status === 404) break;
      if (res.status === 400) continue;
      if (res.status === 403) throw new Error("Google ปฏิเสธคีย์ (403): " + String(msg).slice(0, 250) + " — ตรวจว่าเปิดใช้ Generative Language API และคีย์ไม่ถูกจำกัด");
      break;
    }
  }
  if (sawQuota) {
    const spendCap = /spending cap|spend cap|monthly spending/i.test(lastErr);
    const freeTier = /free_tier|free tier|FreeTier/i.test(lastErr);
    throw new Error("เรียก Gemini ไม่สำเร็จ (429)" +
      (spendCap
        ? " — โปรเจกต์ชนเพดานค่าใช้จ่ายรายเดือน (spending cap) ให้ไปเพิ่ม/ปลดเพดานที่ https://ai.studio/spend แล้วลองใหม่"
        : freeTier
        ? " — คีย์นี้ยังถูกนับเป็นโควตาฟรี แปลว่าคีย์ไม่ได้อยู่ในโปรเจกต์ที่เปิด billing ให้สร้าง API key ใหม่จากโปรเจกต์ที่มี billing"
        : " — โควตาเต็ม รอสักครู่แล้วลองใหม่") +
      " | รายละเอียด: " + lastErr);
  }
  throw new Error("เรียก Gemini ไม่สำเร็จ — " + (lastErr || "ไม่ทราบสาเหตุ"));
}

// บันทึกการใช้งาน AI (สำหรับสรุปการใช้ต่อองค์กร) — ไม่ให้ล้มถ้าบันทึกไม่ได้
async function logAiUsage(env, data, type, detail) {
  try {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, org TEXT, type TEXT, detail TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now','+7 hours')))").run();
    await env.DB.prepare("INSERT INTO ai_usage (org,type,detail,created_by) VALUES (?,?,?,?)")
      .bind((data && data.org) || "", type, String(detail || "").slice(0, 300), (data && data.user && (data.user.name || data.user.email)) || "").run();
  } catch (e) {}
}

export async function onRequest(context) {
  const { request, env, data } = context;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  if (!env.GEMINI_API_KEY)
    return jsonResponse({ error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY — กรอกข้อมูลเองได้เลย", no_ai: true }, 503);
  try {
    const b = await request.json();
    let img = b.image || "";
    let mime = "image/jpeg";
    if (img.startsWith("data:")) {
      const semi = img.indexOf(";");
      if (semi > 5) mime = img.slice(5, semi);
    }
    const ci = img.indexOf("base64,");
    if (ci >= 0) img = img.slice(ci + 7);
    img = img.replace(/\s/g, ""); // กันช่องว่าง/ขึ้นบรรทัดในข้อมูลรูป
    if (!img) return jsonResponse({ error: "ไม่พบภาพใบเสร็จ" }, 400);
    const result = await callGeminiVision(img, mime, env);
    // normalize
    result.total = Number(String(result.total).replace(/[^0-9.]/g, "")) || 0;
    if (!CATEGORIES.includes(result.category)) result.category = "อื่นๆ";
    if (env.DB) await logAiUsage(env, data, "receipt", result.vendor || result.category || "อ่านใบเสร็จ");
    return jsonResponse({ ok: true, result });
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
