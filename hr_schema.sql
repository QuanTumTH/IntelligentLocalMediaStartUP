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
