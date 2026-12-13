// ============================================================
// /api/ai-analyze — วิเคราะห์คอนเทนต์ด้วย Gemini (AI)  [ต้องล็อกอิน]
//   GET  : ประวัติการวิเคราะห์
//   POST : รับ URL + สถิติ + กลุ่มเป้าหมาย → เรียก Gemini (คีย์ฝั่งเซิร์ฟเวอร์)
//          → ขอผลเป็น JSON → บันทึกลง D1 → ส่งกลับ
// คีย์ Gemini เก็บเป็น secret (GEMINI_API_KEY) — ไม่อยู่ในหน้าเว็บ
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";
let _orgReady = false;
async function ensureOrg(env) {
  if (_orgReady) return;
  try { const i = await env.DB.prepare("PRAGMA table_info(content_analysis)").all();
    const h = new Set((i.results || []).map((r) => r.name));
    if (!h.has("org")) { try { await env.DB.prepare("ALTER TABLE content_analysis ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    if (!h.has("vp_json")) { try { await env.DB.prepare("ALTER TABLE content_analysis ADD COLUMN vp_json TEXT").run(); } catch (e) {} }
    _orgReady = true;
  } catch (e) {}
}

// อ่าน JSON จาก AI แบบทนทาน (กันโค้ดฟองน้ำ/ตัดขาดกลางคัน)
function parseLenient(text) {
  let t = String(text || "").replace(/```json|```/g, "").trim();
  try { return JSON.parse(t); } catch (e) {}
  const last = t.lastIndexOf("}");
  if (last > 0) { try { return JSON.parse(t.slice(0, last + 1)); } catch (e) {} }
  throw new Error("อ่านผลจาก AI ไม่สำเร็จ (ผลลัพธ์ไม่สมบูรณ์) — กรุณาลองใหม่อีกครั้ง");
}


function detectPlatform(url) {
  const u = (url || "").toLowerCase();
  if (u.includes("facebook.com") || u.includes("fb.watch") || u.includes("fb.com")) return ["fb", "Facebook"];
  if (u.includes("instagram.com") || u.includes("instagr.am")) return ["ig", "Instagram"];
  if (u.includes("tiktok.com")) return ["tt", "TikTok"];
  if (u.includes("youtube.com") || u.includes("youtu.be")) return ["yt", "YouTube"];
  return ["other", "แพลตฟอร์มทั่วไป"];
}

function buildPrompt(input, er) {
  const m = input.metrics || {};
  const lines = Object.entries({
    "การเข้าถึง (Reach)": m.reach, "การมองเห็น (Impressions)": m.impressions,
    "ยอดวิว": m.views, "ไลก์": m.likes, "คอมเมนต์": m.comments, "แชร์": m.shares,
    "บันทึก (Saves)": m.saves, "เวลาดูเฉลี่ย (วินาที)": m.watch_time, "อัตราคลิก CTR (%)": m.ctr,
  }).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `- ${k}: ${v}`).join("\n");

  const vals = Array.isArray(input.vp_values) ? input.vp_values.filter(Boolean) : [];
  let vpBlock = "";
  if (vals.length) {
    vpBlock = "\n\nValue Propositions ขององค์กรนี้ (คุณค่าที่องค์กรประกาศว่าจะมอบให้ผู้ชม/ชุมชน — ให้คุณประเมินว่าคลิปนี้ส่งมอบแต่ละข้อได้ดีเพียงใด ให้คะแนนข้อละ 0-100):\n" +
      vals.map((v, i) => (i + 1) + ") " + v).join("\n");
  }
  const noteBlock = input.content_note ? "\n\nสรุปเนื้อหาคลิปที่ผู้ใช้ระบุ:\n" + input.content_note : "";
  return `คุณคือนักวางกลยุทธ์คอนเทนต์โซเชียลมีเดียมืออาชีพขององค์กรสื่อท้องถิ่นไทย
วิเคราะห์โพสต์ต่อไปนี้อย่างเป็นกลางและให้คำแนะนำที่นำไปใช้ได้จริง โดยตอบเป็นภาษาไทยทั้งหมด

ข้อมูลโพสต์:
- แพลตฟอร์ม: ${input.platform_label}
- ประเภทคอนเทนต์: ${input.content_type || "ไม่ระบุ"}
- URL: ${input.url}
- กลุ่มเป้าหมายที่ตั้งไว้: ${input.audience || "ไม่ระบุ"}${noteBlock}

สถิติที่ผู้ใช้กรอก:
${lines || "- (ไม่ได้กรอกตัวเลขสถิติ)"}
- อัตราการมีส่วนร่วม (Engagement Rate) ที่คำนวณได้: ${er}%${vpBlock}

ให้ตอบกลับเป็น JSON ตามโครงสร้างนี้เท่านั้น (ห้ามมีข้อความอื่นนอก JSON):
{
  "overall_score": <ตัวเลข 0-100 ประเมินคุณภาพ/ประสิทธิภาพโพสต์โดยรวม>,
  "summary": "<สรุปภาพรวม 1-2 ประโยค>",
  "metrics_insight": "<อ่านและตีความตัวเลขสถิติ บอกว่าจุดไหนดี/น่ากังวล เทียบกับค่ามาตรฐานของแพลตฟอร์มนี้>",
  "vp_scores": [ { "index": <ลำดับข้อ Value Proposition เริ่มจาก 1>, "score": <0-100>, "reason": "<เหตุผลสั้นมาก ไม่เกิน 1 ประโยค>" } ],
  "vp_insight": "<สรุปว่าคลิปนี้ส่งมอบ Value Propositions ขององค์กรได้ครบถ้วนแค่ไหน ข้อไหนยังขาด และควรพัฒนาข้อใดก่อน>",
  "strengths": ["<จุดแข็ง สั้นๆ สูงสุด 3 ข้อ>"],
  "weaknesses": ["<จุดที่ควรปรับ สั้นๆ สูงสุด 3 ข้อ>"],
  "audience_fit": "<วิเคราะห์ว่าคอนเทนต์ตอบโจทย์กลุ่มเป้าหมายที่ตั้งไว้มากน้อยแค่ไหน เพราะอะไร>",
  "recommendations": ["<คำแนะนำ สั้นๆ ทำได้จริง สูงสุด 3 ข้อ>"],
  "sentiment": { "positive": <จำนวนเปอร์เซ็นต์ความรู้สึกบวก>, "neutral": <เปอร์เซ็นต์กลาง>, "negative": <เปอร์เซ็นต์ลบ> },
  "top_comments": ["<ความคิดเห็นที่คาดว่าผู้ชมจะพูด สั้นๆ สูงสุด 3 ข้อ>"]
}
สำคัญ:
1) ค่า sentiment ทั้งสาม (positive + neutral + negative) ต้องรวมกันได้ 100
2) "vp_scores" ต้องมีครบทุกข้อ Value Proposition ที่ระบุไว้ (ใช้ index ตรงกับลำดับข้อ) ให้คะแนน 0-100 ต่อข้อ ว่าคลิปนี้ส่งมอบคุณค่าข้อนั้นได้ดีเพียงใด โดยพิจารณาจาก URL/แพลตฟอร์ม ประเภทคอนเทนต์ กลุ่มเป้าหมาย สรุปเนื้อหา และสถิติที่ให้มา
3) ถ้าข้อมูลไม่พอสำหรับหัวข้อใด ให้ประเมินอย่างระมัดระวัง (ให้คะแนนกลาง ๆ) และระบุใน reason ว่าข้อมูลจำกัด ห้ามเดาเกินจริง`;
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
      flash.find((n) => /flash-latest$/i.test(n)) ||
      flash.find((n) => /2\.5-flash$/i.test(n)) ||
      flash.find((n) => /flash$/i.test(n)) ||
      flash.find((n) => /flash-lite$/i.test(n)) ||
      flash[0] ||
      names.find((n) => !bad.test(n)) ||
      null;
    if (pick) _cachedModel = pick;
    return pick;
  } catch (e) { return null; }
}

async function callGemini(prompt, env) {
  const key = (env.GEMINI_API_KEY || "").trim();
  if (!key) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY");
  const auto = await pickGeminiModel(key);
  const models = [...new Set([
    env.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-2.0-flash-lite", "gemini-flash-lite-latest",
    auto, "gemini-2.0-flash", "gemini-2.5-flash",
  ].filter(Boolean))];

  // ลองทีละชั้น: เต็มรูปแบบ → ไม่มี thinkingConfig → ไม่มี responseMimeType (บางรุ่นไม่รองรับ)
  const variants = [
    { responseMimeType: "application/json", temperature: 0.7, maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 0 } },
    { responseMimeType: "application/json", temperature: 0.7, maxOutputTokens: 2048 },
    { temperature: 0.7, maxOutputTokens: 2048 },
  ];

  let sawQuota = false, lastErr = "", tried = [];
  for (const model of models) {
    for (const gc of variants) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const init = {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: gc }),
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
        const data = await res.json();
        const cand = data && data.candidates && data.candidates[0];
        const text = cand && cand.content && cand.content.parts && cand.content.parts.map((x) => x.text || "").join("");
        if (!text) {
          lastErr = model + ": ไม่มีข้อความตอบกลับ (finishReason=" + ((cand && cand.finishReason) || "-") + ")";
          continue;   // ลอง variant/โมเดลถัดไป
        }
        _cachedModel = model;   // จำโมเดลที่ใช้ได้จริง
        return parseLenient(text);
      }
      const t = await res.text();
      let msg = t;
      try { const j = JSON.parse(t); msg = (j.error && (j.error.message || j.error.status)) || t; } catch (e) {}
      lastErr = model + " → " + res.status + ": " + String(msg).replace(/\s+/g, " ").slice(0, 300);
      tried.push(model);
      if (res.status === 429) { sawQuota = true; break; }        // โควตา → เปลี่ยนโมเดล
      if (res.status === 404) break;                              // ไม่มีโมเดลนี้ → เปลี่ยนโมเดล
      if (res.status === 400) continue;                           // config ไม่รองรับ → ลด config
      if (res.status === 403) throw new Error("Google ปฏิเสธคีย์ (403): " + String(msg).slice(0, 250) + " — ตรวจว่าเปิดใช้ Generative Language API และคีย์ไม่ถูกจำกัด (API restrictions/HTTP referrer)");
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

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    await ensureOrg(env);
    if (method === "GET") {
      const { results } = data.allOrg
        ? await env.DB.prepare("SELECT id,url,platform,content_type,audience,metrics_json,result_json,vp_json,overall_score,engagement_rate,created_by,created_at,org FROM content_analysis ORDER BY id DESC LIMIT 100000").all()
        : await env.DB.prepare("SELECT id,url,platform,content_type,audience,metrics_json,result_json,vp_json,overall_score,engagement_rate,created_by,created_at,org FROM content_analysis WHERE org=? ORDER BY id DESC LIMIT 100000").bind(org).all();
      return jsonResponse((results || []).map((r) => ({
        ...r,
        metrics: safeParse(r.metrics_json),
        result: safeParse(r.result_json),
        vp: safeParse(r.vp_json),
      })));
    }

    if (method === "POST") {
      if (!env.GEMINI_API_KEY)
        return jsonResponse({ error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY — โปรดดูคู่มือเพื่อขอคีย์และตั้งค่า" }, 503);

      const b = await request.json();
      if (!b.url) return jsonResponse({ error: "กรุณาใส่ URL ของสื่อที่เผยแพร่" }, 400);

      const [platform, platform_label] = detectPlatform(b.url);
      const m = b.metrics || {};
      // ฐานคำนวณ ER: ใช้ Reach ก่อน ถ้าไม่มีใช้ Impressions แล้วค่อยยอดวิว
      const base = Number(m.reach) || Number(m.impressions) || Number(m.views) || 0;
      const inter = (Number(m.likes) || 0) + (Number(m.comments) || 0) + (Number(m.shares) || 0) + (Number(m.saves) || 0);
      const er = base > 0 ? Math.round((inter / base) * 1000) / 10 : 0;

      const vpValues = Array.isArray(b.vp_values) ? b.vp_values.map((x) => String(x || "").trim()).filter(Boolean) : [];
      const input = { url: b.url, platform, platform_label, content_type: b.content_type || "", audience: b.audience || "",
                      content_note: b.content_note || "", metrics: m, vp_values: vpValues };
      const result = await callGemini(buildPrompt(input, er), env);
      const score = Number(result.overall_score) || 0;

      // ---- รวมคะแนน VP: เฉลี่ยถ่วงน้ำหนักจากคะแนนที่ AI ให้ → 0-100% ----
      let vp = null;
      if (vpValues.length) {
        const got = Array.isArray(result.vp_scores) ? result.vp_scores : [];
        const items = vpValues.map((v, i) => {
          const hit = got.find((g) => Number(g.index) === i + 1) || got[i];
          let sc = hit ? Number(hit.score) : NaN;
          if (isNaN(sc)) sc = 0;
          sc = Math.max(0, Math.min(100, Math.round(sc)));
          return { name: v, score: sc, reason: (hit && hit.reason) || "" };
        });
        const total = items.length ? items.reduce((x, it) => x + it.score, 0) / items.length : 0;
        vp = { items, total: Math.round(total * 10) / 10, max: 100, values: vpValues };
      }
      delete result.vp_scores;

      const ins = await env.DB.prepare(
        `INSERT INTO content_analysis (url,platform,content_type,audience,metrics_json,result_json,vp_json,overall_score,engagement_rate,created_by,org)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(
        b.url, platform, b.content_type || "", b.audience || "",
        JSON.stringify(m), JSON.stringify(result), vp ? JSON.stringify(vp) : null, score, er,
        (data.user && (data.user.name || data.user.email)) || "", org
      ).run();

      return jsonResponse({ ok: true, id: ins.meta.last_row_id, platform, platform_label, engagement_rate: er, result, vp });
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "content_analysis", "id=? AND org LIKE ?", [b.id, mOrg], "url");
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}

function safeParse(s) { try { return JSON.parse(s); } catch { return {}; } }
