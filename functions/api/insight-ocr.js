// ============================================================
// /api/insight-ocr — อ่านสถิติจากภาพ Insights ด้วย AI (Gemini Vision) [ต้องล็อกอิน]
//   POST { image: dataURL } → คืน metrics {reach,impressions,views,likes,comments,shares,saves,watch_time,ctr}
//   ใช้แก้ปัญหาว่า Reach/Impressions/Saves/CTR เป็นข้อมูลส่วนตัว ดึงจาก URL ไม่ได้
//   ผู้ใช้แคปหน้า Insights/Studio ของโพสต์ → AI อ่านตัวเลขให้อัตโนมัติ
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

function parseLenient(text) {
  let t = String(text || "").replace(/```json|```/g, "").trim();
  try { return JSON.parse(t); } catch (e) {}
  const last = t.lastIndexOf("}");
  if (last > 0) { try { return JSON.parse(t.slice(0, last + 1)); } catch (e) {} }
  throw new Error("อ่านผลจาก AI ไม่สำเร็จ (ผลลัพธ์ไม่สมบูรณ์) — กรุณาลองใหม่อีกครั้ง");
}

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
      flash[0] || names.find((n) => !bad.test(n)) || null;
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
  const prompt = `คุณเป็นผู้ช่วยการตลาดดิจิทัล อ่านภาพสถิติโพสต์/คลิป (Insights/Analytics ของ Facebook / Instagram / TikTok / YouTube) นี้ แล้วดึงตัวเลขออกมาเป็น JSON เท่านั้น (ห้ามมีข้อความอื่น)
ค่าที่ต้องหา (ถ้าในภาพไม่มีค่าไหน ให้ใส่ null; แปลงหน่วยย่อเช่น 1.2K=1200, 3.4M=3400000 เป็นตัวเลขจริงไม่มีคอมมา):
{
  "reach": <การเข้าถึง Reach / บัญชีที่เข้าถึง หรือ null>,
  "impressions": <การมองเห็น Impressions หรือ null>,
  "views": <ยอดวิว/การเล่น Plays หรือ null>,
  "likes": <ไลก์/หัวใจ หรือ null>,
  "comments": <คอมเมนต์ หรือ null>,
  "shares": <แชร์ หรือ null>,
  "saves": <บันทึก Saves/Bookmarks หรือ null>,
  "watch_time": <เวลาดูเฉลี่ยต่อคนเป็นวินาที เช่น 0:12 = 12, ถ้าไม่มีใส่ null>,
  "ctr": <อัตราคลิก CTR เป็นเปอร์เซ็นต์ ตัวเลขเท่านั้น หรือ null>,
  "platform": "<facebook|instagram|tiktok|youtube|other ถ้าเดาได้>"
}`;
  const variants = [
    { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 512, thinkingConfig: { thinkingBudget: 0 } },
    { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 512 },
    { temperature: 0.1, maxOutputTokens: 512 },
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

const KEYS = ["reach", "impressions", "views", "likes", "comments", "shares", "saves", "watch_time", "ctr"];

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
    return jsonResponse({ error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY — กรอกตัวเลขเองได้เลย", no_ai: true }, 503);
  try {
    const b = await request.json();
    let img = b.image || "";
    let mime = "image/jpeg";
    if (img.startsWith("data:")) { const semi = img.indexOf(";"); if (semi > 5) mime = img.slice(5, semi); }
    const ci = img.indexOf("base64,");
    if (ci >= 0) img = img.slice(ci + 7);
    img = img.replace(/\s/g, "");
    if (!img) return jsonResponse({ error: "ไม่พบภาพสถิติ" }, 400);
    const raw = await callGeminiVision(img, mime, env);
    const metrics = {};
    for (const k of KEYS) {
      const v = raw[k];
      if (v === null || v === undefined || v === "") continue;
      const n = Number(String(v).replace(/[^0-9.]/g, ""));
      if (!isNaN(n)) metrics[k] = n;
    }
    if (env.DB) await logAiUsage(env, data, "insight", "อ่านภาพ Insights" + (raw.platform ? " (" + raw.platform + ")" : ""));
    return jsonResponse({ ok: true, metrics, platform: raw.platform || "" });
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
