// ============================================================
// /api/ai-status — ตรวจสถานะการเชื่อมต่อ Gemini (วินิจฉัยปัญหา AI)
//   GET → { hasKey, keyTail, models[], test:{ok,model,error} }
//   เฉพาะผู้บริหาร / ผู้ดูแลระบบ — ไม่เปิดเผยคีย์เต็ม
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

export async function onRequest(context) {
  const { request, env, data } = context;
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405);

  const u = (data && data.user) || {};
  const allowed = data.isSuper || u.role === "executive" || u.role === "org_admin" || u.role === "head" || data.org === "b";
  if (!allowed) return jsonResponse({ error: "เฉพาะหัวหน้าฝ่าย/ผู้บริหารเท่านั้น" }, 403);

  const key = (env.GEMINI_API_KEY || "").trim();
  const out = {
    hasKey: !!key,
    keyLength: key.length,
    keyTail: key ? "..." + key.slice(-4) : "",
    envModel: env.GEMINI_MODEL || "(ไม่ได้ตั้ง)",
    models: [],
    listError: "",
    test: { ok: false, model: "", error: "" },
  };
  if (!key) {
    out.test.error = "ยังไม่ได้ตั้งค่า GEMINI_API_KEY บน Cloudflare Pages (Settings → Environment variables → Secret)";
    return jsonResponse(out);
  }

  // 1) ดูว่าคีย์นี้เรียกรายชื่อโมเดลได้ไหม (ตรวจว่าเปิด API + คีย์ใช้ได้)
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(key));
    const txt = await r.text();
    if (!r.ok) {
      let msg = txt;
      try { const j = JSON.parse(txt); msg = (j.error && (j.error.message || j.error.status)) || txt; } catch (e) {}
      out.listError = r.status + ": " + String(msg).slice(0, 300);
    } else {
      const j = JSON.parse(txt);
      out.models = (j.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => (m.name || "").replace(/^models\//, ""))
        .filter((n) => /flash|pro/i.test(n) && !/image|tts|audio|embedding|imagen|veo|lyria/i.test(n))
        .slice(0, 25);
    }
  } catch (e) {
    out.listError = "เชื่อมต่อ Google ไม่ได้: " + e.message;
  }

  // 2) ยิงทดสอบจริง 1 ครั้ง (ข้อความสั้น ๆ) เพื่อดู error จริงจาก Google
  const candidates = [...new Set([env.GEMINI_MODEL, ...out.models, "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean))].slice(0, 4);
  const variants = [
    { temperature: 0.1, maxOutputTokens: 64, thinkingConfig: { thinkingBudget: 0 } },
    { temperature: 0.1, maxOutputTokens: 64 },
  ];
  let lastErr = "";
  for (const model of candidates) {
    for (const gc of variants) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ parts: [{ text: "ตอบกลับคำว่า OK เท่านั้น" }] }], generationConfig: gc }),
        });
        if (res.ok) {
          const j = await res.json();
          const cand = j && j.candidates && j.candidates[0];
          const text = cand && cand.content && cand.content.parts && cand.content.parts.map((x) => x.text || "").join("");
          if (text) { out.test = { ok: true, model, error: "", reply: String(text).slice(0, 40) }; return jsonResponse(out); }
          lastErr = model + ": ตอบกลับว่าง (finishReason=" + ((cand && cand.finishReason) || "-") + ")";
          continue;
        }
        const t = await res.text();
        let msg = t;
        try { const j = JSON.parse(t); msg = (j.error && (j.error.message || j.error.status)) || t; } catch (e) {}
        lastErr = model + " → " + res.status + ": " + String(msg).replace(/\s+/g, " ").slice(0, 300);
        if (res.status === 400) continue;
        break;
      } catch (e) { lastErr = model + ": " + e.message; }
    }
  }
  out.test = { ok: false, model: "", error: lastErr || "ไม่ทราบสาเหตุ" };
  return jsonResponse(out);
}
