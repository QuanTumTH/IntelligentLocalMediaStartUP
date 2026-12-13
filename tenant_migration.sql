-- ============================================================
-- tenant_migration.sql — เพิ่มคอลัมน์ org (แยกองค์กร multi-tenant)
-- รันครั้งเดียว:  npx wrangler d1 execute <DB_NAME> --remote --file=./tenant_migration.sql
-- (ตาราง documents / notifications / maintenance / orgs สร้าง/เพิ่มคอลัมน์อัตโนมัติในโค้ด)
-- ข้อมูลเดิมทั้งหมดจะมี org='' = องค์กรฐาน (โดเมนหลัก) ใช้งานต่อได้ปกติ
-- ============================================================
ALTER TABLE users ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE tasks ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE equipment ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE bookings ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE campaigns ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE social_posts ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE employees ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE leave_requests ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE attendance ADD COLUMN org TEXT DEFAULT '';
ALTER TABLE content_analysis ADD COLUMN org TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS orgs (code TEXT PRIMARY KEY, name TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
