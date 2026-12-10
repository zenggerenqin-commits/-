const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { SEED_USERS, STEPS, GW_ROLE_GRANTS } = require('./config');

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

  // v3：转发加签 + 出库/采购/其他审批
  await pool.query(`
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'MNT';
    ALTER TABLE claim_items ADD COLUMN IF NOT EXISTS doc_types TEXT[];
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS fwd_user_id INT;
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS fwd_user_name TEXT;
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS fwd_after INT;
    ALTER TABLE approvals ADD COLUMN IF NOT EXISTS fwd_after INT;
    ALTER TABLE approvals ADD COLUMN IF NOT EXISTS target_name TEXT;
    CREATE TABLE IF NOT EXISTS requests (
      id SERIAL PRIMARY KEY,
      company TEXT NOT NULL,
      type TEXT NOT NULL,
      req_no TEXT NOT NULL UNIQUE,
      applicant_id INT NOT NULL REFERENCES users(id),
      applicant_name TEXT NOT NULL,
      status TEXT NOT NULL,
      step_idx INT NOT NULL DEFAULT 0,
      flow JSONB NOT NULL,
      data JSONB NOT NULL,
      total NUMERIC(16,2) NOT NULL DEFAULT 0,
      fwd_user_id INT,
      fwd_user_name TEXT,
      fwd_after INT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS requests_company ON requests (company, type, status);
    CREATE TABLE IF NOT EXISTS request_actions (
      id SERIAL PRIMARY KEY,
      request_id INT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      step_idx INT,
      action TEXT NOT NULL,
      user_id INT REFERENCES users(id),
      user_name TEXT NOT NULL,
      comment TEXT,
      fwd_after INT,
      target_name TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS request_actions_req ON request_actions (request_id);
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS request_id INT REFERENCES requests(id) ON DELETE CASCADE;
  `);
  await pool.query("DELETE FROM photos WHERE claim_id IS NULL AND request_id IS NULL AND created_at < NOW() - INTERVAL '2 days'");

  // ---------- 一次性升级（每个版本只执行一次） ----------
  await pool.query('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)');
  const done = async (k) => (await pool.query('SELECT 1 FROM app_meta WHERE key=$1', [k])).rows.length > 0;
  const mark = (k) => pool.query("INSERT INTO app_meta VALUES ($1,'1') ON CONFLICT DO NOTHING", [k]);

  // v2：费用归属改为每一笔费用单独选择
  await pool.query('ALTER TABLE claim_items ADD COLUMN IF NOT EXISTS category TEXT');
  await pool.query('UPDATE claim_items i SET category=c.category FROM claims c WHERE c.id=i.claim_id AND i.category IS NULL');

  // v2：审批顺序改为 财务经理 → 执行经理 → 出纳付款 → 会计入账 → 归档
  if (!(await done('flow_v2'))) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // 旧流程会计在出纳之前：待会计的单子还没付款，改成待出纳付款；已付款的单子改成待会计入账（会计已审核过，入账后归档）
      await client.query("UPDATE claims SET status='pending_cashier' WHERE status='pending_accountant'");
      await client.query("UPDATE claims SET status='pending_accountant' WHERE status='paid'");
      for (const s of STEPS) await client.query('UPDATE claims SET step=$1 WHERE status=$2', [s.step, s.status]);
      // 旧审批记录：旧 4=出纳 → 新 3；旧 3=会计（付款前的审核）保留在操作记录里，不再算作新流程的一步
      await client.query('UPDATE approvals SET step = CASE step WHEN 3 THEN NULL WHEN 4 THEN 3 END WHERE step IN (3,4)');
      await client.query("INSERT INTO app_meta VALUES ('flow_v2','1')");
      await client.query('COMMIT');
      console.log('已升级审批流程 v2');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }

  // v4：一个账号可以进入所有公司 —— 给已有账号在每家公司都补上「员工」身份（只执行一次）
  if (!(await done('all_members'))) {
    await pool.query(`INSERT INTO user_roles (user_id, company, role)
      SELECT u.id, c.company, 'member' FROM users u CROSS JOIN (VALUES ('AJ'),('BE'),('GW')) AS c(company)
      ON CONFLICT DO NOTHING`);
    await mark('all_members');
  }

  // v5：客户（Харилцагч）—— 第一次启动时按资金日报表里的销售客户导入
  await pool.query(`CREATE TABLE IF NOT EXISTS customers (
    id SERIAL PRIMARY KEY,
    company TEXT NOT NULL,
    name TEXT NOT NULL,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS customers_uniq ON customers (company, LOWER(name))');
  if (!(await done('customers_v1'))) {
    const seed = require('./customers_seed.json');
    for (const [company, names] of Object.entries(seed))
      for (const n of names) await pool.query("INSERT INTO customers (company, name, created_by) VALUES ($1,$2,'import') ON CONFLICT DO NOTHING", [company, n]);
    await mark('customers_v1');
    console.log('已导入客户名单');
  }

  // v2：新增 Гэр Варм 公司，给已有账号补加角色
  if (!(await done('gw_roles'))) {
    for (const [name, role] of GW_ROLE_GRANTS) {
      const u = await pool.query('SELECT id FROM users WHERE LOWER(name)=LOWER($1)', [name]);
      if (u.rows[0]) await pool.query("INSERT INTO user_roles VALUES ($1,'GW',$2) ON CONFLICT DO NOTHING", [u.rows[0].id, role]);
    }
    await mark('gw_roles');
  }
}

module.exports = { pool, init };
