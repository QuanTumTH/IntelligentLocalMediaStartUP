-- ============================================================
-- ShotTH Enterprise — Cloudflare D1 (SQLite) Schema
-- ระบบบริหารจัดการองค์กรสื่อท้องถิ่น
-- รันด้วย:  wrangler d1 execute shotth_enterprise --file=./schema.sql
-- ============================================================

-- ---------- ผู้ใช้งาน (ล็อกอินผ่าน Google) ----------
-- หมายเหตุ: ไม่มีการเก็บรหัสผ่าน — การยืนยันตัวตนทำผ่าน Google ทั้งหมด
CREATE TABLE IF NOT EXISTS users (
  email      TEXT PRIMARY KEY,            -- อีเมล Google (ตัวระบุผู้ใช้)
  name       TEXT NOT NULL DEFAULT '',
  picture    TEXT NOT NULL DEFAULT '',
  role       TEXT NOT NULL DEFAULT 'staff',   -- executive | head | staff
  dept       TEXT NOT NULL DEFAULT 'creative',-- creative | sales | production | editing
  status     TEXT NOT NULL DEFAULT 'active',  -- active | disabled
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);

-- ---------- งาน (Kanban) ----------
CREATE TABLE IF NOT EXISTS tasks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  dept       TEXT NOT NULL DEFAULT 'creative',
  assignee   TEXT NOT NULL DEFAULT '',
  due_date   TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'brief',  -- brief | pre-prod | prod | post-prod | done
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- อุปกรณ์ ----------
CREATE TABLE IF NOT EXISTS equipment (
  id         TEXT PRIMARY KEY,            -- เช่น EQ-001
  name       TEXT NOT NULL,
  category   TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'Available', -- Available | In-Use | Maintenance
  due_date   TEXT NOT NULL DEFAULT '-'
);

-- ---------- การจองอุปกรณ์ ----------
CREATE TABLE IF NOT EXISTS bookings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id TEXT NOT NULL,
  booking_user TEXT NOT NULL,
  start_date   TEXT NOT NULL,
  end_date     TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- แคมเปญ/โครงการ (วิเคราะห์การตลาด) ----------
CREATE TABLE IF NOT EXISTS campaigns (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  prod_cost  INTEGER NOT NULL DEFAULT 0,
  sent_pos   INTEGER NOT NULL DEFAULT 0,  -- ความรู้สึกบวก (%)
  sent_neu   INTEGER NOT NULL DEFAULT 0,  -- กลาง (%)
  sent_neg   INTEGER NOT NULL DEFAULT 0,  -- ลบ (%)
  top_comment TEXT NOT NULL DEFAULT ''
);

-- ---------- ยอดวิวต่อแพลตฟอร์ม ----------
CREATE TABLE IF NOT EXISTS social_posts (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  project  TEXT NOT NULL,                 -- อ้างอิง campaigns.id
  platform TEXT NOT NULL,                 -- yt | tt | fb | ig
  views    INTEGER NOT NULL DEFAULT 0
);

-- ============================================================
-- ข้อมูลตัวอย่าง (Seed) — ลบได้เมื่อใช้งานจริง
-- ============================================================
INSERT OR IGNORE INTO tasks (title, dept, assignee, due_date, status) VALUES
('บรีฟถ่ายภาพนางแบบสินค้า Aura', 'creative', 'น้ำหวาน', '2026-06-22', 'brief'),
('สตอรี่บอร์ดโฆษณารถ EV (Brand X)', 'creative', 'เต้ย ครีเอทีฟ', '2026-06-20', 'pre-prod'),
('จัดทำใบเสนอราคาค่าถ่ายทำภาพนิ่ง Aura', 'sales', 'กิตติพงศ์', '2026-06-18', 'brief'),
('ถ่ายทำกองโฆษณา EV (วันที่ 1)', 'production', 'เอก ตากล้อง', '2026-06-25', 'prod'),
('ถ่ายสัมภาษณ์ผู้บริหารบริษัท Tech', 'production', 'ตั้ม โปรดักชัน', '2026-06-21', 'pre-prod'),
('ตัดต่อวิดีโอ TikTok ท่องเที่ยว V2', 'editing', 'เจี๊ยบ ช่างตัดต่อ', '2026-06-20', 'post-prod'),
('ทำ Color Grading มิวสิควิดีโอด่วน', 'editing', 'นุ้ย ช่างแต่งสี', '2026-06-19', 'post-prod'),
('ส่งมอบคลิป Reels สินค้าเครื่องเขียน', 'editing', 'เจี๊ยบ ช่างตัดต่อ', '2026-06-15', 'done');

INSERT OR IGNORE INTO equipment (id, name, category, status, due_date) VALUES
('EQ-001', 'กล้อง Sony A7 IV (Body)', 'กล้อง', 'Available', '-'),
('EQ-002', 'เลนส์ Sony FE 24-70mm f/2.8 GM II', 'เลนส์', 'In-Use', '2026-06-25'),
('EQ-003', 'ไฟสตูดิโอ Aputure LS 600d Pro', 'อุปกรณ์ไฟ', 'Available', '-'),
('EQ-004', 'กันสั่น DJI Ronin RS 3 Pro', 'อุปกรณ์กันสั่น', 'Maintenance', '2026-06-28'),
('EQ-005', 'ไมค์ไร้สาย Rode Wireless PRO', 'ระบบเสียง', 'Available', '-'),
('EQ-006', 'กล้อง RED Komodo 6K Cinema', 'กล้อง', 'Available', '-'),
('EQ-007', 'เลนส์ Prime Cine Lens Set', 'เลนส์', 'In-Use', '2026-06-21');

INSERT OR IGNORE INTO bookings (equipment_id, booking_user, start_date, end_date) VALUES
('EQ-002', 'เต้ย ครีเอทีฟ', '2026-06-20', '2026-06-25'),
('EQ-007', 'เจี๊ยบ ช่างตัดต่อ', '2026-06-19', '2026-06-21');

INSERT OR IGNORE INTO campaigns (id, name, prod_cost, sent_pos, sent_neu, sent_neg, top_comment) VALUES
('ev-car', 'โฆษณารถ EV (Brand X)', 400000, 82, 12, 6, 'อยากขับเลยครับ โฆษณาทำออกมาได้ดูเท่และดึงดูดใจมาก'),
('skincare', 'โฆษณา SkinCare Aura', 150000, 65, 25, 10, 'สีผิวหลังใช้ในวิดีโอดูใสมาก มีช่องทางสั่งซื้อด่วนๆ ไหมคะ'),
('tiktok-review', 'คลิป TikTok ท่องเที่ยว', 50000, 70, 20, 10, 'รีวิวร้านนี้น่าไปทานตามมาก แนะนำพิกัดละเอียดดี');

INSERT OR IGNORE INTO social_posts (project, platform, views) VALUES
('ev-car', 'yt', 300000), ('ev-car', 'tt', 1200000), ('ev-car', 'fb', 400000), ('ev-car', 'ig', 120000),
('skincare', 'yt', 80000), ('skincare', 'tt', 400000), ('skincare', 'fb', 180000), ('skincare', 'ig', 90000),
('tiktok-review', 'yt', 40000), ('tiktok-review', 'tt', 200000), ('tiktok-review', 'fb', 100000), ('tiktok-review', 'ig', 30000);
