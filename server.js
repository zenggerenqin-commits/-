const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { pool, init } = require('./db');
const { DOC_TYPES, CURRENCIES, COMPANIES, BANKS, STEPS, ROLES, STATUS, FINAL_STATUS, PAID_STATUSES, PRODUCTS, OTHER_PRODUCT, OUT_PURPOSES, ORIGINS, REQ_TYPES } = require('./config');
let reqApi = null; // 出库/采购/其他审批模块（下面挂载）
const UNPAID_PENDING = ['pending_finance', 'pending_exec', 'pending_cashier'];

const SECRET = process.env.JWT_SECRET || 'change-me-' + (process.env.DATABASE_URL || '').length;
if (!process.env.JWT_SECRET) console.warn('⚠ 未设置 JWT_SECRET，请在 Railway 变量里设置一个长随机字符串');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// ---------- 工具函数 ----------
const APPROVER_ROLES = ['finance', 'exec', 'accountant', 'cashier'];
const normNo = (s) => String(s || '').replace(/[\s-]/g, '');
const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ');
const err = (res, code, mn, zh) => res.status(code).json({ error: `${mn} / ${zh}` });

function hasRole(user, company, role) {
  return (user.roles[company] || []).includes(role);
}
function canAccess(user, company) {
  return !!COMPANIES[company] && (user.is_admin || (user.roles[company] || []).length > 0);
}
function canSeeAll(user, company) {
  return user.is_admin || hasRole(user, company, 'viewer') || APPROVER_ROLES.some((r) => hasRole(user, company, r));
}

async function loadUser(id) {
  const u = await pool.query('SELECT id, name, is_admin, must_change, active, pending FROM users WHERE id=$1', [id]);
  if (!u.rows[0] || !u.rows[0].active || u.rows[0].pending) return null;
  const r = await pool.query('SELECT company, role FROM user_roles WHERE user_id=$1', [id]);
  const roles = {};
  for (const row of r.rows) (roles[row.company] = roles[row.company] || []).push(row.role);
  return { ...u.rows[0], roles };
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) => {
  console.error(e);
  err(res, 500, 'Системийн алдаа', '系统错误');
});

async function auth(req, res, next) {
  try {
    const tok = req.cookies.tok;
    if (!tok) return err(res, 401, 'Нэвтрээгүй байна', '请先登录');
    const { uid } = jwt.verify(tok, SECRET);
    const user = await loadUser(uid);
    if (!user) return err(res, 401, 'Нэвтрээгүй байна', '请先登录');
    req.user = user;
    next();
  } catch {
    err(res, 401, 'Нэвтрээгүй байна', '请先登录');
  }
}
const adminOnly = (req, res, next) => (req.user.is_admin ? next() : err(res, 403, 'Эрхгүй', '无权限'));

// ---------- 基础数据 ----------
app.get('/api/meta', (req, res) => res.json({ companies: COMPANIES, banks: BANKS, steps: STEPS, roles: ROLES, status: STATUS,
  doc_types: DOC_TYPES, currencies: CURRENCIES, products: PRODUCTS, other_product: OTHER_PRODUCT, purposes: OUT_PURPOSES, origins: ORIGINS, req_types: REQ_TYPES }));

// ---------- 登录 ----------
const loginFails = new Map();
app.post('/api/login', wrap(async (req, res) => {
  const name = normName(req.body.name);
  const key = name.toLowerCase() + '|' + req.ip;
  const f = loginFails.get(key);
  if (f && f.n >= 8 && Date.now() - f.t < 10 * 60 * 1000) return err(res, 429, 'Олон удаа буруу оруулсан, 10 минут хүлээнэ үү', '错误次数过多，请 10 分钟后再试');
  const r = await pool.query('SELECT * FROM users WHERE LOWER(name)=LOWER($1) AND active', [name]);
  const u = r.rows[0];
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) {
    loginFails.set(key, { n: (f && Date.now() - f.t < 600000 ? f.n : 0) + 1, t: Date.now() });
    return err(res, 401, 'Нэр эсвэл нууц үг буруу', '账号或密码错误');
  }
  loginFails.delete(key);
  if (u.pending) return err(res, 403, 'Бүртгэл админы зөвшөөрөл хүлээж байна', '注册还在等待管理员批准，批准后才能登录');
  const tok = jwt.sign({ uid: u.id }, SECRET, { expiresIn: '30d' });
  res.cookie('tok', tok, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 30 * 864e5 });
  res.json({ ok: true });
}));
// 员工自助注册（需管理员批准后才能登录）
const regTimes = new Map();
app.post('/api/register', wrap(async (req, res) => {
  const t = regTimes.get(req.ip) || [];
  const recent = t.filter((x) => Date.now() - x < 3600e3);
  if (recent.length >= 5) return err(res, 429, 'Хэт олон удаа бүртгүүлсэн, дараа оролдоно уу', '注册次数过多，请稍后再试');
  const name = normName(req.body.name);
  const pw = String(req.body.password || '');
  // 一个账号可以进入所有公司：注册时自动加入全部公司（员工身份）
  const companies = Object.keys(COMPANIES);
  if (!name || name.length > 40) return err(res, 400, 'Нэрээ зөв оруулна уу', '请正确填写姓名');
  if (pw.length < 6) return err(res, 400, 'Нууц үг 6-аас дээш тэмдэгт', '密码至少 6 位');
  const ex = await pool.query('SELECT 1 FROM users WHERE LOWER(name)=LOWER($1)', [name]);
  if (ex.rows[0]) return err(res, 400, 'Ийм нэр бүртгэлтэй байна. Овгийн эхний үсгийг нэмнэ үү (ж: Бат.Д)', '这个名字已经有人用了，请在名字后面加姓的首字母，例如 Бат.Д');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query('INSERT INTO users (name, password_hash, must_change, pending) VALUES ($1,$2,FALSE,TRUE) RETURNING id', [name, await bcrypt.hash(pw, 10)]);
    for (const c of companies) await client.query("INSERT INTO user_roles VALUES ($1,$2,'member') ON CONFLICT DO NOTHING", [r.rows[0].id, c]);
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  recent.push(Date.now()); regTimes.set(req.ip, recent);
  res.json({ ok: true });
}));
app.post('/api/logout', (req, res) => { res.clearCookie('tok'); res.json({ ok: true }); });
app.get('/api/me', auth, wrap(async (req, res) => {
  const me = { ...req.user };
  if (me.is_admin) me.pending_users = (await pool.query('SELECT COUNT(*)::int n FROM users WHERE pending')).rows[0].n;
  res.json(me);
}));
app.post('/api/me/password', auth, wrap(async (req, res) => {
  const { old_password, new_password } = req.body;
  if (!new_password || String(new_password).length < 6) return err(res, 400, 'Шинэ нууц үг 6-аас дээш тэмдэгт байх ёстой', '新密码至少 6 位');
  const r = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await bcrypt.compare(String(old_password || ''), r.rows[0].password_hash))) return err(res, 400, 'Хуучин нууц үг буруу', '原密码错误');
  await pool.query('UPDATE users SET password_hash=$1, must_change=FALSE WHERE id=$2', [await bcrypt.hash(String(new_password), 10), req.user.id]);
  res.json({ ok: true });
}));

// ---------- 银行账号记录与检查 ----------
async function accountWarnings(userId, bank, accountName, accountNo) {
  const no = normNo(accountNo);
  const name = normName(accountName);
  const r = await pool.query('SELECT bank, account_name, account_no FROM bank_accounts WHERE user_id=$1', [userId]);
  const w = [];
  for (const a of r.rows) {
    if (a.account_no === no && a.account_name.toLowerCase() !== name.toLowerCase()) {
      w.push(`Данс ${no} өмнө нь «${a.account_name}» нэрээр бүртгэгдсэн / 账号 ${no} 以前登记的户名是「${a.account_name}」`);
    } else if (a.account_no === no && a.bank !== bank) {
      w.push(`Данс ${no} өмнө нь «${a.bank}»-д бүртгэгдсэн / 账号 ${no} 以前登记的银行是「${a.bank}」`);
    }
    if (a.account_name.toLowerCase() === name.toLowerCase() && a.account_no !== no) {
      w.push(`«${name}» нэр өмнө нь өөр данс ашигласан: ${a.bank} ${a.account_no} / 户名「${name}」以前用的是另一个账号：${a.bank} ${a.account_no}`);
    }
  }
  return [...new Set(w)];
}
app.get('/api/bank-accounts', auth, wrap(async (req, res) => {
  const r = await pool.query('SELECT id, bank, account_name, account_no, use_count, last_used FROM bank_accounts WHERE user_id=$1 ORDER BY last_used DESC', [req.user.id]);
  res.json(r.rows);
}));
app.post('/api/bank-accounts/check', auth, wrap(async (req, res) => {
  const { bank, account_name, account_no } = req.body;
  res.json({ warnings: await accountWarnings(req.user.id, bank, account_name, account_no) });
}));

// ---------- 报销单 ----------
function validateClaim(b, company) {
  const c = COMPANIES[company];
  if (!c) return 'Компани буруу / 公司不正确';
  if (b.currency == null) b.currency = 'MNT';
  if (!CURRENCIES.some((x) => x.code === b.currency)) return 'Валют буруу / 币种不正确';
  if (!BANKS.includes(b.bank)) return 'Банк сонгоно уу / 请选择银行';
  if (!normName(b.account_name)) return 'Дансны нэр оруулна уу / 请填写收款户名';
  if (!/^\d{4,30}$/.test(normNo(b.account_no))) return 'Дансны дугаар буруу (зөвхөн тоо) / 账号格式不正确（只能是数字）';
  if (!Array.isArray(b.items) || b.items.length === 0) return 'Дор хаяж нэг зардал оруулна уу / 至少填写一笔费用';
  for (const [i, it] of b.items.entries()) {
    const n = i + 1;
    if (!c.categories.length) it.category = null; // 该公司不分费用归属
    else if (!c.categories.some((x) => x.code === it.category)) return `${n}-р мөр: зардлын ангилал сонгоно уу / 第 ${n} 行：请选择费用归属`;
    if (!String(it.summary || '').trim()) return `${n}-р мөр: хураангуй бичнэ үү / 第 ${n} 行：请填写摘要`;
    const dt = String(it.expense_date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || isNaN(Date.parse(dt))) return `${n}-р мөр: зардал гарсан огноог оруулна уу / 第 ${n} 行：请填写费用产生日期`;
    if (Date.parse(dt) > Date.now() + 36 * 3600e3) return `${n}-р мөр: ирээдүйн огноо оруулж болохгүй / 第 ${n} 行：费用日期不能是将来的日期`;
    const amt = Number(it.amount);
    if (!(amt > 0)) return `${n}-р мөр: дүн буруу / 第 ${n} 行：金额不正确`;
    const docs = Array.isArray(it.doc_types) ? [...new Set(it.doc_types)] : [];
    if (!docs.length || !docs.every((x) => DOC_TYPES.some((d) => d.code === x))) return `${n}-р мөр: баримтын төрлийг сонгоно уу / 第 ${n} 行：请勾选凭证类型`;
    it.doc_types = docs;
    it.has_ebarimt = docs.includes('VAT') || docs.includes('EBARIMT');
    if (docs.includes('OTHER') && !String(it.no_receipt_reason || '').trim()) return `${n}-р мөр: «Бусад» баримтыг тайлбарлана уу / 第 ${n} 行：选了「其他」请写说明`;
    if (it.photo_ids != null && (!Array.isArray(it.photo_ids) || it.photo_ids.length > 10 || !it.photo_ids.every((x) => Number.isInteger(x))))
      return `${n}-р мөр: зураг 10-аас ихгүй / 第 ${n} 行：照片最多 10 张`;
    if (false) return `${n}-р мөр: баримтгүй шалтгаанаа бичнэ үү / 第 ${n} 行：没有发票请说明原因`;
  }
  return null;
}

async function saveItems(client, claimId, items, userId) {
  await client.query('DELETE FROM claim_items WHERE claim_id=$1', [claimId]);
  // 先把这张单原来的照片解除关联，再按本次提交重新关联（没再用到的照片会被自动清理）
  await client.query('UPDATE photos SET claim_id=NULL, item_seq=NULL, created_at=NOW() WHERE claim_id=$1', [claimId]);
  let total = 0;
  for (const [i, it] of items.entries()) {
    const amt = Math.round(Number(it.amount) * 100) / 100;
    total += amt;
    await client.query(
      'INSERT INTO claim_items (claim_id, seq, summary, amount, has_ebarimt, no_receipt_reason, expense_date, category, doc_types) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [claimId, i + 1, String(it.summary).trim(), amt, it.has_ebarimt, it.doc_types.includes('OTHER') ? String(it.no_receipt_reason).trim() : null, it.expense_date, it.category, it.doc_types]
    );
    if (Array.isArray(it.photo_ids) && it.photo_ids.length)
      await client.query('UPDATE photos SET claim_id=$1, item_seq=$2 WHERE id = ANY($3) AND user_id=$4 AND claim_id IS NULL', [claimId, i + 1, it.photo_ids, userId]);
  }
  // 报销单上的「归属」= 第一笔费用的归属（列表显示用）
  await client.query('UPDATE claims SET total=$1, category=$2 WHERE id=$3', [Math.round(total * 100) / 100, items[0].category || '', claimId]);
}

async function rememberAccount(client, userId, bank, name, no) {
  await client.query(
    `INSERT INTO bank_accounts (user_id, bank, account_name, account_no) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id, bank, account_no, account_name) DO UPDATE SET use_count = bank_accounts.use_count + 1, last_used = NOW()`,
    [userId, bank, name, no]
  );
}

// 能看这张报销单：本公司审批人/老板/管理员、申请人本人、被转发的人、参与过审批的人
async function canViewClaim(user, claim) {
  if (canAccess(user, claim.company) && (claim.applicant_id === user.id || canSeeAll(user, claim.company))) return true;
  if (claim.fwd_user_id === user.id) return true;
  const r = await pool.query('SELECT 1 FROM approvals WHERE claim_id=$1 AND user_id=$2 LIMIT 1', [claim.id, user.id]);
  return r.rows.length > 0;
}

async function getClaim(id) {
  const c = await pool.query('SELECT * FROM claims WHERE id=$1', [id]);
  if (!c.rows[0]) return null;
  const items = await pool.query("SELECT seq, summary, amount, has_ebarimt, no_receipt_reason, doc_types, to_char(expense_date,'YYYY-MM-DD') AS expense_date, category FROM claim_items WHERE claim_id=$1 ORDER BY seq", [id]);
  const ph = await pool.query('SELECT id, item_seq FROM photos WHERE claim_id=$1 ORDER BY id', [id]);
  for (const it of items.rows) it.photos = ph.rows.filter((p) => p.item_seq === it.seq).map((p) => p.id);
  const hist = await pool.query('SELECT step, action, user_name, comment, created_at, fwd_after, target_name FROM approvals WHERE claim_id=$1 ORDER BY id', [id]);
  // 当前这一轮（最后一次提交之后）的审批记录
  let start = 0;
  hist.rows.forEach((h, i) => { if (h.action === 'submitted' || h.action === 'resubmitted') start = i; });
  const round = hist.rows.slice(start);
  const chain = STEPS.map((s) => {
    const done = round.filter((h) => h.step === s.step && h.action !== 'submitted' && h.action !== 'resubmitted').pop();
    return { ...s, done: done || null };
  });
  // 转发加签记录（本轮）
  const forwards = [];
  round.forEach((h, i) => {
    if (h.action !== 'forwarded') return;
    const res = round.slice(i + 1).find((x) => x.user_name === h.target_name && (x.action === 'fwd_approved' || (x.action === 'rejected' && x.fwd_after != null)));
    const pending = !res && c.rows[0].fwd_user_name === h.target_name && !round.slice(i + 1).some((x) => x.action === 'forwarded');
    forwards.push({ after: h.fwd_after, by: h.user_name, to: h.target_name, at: h.created_at, state: res ? res.action : (pending ? 'pending' : 'skipped'), done_at: res ? res.created_at : null, comment: res ? res.comment : null });
  });
  return { ...c.rows[0], items: items.rows, history: hist.rows, chain, forwards };
}

app.post('/api/claims', auth, wrap(async (req, res) => {
  const b = req.body;
  const company = b.company;
  if (!canAccess(req.user, company)) return err(res, 403, 'Эрхгүй', '无权限');
  const v = validateClaim(b, company);
  if (v) return res.status(400).json({ error: v });
  const no = normNo(b.account_no);
  const name = normName(b.account_name);
  const warnings = await accountWarnings(req.user.id, b.bank, name, no);
  if (warnings.length && !b.confirm_warning) return res.status(409).json({ warnings });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['claimno-' + company]);
    const year = new Date().getFullYear();
    const prefix = `${company}-${year}-`;
    const m = await client.query("SELECT claim_no FROM claims WHERE claim_no LIKE $1 ORDER BY claim_no DESC LIMIT 1", [prefix + '%']);
    const seq = m.rows[0] ? parseInt(m.rows[0].claim_no.slice(prefix.length), 10) + 1 : 1;
    const claimNo = prefix + String(seq).padStart(4, '0');
    const ins = await client.query(
      `INSERT INTO claims (company, claim_no, applicant_id, applicant_name, category, bank, account_name, account_no, account_warning, note, status, step, currency)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending_finance',1,$11) RETURNING id`,
      [company, claimNo, req.user.id, req.user.name, b.items[0].category || '', b.bank, name, no, warnings.join('\n') || null, (b.note || '').trim() || null, b.currency]
    );
    const id = ins.rows[0].id;
    await saveItems(client, id, b.items, req.user.id);
    await client.query("INSERT INTO approvals (claim_id, step, action, user_id, user_name) VALUES ($1,0,'submitted',$2,$3)", [id, req.user.id, req.user.name]);
    await rememberAccount(client, req.user.id, b.bank, name, no);
    await client.query('COMMIT');
    res.json({ id, claim_no: claimNo });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

// 被退回后修改并重新提交
app.put('/api/claims/:id', auth, wrap(async (req, res) => {
  const claim = await getClaim(req.params.id);
  if (!claim) return err(res, 404, 'Олдсонгүй', '找不到');
  if (claim.applicant_id !== req.user.id) return err(res, 403, 'Зөвхөн өөрийн хүсэлтийг засна', '只能修改自己的申请');
  if (!['rejected', 'withdrawn'].includes(claim.status)) return err(res, 400, 'Зөвхөн буцаагдсан эсвэл буцаан татсан хүсэлтийг засна', '只有被退回或已撤回的申请才能修改');
  const b = req.body;
  const v = validateClaim(b, claim.company);
  if (v) return res.status(400).json({ error: v });
  const no = normNo(b.account_no);
  const name = normName(b.account_name);
  const warnings = await accountWarnings(req.user.id, b.bank, name, no);
  if (warnings.length && !b.confirm_warning) return res.status(409).json({ warnings });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE claims SET currency=$7, bank=$1, account_name=$2, account_no=$3, account_warning=$4, note=$5,
       status='pending_finance', step=1, paid_at=NULL, fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$6`,
      [b.bank, name, no, warnings.join('\n') || null, (b.note || '').trim() || null, claim.id, b.currency]
    );
    await saveItems(client, claim.id, b.items, req.user.id);
    await client.query("INSERT INTO approvals (claim_id, step, action, user_id, user_name) VALUES ($1,0,'resubmitted',$2,$3)", [claim.id, req.user.id, req.user.name]);
    await rememberAccount(client, req.user.id, b.bank, name, no);
    await client.query('COMMIT');
    res.json({ id: claim.id });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

app.get('/api/claims', auth, wrap(async (req, res) => {
  const company = req.query.company;
  if (!canAccess(req.user, company)) return err(res, 403, 'Эрхгүй', '无权限');
  const scope = req.query.scope || 'mine';
  const where = ['company=$1'];
  const params = [company];
  if (scope === 'todo') {
    const sts = STEPS.filter((s) => hasRole(req.user, company, s.role)).map((s) => s.status);
    params.push(sts, req.user.id);
    where.push(`((fwd_user_id IS NULL AND status = ANY($${params.length - 1})) OR fwd_user_id = $${params.length})`);
  } else if (scope === 'all' && canSeeAll(req.user, company)) {
    // 全部
  } else {
    params.push(req.user.id);
    where.push(`applicant_id=$${params.length}`);
  }
  if (req.query.status) { params.push(req.query.status); where.push(`status=$${params.length}`); }
  if (req.query.month) { params.push(req.query.month); where.push(`to_char(created_at AT TIME ZONE 'Asia/Ulaanbaatar','YYYY-MM')=$${params.length}`); }
  if (req.query.q) {
    params.push('%' + req.query.q + '%');
    where.push(`(claim_no ILIKE $${params.length} OR applicant_name ILIKE $${params.length} OR EXISTS (SELECT 1 FROM claim_items i WHERE i.claim_id=claims.id AND i.summary ILIKE $${params.length}))`);
  }
  const r = await pool.query(
    `SELECT id, claim_no, applicant_name, category, total, currency, status, step, fwd_user_name, created_at, paid_at, account_warning IS NOT NULL AS has_warning,
      (SELECT summary FROM claim_items i WHERE i.claim_id=claims.id ORDER BY seq LIMIT 1) AS first_summary,
      (SELECT array_agg(DISTINCT i.category) FROM claim_items i WHERE i.claim_id=claims.id) AS categories,
      (SELECT COUNT(*)::int FROM claim_items i WHERE i.claim_id=claims.id) AS item_count,
      (SELECT COUNT(*)::int FROM photos p WHERE p.claim_id=claims.id) AS photo_count
     FROM claims WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 500`,
    params
  );
  res.json(r.rows);
}));

app.get('/api/counts', auth, wrap(async (req, res) => {
  const out = {};
  for (const company of Object.keys(COMPANIES)) {
    if (!canAccess(req.user, company)) continue;
    const sts = STEPS.filter((s) => hasRole(req.user, company, s.role)).map((s) => s.status);
    const todo = (await pool.query('SELECT COUNT(*)::int n FROM claims WHERE company=$1 AND ((fwd_user_id IS NULL AND status=ANY($2)) OR fwd_user_id=$3)', [company, sts, req.user.id])).rows[0].n;
    const rej = (await pool.query("SELECT COUNT(*)::int n FROM claims WHERE company=$1 AND applicant_id=$2 AND status IN ('rejected','withdrawn')", [company, req.user.id])).rows[0].n;
    out[company] = { todo, rejected: rej };
  }
  res.json(out);
}));

app.get('/api/claims/:id', auth, wrap(async (req, res) => {
  const claim = await getClaim(req.params.id);
  if (!claim) return err(res, 404, 'Олдсонгүй', '找不到');
  if (!(await canViewClaim(req.user, claim))) return err(res, 403, 'Эрхгүй', '无权限');
  const cur = STEPS.find((s) => s.status === claim.status);
  claim.can_act = !!cur && (claim.fwd_user_id ? claim.fwd_user_id === req.user.id : hasRole(req.user, claim.company, cur.role));
  const fromStep = claim.fwd_user_id ? STEPS[claim.fwd_after - 1] : cur;
  claim.can_reject = claim.can_act && !!fromStep && fromStep.can_reject;
  claim.can_forward = claim.can_act && mayForwardClaim(req.user, claim, cur);
  const mine = claim.applicant_id === req.user.id;
  claim.can_edit = mine && ['rejected', 'withdrawn'].includes(claim.status);
  claim.can_withdraw = mine && UNPAID_PENDING.includes(claim.status);
  claim.can_cancel = mine && ['rejected', 'withdrawn'].includes(claim.status);
  res.json(claim);
}));

// 转发权限：轮到财务经理、执行经理审批时可以转发；被转发的人里，只有财务经理、执行经理、Boss 可以再转发
// 已取消转发功能（2026-12）：一律不允许转发，按原审批流程走
const FORWARD_ENABLED = false;
function mayForwardClaim(user, claim, cur) {
  if (!FORWARD_ENABLED) return false;
  if (claim.fwd_user_id) return ['finance', 'exec', 'viewer'].some((r) => hasRole(user, claim.company, r));
  return !!cur && ['finance', 'exec'].includes(cur.role);
}

// 用户简要信息（转发选人用）
async function loadBrief(id) {
  const u = await loadUser(id);
  return u ? { id: u.id, name: u.name, user: u } : null;
}

// 审批动作：approve 同意 / reject 退回 / forward 同意并转发给他人加签
// 被转发的人（fwd_user）批完后，回到原来的流程继续
async function act(req, res, kind) {
  const claim = await getClaim(req.params.id);
  if (!claim) return err(res, 404, 'Олдсонгүй', '找不到');
  const cur = STEPS.find((s) => s.status === claim.status);
  if (!cur) return err(res, 400, 'Энэ хүсэлт батлах шатанд биш байна', '该申请不在审批中');
  const viaFwd = !!claim.fwd_user_id;
  if (viaFwd ? claim.fwd_user_id !== req.user.id : !hasRole(req.user, claim.company, cur.role))
    return err(res, 403, 'Та энэ шатыг батлах эрхгүй', '您没有这一步的审批权限');
  const comment = String(req.body.comment || '').trim() || null;
  const fromStep = viaFwd ? STEPS[claim.fwd_after - 1] : cur;
  if (kind === 'reject' && !comment) return err(res, 400, 'Буцаах шалтгаанаа бичнэ үү', '退回请填写原因');
  if (kind === 'reject' && !fromStep.can_reject) return err(res, 400, 'Төлбөр хийгдсэн тул буцаах боломжгүй', '已经付款，不能退回');
  let to = null;
  if (kind === 'forward') {
    if (!mayForwardClaim(req.user, claim, cur)) return err(res, 403, 'Танд дамжуулах эрх байхгүй', '您没有转发权限');
    to = await loadBrief(Number(req.body.to_user_id));
    if (!to || to.id === req.user.id || !canAccess(to.user, claim.company)) return err(res, 400, 'Дамжуулах хүнээ зөв сонгоно уу', '请正确选择转发给谁');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lock = await client.query('SELECT status, fwd_user_id FROM claims WHERE id=$1 FOR UPDATE', [claim.id]);
    if (lock.rows[0].status !== claim.status || (lock.rows[0].fwd_user_id || null) !== (claim.fwd_user_id || null)) {
      await client.query('ROLLBACK'); return err(res, 409, 'Төлөв өөрчлөгдсөн, дахин ачаална уу', '状态已变化，请刷新');
    }
    const log = (step, action, extra = {}) => client.query(
      'INSERT INTO approvals (claim_id, step, action, user_id, user_name, comment, fwd_after, target_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [claim.id, step, action, req.user.id, req.user.name, extra.comment ?? null, extra.after ?? null, extra.target ?? null]);
    let status = claim.status;
    if (kind === 'reject') {
      status = 'rejected';
      await client.query("UPDATE claims SET status='rejected', fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$1", [claim.id]);
      await log(viaFwd ? null : cur.step, 'rejected', { comment, after: viaFwd ? claim.fwd_after : null });
    } else if (viaFwd) {
      await log(null, 'fwd_approved', { comment, after: claim.fwd_after });
      if (to) {
        await client.query('UPDATE claims SET fwd_user_id=$1, fwd_user_name=$2, updated_at=NOW() WHERE id=$3', [to.id, to.name, claim.id]);
        await log(null, 'forwarded', { after: claim.fwd_after, target: to.name });
      } else {
        await client.query('UPDATE claims SET fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$1', [claim.id]);
      }
    } else {
      const nx = STEPS[cur.step]; // 下一步（数组下标 = 当前步骤号）
      status = nx ? nx.status : FINAL_STATUS;
      const step = nx ? nx.step : cur.step;
      await client.query(
        `UPDATE claims SET status=$1, step=$2, fwd_user_id=$3, fwd_user_name=$4, fwd_after=$5, updated_at=NOW() ${cur.action === 'paid' ? ', paid_at=NOW()' : ''} WHERE id=$6`,
        [status, step, to ? to.id : null, to ? to.name : null, to ? cur.step : null, claim.id]);
      await log(cur.step, cur.action, { comment });
      if (to) await log(null, 'forwarded', { after: cur.step, target: to.name });
    }
    await client.query('COMMIT');
    res.json({ ok: true, status });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
app.post('/api/claims/:id/approve', auth, wrap((req, res) => act(req, res, 'approve')));
app.post('/api/claims/:id/reject', auth, wrap((req, res) => act(req, res, 'reject')));
app.post('/api/claims/:id/forward', auth, wrap((req, res) => act(req, res, 'forward')));
// 申请人撤回：审批中任何一步都可以撤回，撤回后修改再提交，从财务经理开始重新审批
app.post('/api/claims/:id/withdraw', auth, wrap(async (req, res) => {
  const comment = String(req.body.comment || '').trim() || null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query('SELECT applicant_id, status FROM claims WHERE id=$1 FOR UPDATE', [req.params.id]);
    const c = r.rows[0];
    if (!c || c.applicant_id !== req.user.id) { await client.query('ROLLBACK'); return err(res, 403, 'Зөвхөн өөрийн хүсэлтийг буцаан татна', '只能撤回自己的申请'); }
    if (!UNPAID_PENDING.includes(c.status)) { await client.query('ROLLBACK'); return err(res, 400, 'Энэ хүсэлтийг буцаан татах боломжгүй (төлөгдсөн эсвэл дууссан)', '该申请已付款或已结束，不能撤回'); }
    await client.query("UPDATE claims SET status='withdrawn', fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$1", [req.params.id]);
    await client.query("INSERT INTO approvals (claim_id, step, action, user_id, user_name, comment) VALUES ($1,NULL,'withdrawn',$2,$3,$4)", [req.params.id, req.user.id, req.user.name, comment]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));
app.post('/api/claims/:id/cancel', auth, wrap(async (req, res) => {
  const claim = await getClaim(req.params.id);
  if (!claim || claim.applicant_id !== req.user.id) return err(res, 403, 'Эрхгүй', '无权限');
  if (!['rejected', 'withdrawn'].includes(claim.status)) return err(res, 400, 'Эхлээд буцаан татна уу', '请先撤回申请，再作废');
  await pool.query("UPDATE claims SET status='cancelled', updated_at=NOW() WHERE id=$1", [claim.id]);
  await pool.query("INSERT INTO approvals (claim_id, step, action, user_id, user_name) VALUES ($1,NULL,'cancelled',$2,$3)", [claim.id, req.user.id, req.user.name]);
  res.json({ ok: true });
}));

// 汇总：按人、按费用归属、按状态（老板/审批人/管理员）
app.get('/api/summary', auth, wrap(async (req, res) => {
  const company = req.query.company;
  if (!canAccess(req.user, company) || !canSeeAll(req.user, company)) return err(res, 403, 'Эрхгүй', '无权限');
  const params = [company];
  params.push(CURRENCIES.some((x) => x.code === req.query.currency) ? req.query.currency : 'MNT');
  let extra = " AND status <> 'cancelled' AND currency=$2";
  if (req.query.month) { params.push(req.query.month); extra += ` AND to_char(created_at AT TIME ZONE 'Asia/Ulaanbaatar','YYYY-MM')=$3`; }
  const PAID = PAID_STATUSES.map((x) => `'${x}'`).join(','), UNP = UNPAID_PENDING.map((x) => `'${x}'`).join(',');
  const aggOf = (amt) => `COUNT(DISTINCT claims.id)::int n, COALESCE(SUM(${amt}),0) total,
    COALESCE(SUM(${amt}) FILTER (WHERE status IN (${PAID})),0) paid,
    COALESCE(SUM(${amt}) FILTER (WHERE status IN (${UNP})),0) pending,
    COALESCE(SUM(${amt}) FILTER (WHERE status IN ('rejected','withdrawn')),0) rejected`;
  const agg = aggOf('total');
  const all = await pool.query(`SELECT ${agg} FROM claims WHERE company=$1 ${extra}`, params);
  const byPerson = await pool.query(`SELECT applicant_name AS k, ${agg} FROM claims WHERE company=$1 ${extra} GROUP BY applicant_name ORDER BY SUM(total) DESC`, params);
  // 按每一笔费用的归属统计
  const byCat = await pool.query(`SELECT i.category AS k, ${aggOf('i.amount')} FROM claim_items i JOIN claims ON claims.id=i.claim_id WHERE company=$1 ${extra.replace(/created_at/g, 'claims.created_at')} GROUP BY i.category ORDER BY SUM(i.amount) DESC`, params);
  const byStatus = await pool.query(`SELECT status AS k, COUNT(*)::int n, COALESCE(SUM(total),0) total FROM claims WHERE company=$1 ${extra} GROUP BY status`, params);
  res.json({ all: all.rows[0], byPerson: byPerson.rows, byCat: byCat.rows, byStatus: byStatus.rows });
}));

// ---------- 照片 ----------
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
app.post('/api/photos', auth, express.raw({ type: PHOTO_TYPES, limit: '6mb' }), wrap(async (req, res) => {
  const mime = (req.headers['content-type'] || '').split(';')[0];
  if (!PHOTO_TYPES.includes(mime) || !Buffer.isBuffer(req.body) || !req.body.length)
    return err(res, 400, 'Зөвхөн JPG/PNG зураг', '只能上传 JPG/PNG 图片');
  const r = await pool.query('INSERT INTO photos (user_id, mime, size, data) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.id, mime, req.body.length, req.body]);
  res.json({ id: r.rows[0].id });
}));
app.get('/api/photos/:id', auth, wrap(async (req, res) => {
  const r = await pool.query(
    'SELECT p.user_id, p.claim_id, p.request_id, p.mime, p.data, c.company, c.applicant_id FROM photos p LEFT JOIN claims c ON c.id=p.claim_id WHERE p.id=$1', [req.params.id]);
  const p = r.rows[0];
  if (!p) return err(res, 404, 'Олдсонгүй', '找不到');
  let ok = p.user_id === req.user.id || (p.company && canAccess(req.user, p.company) && canSeeAll(req.user, p.company));
  if (!ok && p.claim_id) { const c = (await pool.query('SELECT id, company, applicant_id, fwd_user_id FROM claims WHERE id=$1', [p.claim_id])).rows[0]; ok = c && (await canViewClaim(req.user, c)); }
  if (!ok && p.request_id) ok = await reqApi.canViewRequestId(req.user, p.request_id);
  if (!ok) return err(res, 403, 'Эрхгүй', '无权限');
  res.setHeader('Content-Type', p.mime);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(p.data);
}));

// Excel(CSV) 导出：审批人/管理员可导出本公司明细
app.get('/api/export.csv', auth, wrap(async (req, res) => {
  const company = req.query.company;
  if (!canAccess(req.user, company) || !canSeeAll(req.user, company)) return err(res, 403, 'Эрхгүй', '无权限');
  const params = [company];
  let extra = '';
  if (req.query.month) { params.push(req.query.month); extra = ` AND to_char(c.created_at AT TIME ZONE 'Asia/Ulaanbaatar','YYYY-MM')=$2`; }
  const r = await pool.query(
    `SELECT c.claim_no, to_char(c.created_at AT TIME ZONE 'Asia/Ulaanbaatar','YYYY-MM-DD') d, c.applicant_name, i.category, c.currency, i.seq, to_char(i.expense_date,'YYYY-MM-DD') ed, i.summary, i.amount,
       i.has_ebarimt, i.no_receipt_reason, i.doc_types, c.bank, c.account_name, c.account_no, c.status,
       to_char(c.paid_at AT TIME ZONE 'Asia/Ulaanbaatar','YYYY-MM-DD') p
     FROM claims c JOIN claim_items i ON i.claim_id=c.id WHERE c.company=$1 ${extra} ORDER BY c.claim_no, i.seq`, params);
  const cat = Object.fromEntries(COMPANIES[company].categories.map((c) => [c.code, `${c.mn} ${c.zh}`]));
  const head = ['Дугаар 单号', 'Огноо 日期', 'Хүсэлт гаргагч 申请人', 'Ангилал 费用归属', 'Валют 币种', '№', 'Зардлын огноо 费用日期', 'Хураангуй 摘要', 'Дүн 金额', 'Баримтын төрөл 凭证类型', 'Тайлбар 说明', 'Банк 银行', 'Дансны нэр 户名', 'Дансны дугаар 账号', 'Төлөв 状态', 'Төлсөн огноо 付款日期'];
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [head.map(q).join(',')];
  for (const x of r.rows) {
    lines.push([x.claim_no, x.d, x.applicant_name, cat[x.category] || x.category, x.currency, x.seq, x.ed, x.summary, x.amount, x.doc_types ? x.doc_types.map((k) => { const d = DOC_TYPES.find((y) => y.code === k); return d ? `${d.mn} ${d.zh}` : k; }).join('; ') : (x.has_ebarimt ? 'И-баримт 有' : 'Баримтгүй 无'), x.no_receipt_reason,
      x.bank, x.account_name, "'" + x.account_no, `${STATUS[x.status].mn} ${STATUS[x.status].zh}`, x.p].map(q).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="expense-${company}${req.query.month ? '-' + req.query.month : ''}.csv"`);
  res.send('﻿' + lines.join('\r\n'));
}));

// ---------- 账号管理（管理员） ----------
app.get('/api/users', auth, adminOnly, wrap(async (req, res) => {
  const u = await pool.query('SELECT id, name, is_admin, active, must_change, pending, created_at FROM users ORDER BY pending DESC, id');
  const r = await pool.query('SELECT user_id, company, role FROM user_roles');
  res.json(u.rows.map((x) => {
    const roles = {};
    r.rows.filter((y) => y.user_id === x.id).forEach((y) => (roles[y.company] = roles[y.company] || []).push(y.role));
    return { ...x, roles };
  }));
}));
async function setRoles(client, userId, roles) {
  await client.query('DELETE FROM user_roles WHERE user_id=$1', [userId]);
  for (const [company, list] of Object.entries(roles || {})) {
    if (!COMPANIES[company]) continue;
    for (const role of list) if (ROLES[role]) await client.query('INSERT INTO user_roles VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, company, role]);
  }
}
app.post('/api/users', auth, adminOnly, wrap(async (req, res) => {
  const name = normName(req.body.name);
  const pw = String(req.body.password || '');
  if (!name) return err(res, 400, 'Нэр оруулна уу', '请填写姓名');
  if (pw.length < 6) return err(res, 400, 'Нууц үг 6-аас дээш тэмдэгт', '密码至少 6 位');
  const ex = await pool.query('SELECT 1 FROM users WHERE LOWER(name)=LOWER($1)', [name]);
  if (ex.rows[0]) return err(res, 400, 'Ийм нэртэй хэрэглэгч байна', '该名字已存在，请加区分（如姓氏首字母）');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query('INSERT INTO users (name, password_hash, is_admin, must_change) VALUES ($1,$2,$3,TRUE) RETURNING id', [name, await bcrypt.hash(pw, 10), !!req.body.is_admin]);
    await setRoles(client, r.rows[0].id, req.body.roles);
    await client.query('COMMIT');
    res.json({ id: r.rows[0].id });
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));
app.put('/api/users/:id', auth, adminOnly, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const name = normName(req.body.name);
  if (!name) return err(res, 400, 'Нэр оруулна уу', '请填写姓名');
  const ex = await pool.query('SELECT 1 FROM users WHERE LOWER(name)=LOWER($1) AND id<>$2', [name, id]);
  if (ex.rows[0]) return err(res, 400, 'Ийм нэртэй хэрэглэгч байна', '该名字已存在');
  if (id === req.user.id && (!req.body.is_admin || req.body.active === false)) return err(res, 400, 'Өөрийн админ эрхийг хасах боломжгүй', '不能取消自己的管理员权限');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET name=$1, is_admin=$2, active=$3 WHERE id=$4', [name, !!req.body.is_admin, req.body.active !== false, id]);
    await setRoles(client, id, req.body.roles);
    if (req.body.password) {
      if (String(req.body.password).length < 6) throw Object.assign(new Error('pw'), { user: true });
      await client.query('UPDATE users SET password_hash=$1, must_change=TRUE WHERE id=$2', [await bcrypt.hash(String(req.body.password), 10), id]);
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.user) return err(res, 400, 'Нууц үг 6-аас дээш тэмдэгт', '密码至少 6 位');
    throw e;
  } finally { client.release(); }
}));

app.post('/api/users/:id/approve', auth, adminOnly, wrap(async (req, res) => {
  await pool.query('UPDATE users SET pending=FALSE WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));
app.post('/api/users/:id/reject', auth, adminOnly, wrap(async (req, res) => {
  const r = await pool.query('DELETE FROM users WHERE id=$1 AND pending RETURNING id', [req.params.id]);
  if (!r.rows[0]) return err(res, 400, 'Зөвхөн хүлээгдэж буй бүртгэлийг устгана', '只能拒绝待批准的注册');
  res.json({ ok: true });
}));

// ---------- 出库 / 采购 / 其他审批 ----------
reqApi = require('./requests')(app, { pool, auth, wrap, err, canAccess, hasRole, loadUser });

// ---------- 前端页面 ----------
// 前端文件可以放在 public 文件夹里，也可以直接放在根目录（GitHub 网页上传时常见）
const fs = require('fs');
const PUB = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public') : __dirname;
const FRONT = ['app.js', 'style.css', 'sw.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
app.get(FRONT.map((f) => '/' + f), (req, res) => res.sendFile(path.join(PUB, req.path.slice(1))));
app.get(['/', '/aj', '/be', '/gw', '/AJ', '/BE', '/GW', '/index.html'], (req, res) => res.sendFile(path.join(PUB, 'index.html')));

// 请求格式错误等：只返回简短错误，不暴露程序细节
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const code = e.status || e.statusCode || 500;
  if (code >= 500) console.error(e);
  res.status(code).json({ error: code === 413 ? 'Файл хэт том / 文件太大' : 'Хүсэлт буруу / 请求格式错误' });
});

const PORT = process.env.PORT || 3000;
init().then(() => app.listen(PORT, () => console.log('Даалгавар Батлах систем 已启动 / ажиллаж байна :' + PORT)))
  .catch((e) => { console.error('数据库初始化失败', e); process.exit(1); });
