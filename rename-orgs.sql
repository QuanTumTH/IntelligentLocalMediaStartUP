-- ============================================================
-- เปลี่ยนชื่อองค์กรที่แสดงในหน้าเลือกองค์กร (การ์ด A/B/C/D)
-- รัน: npx wrangler d1 execute shotth_enterprise --remote --file=rename-orgs.sql
-- ============================================================
UPDATE orgs SET name='Time Young'      WHERE code='a';
UPDATE orgs SET name='RUB JOB'         WHERE code='b';
UPDATE orgs SET name='OOFU Studio'     WHERE code='c';
UPDATE orgs SET name='HŌME PRODUCTION' WHERE code='d';
