-- ============================================================
-- ShotTH Enterprise — โมดูลวิเคราะห์ด้วย AI (Gemini)
-- รัน:  wrangler d1 execute shotth_enterprise --remote --file=./ai_schema.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS content_analysis (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  url           TEXT NOT NULL,
  platform      TEXT NOT NULL DEFAULT '',     -- fb | ig | tt | yt | other
  content_type  TEXT NOT NULL DEFAULT '',     -- คลิป/รูป/Reel/Live ฯลฯ
  audience      TEXT NOT NULL DEFAULT '',     -- กลุ่มเป้าหมายที่ระบุ
  metrics_json  TEXT NOT NULL DEFAULT '{}',   -- สถิติที่กรอก (JSON)
  result_json   TEXT NOT NULL DEFAULT '{}',   -- ผลวิเคราะห์จาก AI (JSON)
  overall_score INTEGER NOT NULL DEFAULT 0,   -- คะแนนรวม 0-100
  engagement_rate REAL NOT NULL DEFAULT 0,    -- อัตราการมีส่วนร่วม (%)
  created_by    TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
