const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { SEED_USERS } = require('./config');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('缺少 DATABASE_URL 环境变量 / DATABASE_URL тохируулаагүй байна');
  process.exit(1);
}
const needSsl = /rlwy\.net|sslmode=require/.test(url) || process.env.PGSSL === 'true';
const pool = new Pool({ connectionString: url, ssl: needSsl ? { rejectUnauthorized: false } : false });

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  must_change BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_name_lower ON users (LOWER(name));

CREATE TABLE IF NOT EXISTS user_roles (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (user_id, company, role)
);

CREATE TABLE IF NOT EXISTS claims (
  id SERIAL PRIMARY KEY,
  company TEXT NOT NULL,
  claim_no TEXT NOT NULL UNIQUE,
  applicant_id INT NOT NULL REFERENCES users(id),
  applicant_name TEXT NOT NULL,
  category TEXT NOT NULL,
  bank TEXT NOT NULL,
  account_name TEXT NOT NULL,
  account_no TEXT NOT NULL,
  account_warning TEXT,
  note TEXT,
  total NUMERIC(16,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  step INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS claims_company ON claims (company, status);

CREATE TABLE IF NOT EXISTS claim_items (
  id SERIAL PRIMARY KEY,
  claim_id INT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  seq INT NOT NULL,
  summary TEXT NOT NULL,
  amount NUMERIC(16,2) NOT NULL,
  has_ebarimt BOOLEAN NOT NULL,
  no_receipt_reason TEXT
);

CREATE TABLE IF NOT EXISTS approvals (
  id SERIAL PRIMARY KEY,
  claim_id INT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  step INT,
  action TEXT NOT NULL,
  user_id INT REFERENCES users(id),
  user_name TEXT NOT NULL,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS approvals_claim ON approvals (claim_id);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bank TEXT NOT NULL,
  account_name TEXT NOT NULL,
  account_no TEXT NOT NULL,
  use_count INT NOT NULL DEFAULT 1,
  last_used TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, bank, account_no, account_name)
);
`;

async function init() {
  await pool.query(SCHEMA);
  // 新增：员工自助注册，待管理员批准
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS pending BOOLEAN NOT NULL DEFAULT FALSE');
  // 新增：每笔费用的产生日期
  await pool.query('ALTER TABLE claim_items ADD COLUMN IF NOT EXISTS expense_date DATE');
  // 新增：每笔费用的照片（存在数据库里，不需要另外的存储）
  await pool.query(`CREATE TABLE IF NOT EXISTS photos (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    claim_id INT REFERENCES claims(id) ON DELETE CASCADE,
    item_seq INT,
    mime TEXT NOT NULL,
    size INT NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS photos_claim ON photos (claim_id)');
  // 清理上传了但没有提交的照片（超过 2 天）
  await pool.query("DELETE FROM photos WHERE claim_id IS NULL AND created_at < NOW() - INTERVAL '2 days'");
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (rows[0].n === 0) {
    const initPw = process.env.INIT_PASSWORD || '123456';
    const adminPw = process.env.ADMIN_PASSWORD || initPw;
    for (const u of SEED_USERS) {
      const hash = await bcrypt.hash(u.admin ? adminPw : initPw, 10);
      const r = await pool.query(
        'INSERT INTO users (name, password_hash, is_admin, must_change) VALUES ($1,$2,$3,TRUE) RETURNING id',
        [u.name, hash, !!u.admin]
      );
      for (const [company, roles] of Object.entries(u.roles)) {
        for (const role of roles) {
          await pool.query('INSERT INTO user_roles VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [r.rows[0].id, company, role]);
        }
      }
    }
    console.log('已创建初始账号 / Анхны хэрэглэгчид үүслээ');
  }
  // 已经部署过的系统：补建后来新增的账号（如 Boss），已存在则不动
  for (const u of SEED_USERS.filter((x) => x.ensure)) {
    const ex = await pool.query('SELECT 1 FROM users WHERE LOWER(name)=LOWER($1)', [u.name]);
    if (ex.rows[0]) continue;
    const hash = await bcrypt.hash(process.env.INIT_PASSWORD || '123456', 10);
    const r = await pool.query('INSERT INTO users (name, password_hash, must_change) VALUES ($1,$2,TRUE) RETURNING id', [u.name, hash]);
    for (const [company, roles] of Object.entries(u.roles)) for (const role of roles)
      await pool.query('INSERT INTO user_roles VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [r.rows[0].id, company, role]);
    console.log('已补建账号 ' + u.name);
  }
}

module.exports = { pool, init };
