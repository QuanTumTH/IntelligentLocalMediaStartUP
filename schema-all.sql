-- ============================================================
-- schema-all.sql — รวมทุกตารางหลักของ Intelligent local media startUP
-- ใช้: npx wrangler d1 execute <DB_NAME> --remote --file=./schema-all.sql
-- (ตาราง documents / notifications / maintenance และคอลัมน์เสริม สร้างอัตโนมัติตอนใช้งาน)
-- ============================================================

-- ===== Core (users, tasks, equipment, bookings, campaigns, social) =====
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

-- ===== HR (employees, leave_requests, attendance) =====
-- ============================================================
-- ShotTH Enterprise — โมดูล HR (เพิ่มเติม)
-- รัน:  wrangler d1 execute shotth_enterprise --remote --file=./hr_schema.sql
-- ============================================================

-- ---------- พนักงาน (โปรไฟล์ HR เต็ม) ----------
CREATE TABLE IF NOT EXISTS employees (
  id            TEXT PRIMARY KEY,              -- รหัสพนักงาน เช่น EMP-001
  name          TEXT NOT NULL,
  position      TEXT NOT NULL DEFAULT '',      -- ตำแหน่ง
  dept          TEXT NOT NULL DEFAULT 'creative', -- creative | sales | production | editing | admin
  employment_type TEXT NOT NULL DEFAULT 'full-time', -- full-time | freelance | intern
  status        TEXT NOT NULL DEFAULT 'active',-- active | inactive
  start_date    TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  salary        INTEGER NOT NULL DEFAULT 0,    -- เงินเดือน/อัตราค่าจ้าง (ข้อมูลลับ — เห็นเฉพาะหัวหน้า/ผู้บริหาร)
  bank_account  TEXT NOT NULL DEFAULT '',      -- เลขบัญชี (ลับ)
  ssn           TEXT NOT NULL DEFAULT '',      -- เลขประกันสังคม/บัตร (ลับ)
  emergency     TEXT NOT NULL DEFAULT '',      -- ผู้ติดต่อฉุกเฉิน
  skills        TEXT NOT NULL DEFAULT '',      -- ทักษะ คั่นด้วยจุลภาค เช่น "ถ่ายภาพ,ตัดต่อ,กราฟิก"
  leave_quota   INTEGER NOT NULL DEFAULT 10,   -- โควตาวันลาต่อปี
  user_email    TEXT NOT NULL DEFAULT '',      -- อีเมลบัญชีล็อกอินที่ผูกกัน (ถ้ามี)
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- คำขอลา ----------
CREATE TABLE IF NOT EXISTS leave_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  emp_id      TEXT NOT NULL,
  emp_name    TEXT NOT NULL DEFAULT '',
  leave_type  TEXT NOT NULL DEFAULT 'personal',-- sick | personal | vacation
  start_date  TEXT NOT NULL,
  end_date    TEXT NOT NULL,
  days        REAL NOT NULL DEFAULT 1,
  reason      TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  approver    TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- ลงเวลา / Timesheet ----------
CREATE TABLE IF NOT EXISTS attendance (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  emp_id     TEXT NOT NULL,
  emp_name   TEXT NOT NULL DEFAULT '',
  work_date  TEXT NOT NULL,
  check_in   TEXT NOT NULL DEFAULT '',
  check_out  TEXT NOT NULL DEFAULT '',
  hours      REAL NOT NULL DEFAULT 0,
  project    TEXT NOT NULL DEFAULT '',
  note       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- ข้อมูลตัวอย่าง (เชื่อมกับทีม/งานเดิมของ ShotTH)
-- ============================================================
INSERT OR IGNORE INTO employees (id,name,position,dept,employment_type,start_date,email,phone,salary,skills,leave_quota) VALUES
('EMP-001','เต้ย ครีเอทีฟ','หัวหน้าฝ่ายครีเอทีฟ','creative','full-time','2024-01-15','toey@shotth.co','081-111-1111',35000,'วางคอนเซปต์,สตอรี่บอร์ด,กำกับ',12),
('EMP-002','น้ำหวาน','ครีเอทีฟ/ผู้ช่วย','creative','full-time','2024-03-01','namwan@shotth.co','081-222-2222',22000,'เขียนบท,ออกแบบกราฟิก',10),
('EMP-003','กิตติพงศ์','ฝ่ายขาย/ประสานงาน','sales','full-time','2024-02-10','kit@shotth.co','081-333-3333',24000,'ขาย,ทำใบเสนอราคา,ดูแลลูกค้า',10),
('EMP-004','เอก ตากล้อง','ตากล้องอาวุโส','production','full-time','2023-11-20','ek@shotth.co','081-444-4444',30000,'ถ่ายภาพ,ถ่ายวิดีโอ,จัดแสง',12),
('EMP-005','ตั้ม โปรดักชัน','โปรดิวเซอร์','production','full-time','2024-04-05','tum@shotth.co','081-555-5555',28000,'คุมกอง,วางแผนถ่ายทำ',10),
('EMP-006','เจี๊ยบ ช่างตัดต่อ','หัวหน้าฝ่ายตัดต่อ','editing','full-time','2023-12-01','jeab@shotth.co','081-666-6666',32000,'ตัดต่อ,ใส่ซับ,มิกซ์เสียง',12),
('EMP-007','นุ้ย ช่างแต่งสี','ช่างแต่งสี (Colorist)','editing','freelance','2024-05-15','nui@shotth.co','081-777-7777',1500,'Color Grading,กราฟิกโมชัน',5);

INSERT OR IGNORE INTO leave_requests (emp_id,emp_name,leave_type,start_date,end_date,days,reason,status,approver) VALUES
('EMP-002','น้ำหวาน','sick','2026-06-18','2026-06-18',1,'เป็นไข้','approved','เต้ย ครีเอทีฟ'),
('EMP-005','ตั้ม โปรดักชัน','vacation','2026-06-28','2026-06-30',3,'พักผ่อนต่างจังหวัด','pending',''),
('EMP-007','นุ้ย ช่างแต่งสี','personal','2026-06-24','2026-06-24',1,'ติดธุระส่วนตัว','pending','');

INSERT OR IGNORE INTO attendance (emp_id,emp_name,work_date,check_in,check_out,hours,project) VALUES
('EMP-004','เอก ตากล้อง','2026-06-22','08:30','18:00',9.5,'โฆษณารถ EV (Brand X)'),
('EMP-006','เจี๊ยบ ช่างตัดต่อ','2026-06-22','10:00','19:00',8,'คลิป TikTok ท่องเที่ยว');

-- ===== AI (content_analysis) =====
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
