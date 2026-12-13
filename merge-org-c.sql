-- ============================================================
-- รวมสาขา Organization C: ย้ายทุกอย่างจากรหัส 'organization c' -> 'c'
-- แล้วตั้งชื่อสาขา c ให้สวย + ลบรหัสซ้ำในตารางองค์กร
-- รันครั้งเดียว: npx wrangler d1 execute shotth_enterprise --remote --file=merge-org-c.sql
-- ============================================================
UPDATE users            SET org='c' WHERE org='organization c';
UPDATE tasks            SET org='c' WHERE org='organization c';
UPDATE equipment        SET org='c' WHERE org='organization c';
UPDATE bookings         SET org='c' WHERE org='organization c';
UPDATE campaigns        SET org='c' WHERE org='organization c';
UPDATE social_posts     SET org='c' WHERE org='organization c';
UPDATE employees        SET org='c' WHERE org='organization c';
UPDATE leave_requests   SET org='c' WHERE org='organization c';
UPDATE attendance       SET org='c' WHERE org='organization c';
UPDATE content_analysis SET org='c' WHERE org='organization c';
UPDATE documents        SET org='c' WHERE org='organization c';
UPDATE maintenance      SET org='c' WHERE org='organization c';

-- ตั้งชื่อสาขา c ให้เป็น "Organization C" + ลบรหัสซ้ำ 'organization c'
UPDATE orgs SET name='Organization C' WHERE code='c';
DELETE FROM orgs WHERE code='organization c';
