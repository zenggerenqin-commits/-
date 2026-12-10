// 出库审批 / 采购审批 / 其他审批（三家公司通用）
// 流程在提交时确定并保存在 requests.flow 里；每一步都可以「同意并转发给他人加签」
const { CURRENCIES, COMPANIES, PRODUCTS, OTHER_PRODUCT, OUT_PURPOSES, ORIGINS, REQ_TYPES, buildFlow } = require('./config');

module.exports = function mountRequests(app, ctx) {
  const { pool, auth, wrap, err, canAccess, hasRole, loadUser } = ctx;
  const SEE_ALL_ROLES = ['finance', 'exec', 'accountant', 'viewer'];
  // 转交他人审批：只用于「其他审批」。执行经理审批之前，先转给别人审批；
  // 那个人同意后，单子回到执行经理这里，由执行经理最后审批。被转交的人不能再转。
  const mayForward = (user, r) => r.type === 'OTH' && !r.fwd_user_id && r.status === 'pending' && r.flow[r.step_idx].role === 'exec';

  const canSeeAllType = (user, company, type) =>
    canAccess(user, company) && (user.is_admin || SEE_ALL_ROLES.some((r) => hasRole(user, company, r)) || REQ_TYPES[type].see.some((r) => hasRole(user, company, r)));

  async function canView(user, r) {
    if (r.applicant_id === user.id || r.fwd_user_id === user.id) return true;
    if (canSeeAllType(user, r.company, r.type)) return true;
    const cur = r.status === 'pending' ? r.flow[r.step_idx] : null;
    if (cur && cur.role !== 'applicant' && hasRole(user, r.company, cur.role)) return true;
    const x = await pool.query('SELECT 1 FROM request_actions WHERE request_id=$1 AND user_id=$2 LIMIT 1', [r.id, user.id]);
    return x.rows.length > 0;
  }
  async function canViewRequestId(user, id) {
    const r = (await pool.query('SELECT * FROM requests WHERE id=$1', [id])).rows[0];
    return !!r && canView(user, r);
  }
  const canCreate = (user, company, type) => canAccess(user, company) && (!REQ_TYPES[type].creator || hasRole(user, company, REQ_TYPES[type].creator));

  // 当前这一步谁可以操作
  function isActor(user, r) {
    if (r.status !== 'pending') return false;
    if (r.fwd_user_id) return r.fwd_user_id === user.id;
    const cur = r.flow[r.step_idx];
    return cur.role === 'applicant' ? r.applicant_id === user.id : hasRole(user, r.company, cur.role);
  }

  const num = (v) => (v === '' || v == null ? null : Number(v));
  function clean(company, type, d) {
    const cr = cleanInner(company, type, d);
    if (cr.e) return cr;
    const cur = type === 'OUT' ? 'MNT' : (d.currency || 'MNT'); // 销售出库一律用蒙图
    if (!CURRENCIES.some((x) => x.code === cur)) return { e: 'Валют буруу / 币种不正确' };
    cr.data.currency = cur;
    return cr;
  }
  function cleanInner(company, type, d) {
    const t = (v, max = 500) => String(v ?? '').trim().slice(0, max);
    if (type === 'OTH') {
      const out = { title: t(d.title, 200), content: t(d.content, 4000), amount: num(d.amount) };
      if (!out.title) return { e: 'Гарчиг бичнэ үү / 请填写标题' };
      if (!out.content) return { e: 'Агуулга бичнэ үү / 请填写内容' };
      if (out.amount != null && !(out.amount >= 0)) return { e: 'Дүн буруу / 金额不正确' };
      return { data: out, total: out.amount || 0 };
    }
    const items = Array.isArray(d.items) ? d.items : [];
    if (!items.length) return { e: 'Дор хаяж нэг мөр оруулна уу / 至少填写一行' };
    if (items.length > 50) return { e: 'Хэт олон мөр / 行数太多' };
    const outItems = [];
    let total = 0;
    for (const [i, it] of items.entries()) {
      const n = i + 1;
      const o = { name: t(it.name, 200), spec: t(it.spec, 200), qty: num(it.qty), unit: t(it.unit, 30), price: num(it.price), note: t(it.note, 300) };
      if (type === 'OUT') {
        const p = (PRODUCTS[company] || []).find((x) => x.code === it.product) || (it.product === 'OTHER' ? OTHER_PRODUCT : null);
        if (!p) return { e: `${n}-р мөр: бараа сонгоно уу / 第 ${n} 行：请选择产品` };
        o.product = p.code;
        if (!p.free) { o.name = `${p.mn} / ${p.zh}`; o.unit = p.unit ? `${p.unit.mn} / ${p.unit.zh}` : o.unit; }
        if (p.free && !o.name) return { e: `${n}-р мөр: барааны нэр бичнэ үү / 第 ${n} 行：请填写物品名称` };
        if (p.spec && !p.free && !o.spec) return { e: `${n}-р мөр: хэмжээ, нэрийг бичнэ үү / 第 ${n} 行：请填写纸箱尺寸和名称` };
      } else if (!o.name) return { e: `${n}-р мөр: барааны нэр бичнэ үү / 第 ${n} 行：请填写物品名称` };
      if (!(o.qty > 0)) return { e: `${n}-р мөр: тоо хэмжээ буруу / 第 ${n} 行：数量不正确` };
      if (!o.unit) return { e: `${n}-р мөр: нэгж бичнэ үү / 第 ${n} 行：请填写单位` };
      if (o.price != null && !(o.price >= 0)) return { e: `${n}-р мөр: үнэ буруу / 第 ${n} 行：单价不正确` };
      o.amount = o.price != null ? Math.round(o.qty * o.price * 100) / 100 : null;
      total += o.amount || 0;
      outItems.push(o);
    }
    if (type === 'OUT') {
      const out = { items: outItems, receiver: t(d.receiver, 200), purpose: t(d.purpose, 20), note: t(d.note, 1000) };
      if (!out.receiver) return { e: 'Харилцагчаа сонгоно уу / 请选择客户' };
      if (!OUT_PURPOSES.some((x) => x.code === out.purpose)) return { e: 'Зориулалт сонгоно уу / 请选择出库用途' };
      // 销售出库必须填单价（金额）；其他用途可以不填
      if (out.purpose === 'SALE') {
        const bad = outItems.findIndex((it) => !(it.price > 0));
        if (bad >= 0) return { e: `${bad + 1}-р мөр: борлуулалтад нэгжийн үнийг заавал бичнэ / 第 ${bad + 1} 行：销售出库必须填写单价` };
      }
      return { data: out, total };
    }
    const out = { items: outItems, origin: t(d.origin, 10), country: t(d.country, 100), supplier: t(d.supplier, 200), reason: t(d.reason, 2000), need_date: t(d.need_date, 10), note: t(d.note, 1000) };
    const o = ORIGINS.find((x) => x.code === out.origin);
    if (!o) return { e: 'Дотоод эсвэл гадаад худалдан авалт эсэхийг сонгоно уу / 请选择国内采购还是国外采购' };
    if (out.origin === 'OTHER' && !out.country) return { e: 'Улсын нэрийг бичнэ үү / 请填写国家名称' };
    if (!out.reason) return { e: 'Худалдан авах шалтгаан бичнэ үү / 请填写采购原因' };
    return { data: out, total };
  }

  // ---------- 客户（Харилцагч） ----------
  const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ');
  async function findCustomer(company, name) {
    const r = await pool.query('SELECT id, name FROM customers WHERE company=$1 AND LOWER(name)=LOWER($2)', [company, normName(name)]);
    return r.rows[0] || null;
  }
  app.get('/api/customers', auth, wrap(async (req, res) => {
    if (!canAccess(req.user, req.query.company)) return err(res, 403, 'Эрхгүй', '无权限');
    const r = await pool.query('SELECT id, name FROM customers WHERE company=$1 ORDER BY LOWER(name)', [req.query.company]);
    res.json(r.rows);
  }));
  app.post('/api/customers', auth, wrap(async (req, res) => {
    const { company } = req.body;
    const name = normName(req.body.name).slice(0, 200);
    if (!canAccess(req.user, company)) return err(res, 403, 'Эрхгүй', '无权限');
    if (name.length < 2) return err(res, 400, 'Харилцагчийн нэрийг бичнэ үү', '请填写客户名称');
    const ex = await findCustomer(company, name);
    if (ex) return res.json({ ...ex, existed: true });
    const r = await pool.query('INSERT INTO customers (company, name, created_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id, name', [company, name, req.user.name]);
    res.json(r.rows[0] || (await findCustomer(company, name)));
  }));
  // 出库单的客户必须在客户名单里
  async function checkCustomer(company, type, data) {
    if (type !== 'OUT') return null;
    const c = await findCustomer(company, data.receiver);
    if (!c) return 'Харилцагчийг жагсаалтаас сонгох эсвэл «Шинэ харилцагч» нэмнэ үү / 请从客户名单中选择，或先「新增客户」';
    data.receiver = c.name; data.customer_id = c.id;
    return null;
  }

  async function linkPhotos(client, reqId, ids, userId) {
    await client.query('UPDATE photos SET request_id=NULL, created_at=NOW() WHERE request_id=$1', [reqId]);
    if (Array.isArray(ids) && ids.length)
      await client.query('UPDATE photos SET request_id=$1 WHERE id = ANY($2) AND user_id=$3 AND claim_id IS NULL AND request_id IS NULL', [reqId, ids.filter(Number.isInteger).slice(0, 20), userId]);
  }

  async function getReq(id) {
    const r = (await pool.query('SELECT * FROM requests WHERE id=$1', [id])).rows[0];
    if (!r) return null;
    const hist = (await pool.query('SELECT step_idx, action, user_name, comment, created_at, fwd_after, target_name FROM request_actions WHERE request_id=$1 ORDER BY id', [id])).rows;
    const photos = (await pool.query('SELECT id FROM photos WHERE request_id=$1 ORDER BY id', [id])).rows.map((x) => x.id);
    let start = 0;
    hist.forEach((h, i) => { if (h.action === 'submitted' || h.action === 'resubmitted') start = i; });
    const round = hist.slice(start);
    const chain = r.flow.map((s, i) => ({ ...s, idx: i, done: round.filter((h) => h.step_idx === i && h.action !== 'submitted' && h.action !== 'resubmitted').pop() || null }));
    const forwards = [];
    round.forEach((h, i) => {
      if (h.action !== 'forwarded') return;
      const res = round.slice(i + 1).find((x) => x.user_name === h.target_name && (x.action === 'fwd_approved' || (x.action === 'rejected' && x.fwd_after != null)));
      const pending = !res && r.fwd_user_name === h.target_name && !round.slice(i + 1).some((x) => x.action === 'forwarded');
      forwards.push({ after: h.fwd_after, by: h.user_name, to: h.target_name, at: h.created_at, note: h.comment, state: res ? res.action : (pending ? 'pending' : 'skipped'), done_at: res ? res.created_at : null, comment: res ? res.comment : null });
    });
    return { ...r, history: hist, chain, forwards, photos };
  }

  // ---------- 列表 ----------
  app.get('/api/requests', auth, wrap(async (req, res) => {
    const { company, type } = req.query;
    if (!canAccess(req.user, company) || !REQ_TYPES[type]) return err(res, 403, 'Эрхгүй', '无权限');
    const scope = req.query.scope || 'mine';
    const where = ['company=$1', 'type=$2'];
    const params = [company, type];
    const P = (v) => { params.push(v); return '$' + params.length; };
    if (scope === 'todo') {
      const roles = req.user.roles[company] || [];
      where.push(`status='pending' AND ((fwd_user_id IS NULL AND (
        (flow->step_idx->>'role') = ANY(${P(roles)}) OR ((flow->step_idx->>'role')='applicant' AND applicant_id=${P(req.user.id)})
      )) OR fwd_user_id=${P(req.user.id)})`);
    } else if (scope === 'all' && canSeeAllType(req.user, company, type)) {
      // 全部
    } else {
      where.push(`applicant_id=${P(req.user.id)}`);
    }
    if (req.query.status) where.push(`status=${P(req.query.status)}`);
    if (req.query.month) where.push(`to_char(created_at AT TIME ZONE 'Asia/Ulaanbaatar','YYYY-MM')=${P(req.query.month)}`);
    if (req.query.q) { const q = P('%' + req.query.q + '%'); where.push(`(req_no ILIKE ${q} OR applicant_name ILIKE ${q} OR data::text ILIKE ${q})`); }
    const r = await pool.query(
      `SELECT id, req_no, type, applicant_name, status, step_idx, flow->step_idx AS cur, fwd_user_name, total, created_at,
        COALESCE(data->>'title', data->'items'->0->>'name') AS first, jsonb_array_length(COALESCE(data->'items','[]'::jsonb)) AS item_count,
        data->>'origin' AS origin, COALESCE(data->>'currency','MNT') AS currency, data->>'receiver' AS receiver,
        (SELECT COUNT(*)::int FROM photos p WHERE p.request_id=requests.id) AS photo_count
       FROM requests WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 500`, params);
    res.json(r.rows);
  }));

  // 各模块待办数量
  async function counts(user) {
    const out = {};
    for (const company of Object.keys(COMPANIES)) {
      if (!canAccess(user, company)) continue;
      const roles = user.roles[company] || [];
      const r = await pool.query(
        `SELECT type,
          COUNT(*) FILTER (WHERE status='pending' AND ((fwd_user_id IS NULL AND ((flow->step_idx->>'role') = ANY($2) OR ((flow->step_idx->>'role')='applicant' AND applicant_id=$3))) OR fwd_user_id=$3))::int todo,
          COUNT(*) FILTER (WHERE applicant_id=$3 AND status IN ('rejected','withdrawn'))::int rejected
         FROM requests WHERE company=$1 GROUP BY type`, [company, roles, user.id]);
      out[company] = Object.fromEntries(Object.keys(REQ_TYPES).map((t) => [t, { todo: 0, rejected: 0 }]));
      for (const x of r.rows) out[company][x.type] = { todo: x.todo, rejected: x.rejected };
    }
    return out;
  }
  app.get('/api/rcounts', auth, wrap(async (req, res) => res.json(await counts(req.user))));

  // ---------- 新建 / 修改后重新提交 ----------
  app.post('/api/requests', auth, wrap(async (req, res) => {
    const { company, type } = req.body;
    if (!REQ_TYPES[type] || !COMPANIES[company]) return err(res, 400, 'Төрөл буруу', '类型不正确');
    if (!canCreate(req.user, company, type)) return err(res, 403, type === 'OUT' ? 'Зөвхөн нярав хүсэлт гаргана' : 'Эрхгүй', type === 'OUT' ? '只有库管可以提出出库申请' : '无权限');
    const c = clean(company, type, req.body.data || {});
    if (c.e) return res.status(400).json({ error: c.e });
    const ce = await checkCustomer(company, type, c.data);
    if (ce) return res.status(400).json({ error: ce });
    const flow = buildFlow(type, c.data);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['reqno-' + company + type]);
      const prefix = `${company}-${type}-${new Date().getFullYear()}-`;
      const m = await client.query('SELECT req_no FROM requests WHERE req_no LIKE $1 ORDER BY req_no DESC LIMIT 1', [prefix + '%']);
      const no = prefix + String(m.rows[0] ? parseInt(m.rows[0].req_no.slice(prefix.length), 10) + 1 : 1).padStart(4, '0');
      const ins = await client.query(
        `INSERT INTO requests (company, type, req_no, applicant_id, applicant_name, status, step_idx, flow, data, total)
         VALUES ($1,$2,$3,$4,$5,'pending',0,$6,$7,$8) RETURNING id`,
        [company, type, no, req.user.id, req.user.name, JSON.stringify(flow), JSON.stringify(c.data), c.total]);
      const id = ins.rows[0].id;
      await linkPhotos(client, id, req.body.photo_ids, req.user.id);
      await client.query("INSERT INTO request_actions (request_id, step_idx, action, user_id, user_name) VALUES ($1,NULL,'submitted',$2,$3)", [id, req.user.id, req.user.name]);
      await client.query('COMMIT');
      res.json({ id, req_no: no });
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }));

  app.put('/api/requests/:id', auth, wrap(async (req, res) => {
    const r = await getReq(req.params.id);
    if (!r) return err(res, 404, 'Олдсонгүй', '找不到');
    if (r.applicant_id !== req.user.id) return err(res, 403, 'Зөвхөн өөрийн хүсэлтийг засна', '只能修改自己的申请');
    if (!['rejected', 'withdrawn'].includes(r.status)) return err(res, 400, 'Зөвхөн буцаагдсан эсвэл буцаан татсан хүсэлтийг засна', '只有被退回或已撤回的申请才能修改');
    const c = clean(r.company, r.type, req.body.data || {});
    if (c.e) return res.status(400).json({ error: c.e });
    const ce = await checkCustomer(r.company, r.type, c.data);
    if (ce) return res.status(400).json({ error: ce });
    const flow = buildFlow(r.type, c.data);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE requests SET data=$1, total=$2, flow=$3, status='pending', step_idx=0, fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$4`,
        [JSON.stringify(c.data), c.total, JSON.stringify(flow), r.id]);
      await linkPhotos(client, r.id, req.body.photo_ids, req.user.id);
      await client.query("INSERT INTO request_actions (request_id, step_idx, action, user_id, user_name) VALUES ($1,NULL,'resubmitted',$2,$3)", [r.id, req.user.id, req.user.name]);
      await client.query('COMMIT');
      res.json({ id: r.id });
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }));

  app.get('/api/requests/:id', auth, wrap(async (req, res) => {
    const r = await getReq(req.params.id);
    if (!r) return err(res, 404, 'Олдсонгүй', '找不到');
    if (!(await canView(req.user, r))) return err(res, 403, 'Эрхгүй', '无权限');
    const mine = r.applicant_id === req.user.id;
    const cur = r.status === 'pending' ? r.flow[r.step_idx] : null;
    const fromStep = r.fwd_user_id ? r.flow[r.fwd_after] : cur;
    r.can_act = isActor(req.user, r);
    r.can_reject = r.can_act && !!fromStep && !fromStep.post;
    r.can_forward = r.can_act && mayForward(req.user, r);
    r.can_edit = mine && ['rejected', 'withdrawn'].includes(r.status);
    r.can_withdraw = mine && r.status === 'pending' && !cur.post;
    r.can_cancel = mine && ['rejected', 'withdrawn'].includes(r.status);
    res.json(r);
  }));

  // ---------- 审批动作 ----------
  async function act(req, res, kind) {
    const r = await getReq(req.params.id);
    if (!r) return err(res, 404, 'Олдсонгүй', '找不到');
    if (r.status !== 'pending') return err(res, 400, 'Энэ хүсэлт батлах шатанд биш байна', '该申请不在审批中');
    if (!isActor(req.user, r)) return err(res, 403, 'Та энэ шатыг батлах эрхгүй', '您没有这一步的审批权限');
    const viaFwd = !!r.fwd_user_id;
    const cur = r.flow[r.step_idx];
    const fromStep = viaFwd ? r.flow[r.fwd_after] : cur;
    const comment = String(req.body.comment || '').trim() || null;
    if (kind === 'reject' && !comment) return err(res, 400, 'Буцаах шалтгаанаа бичнэ үү', '退回请填写原因');
    if (kind === 'reject' && fromStep.post) return err(res, 400, 'Энэ шатанд буцаах боломжгүй', '这一步不能退回');
    let to = null;
    if (kind === 'forward') {
      if (!mayForward(req.user, r)) return err(res, 403, 'Танд дамжуулах эрх байхгүй', '您没有转发权限');
      const u = await loadUser(Number(req.body.to_user_id));
      if (!u || u.id === req.user.id || !canAccess(u, r.company)) return err(res, 400, 'Дамжуулах хүнээ зөв сонгоно уу', '请正确选择转发给谁');
      to = u;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lock = (await client.query('SELECT status, step_idx, fwd_user_id FROM requests WHERE id=$1 FOR UPDATE', [r.id])).rows[0];
      if (lock.status !== r.status || lock.step_idx !== r.step_idx || (lock.fwd_user_id || null) !== (r.fwd_user_id || null)) {
        await client.query('ROLLBACK'); return err(res, 409, 'Төлөв өөрчлөгдсөн, дахин ачаална уу', '状态已变化，请刷新');
      }
      const log = (step, action, x = {}) => client.query(
        'INSERT INTO request_actions (request_id, step_idx, action, user_id, user_name, comment, fwd_after, target_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [r.id, step, action, req.user.id, req.user.name, x.comment ?? null, x.after ?? null, x.target ?? null]);
      let status = 'pending';
      if (kind === 'reject') {
        status = 'rejected';
        await client.query("UPDATE requests SET status='rejected', fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$1", [r.id]);
        await log(viaFwd ? null : r.step_idx, 'rejected', { comment, after: viaFwd ? r.fwd_after : null });
      } else if (viaFwd) {
        await log(null, 'fwd_approved', { comment, after: r.fwd_after });
        if (to) {
          await client.query('UPDATE requests SET fwd_user_id=$1, fwd_user_name=$2, updated_at=NOW() WHERE id=$3', [to.id, to.name, r.id]);
          await log(null, 'forwarded', { after: r.fwd_after, target: to.name });
        } else {
          // 被转交的人同意后，回到原来那一步（执行经理）继续审批
          await client.query('UPDATE requests SET fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$1', [r.id]);
        }
      } else if (to) {
        // 执行经理还没审批，先转给别人审批
        await client.query('UPDATE requests SET fwd_user_id=$1, fwd_user_name=$2, fwd_after=$3, updated_at=NOW() WHERE id=$4', [to.id, to.name, r.step_idx, r.id]);
        await log(null, 'forwarded', { after: r.step_idx, target: to.name, comment });
      } else {
        const next = r.step_idx + 1;
        const last = next >= r.flow.length;
        // 最后一步：直接完成；若同时转发，则等被转发的人同意后再完成
        if (last && !to) status = 'done';
        await client.query('UPDATE requests SET status=$1, step_idx=$2, fwd_user_id=$3, fwd_user_name=$4, fwd_after=$5, updated_at=NOW() WHERE id=$6',
          [status, last ? r.step_idx : next, to ? to.id : null, to ? to.name : null, to ? r.step_idx : null, r.id]);
        await log(r.step_idx, cur.action, { comment });
        if (to) await log(null, 'forwarded', { after: r.step_idx, target: to.name });
      }
      await client.query('COMMIT');
      res.json({ ok: true, status });
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }
  app.post('/api/requests/:id/approve', auth, wrap((req, res) => act(req, res, 'approve')));
  app.post('/api/requests/:id/reject', auth, wrap((req, res) => act(req, res, 'reject')));
  app.post('/api/requests/:id/forward', auth, wrap((req, res) => act(req, res, 'forward')));

  app.post('/api/requests/:id/withdraw', auth, wrap(async (req, res) => {
    const r = await getReq(req.params.id);
    if (!r || r.applicant_id !== req.user.id) return err(res, 403, 'Зөвхөн өөрийн хүсэлтийг буцаан татна', '只能撤回自己的申请');
    if (r.status !== 'pending' || r.flow[r.step_idx].post) return err(res, 400, 'Энэ хүсэлтийг буцаан татах боломжгүй', '该申请已批准或已结束，不能撤回');
    const comment = String(req.body.comment || '').trim() || null;
    const u = await pool.query("UPDATE requests SET status='withdrawn', fwd_user_id=NULL, fwd_user_name=NULL, fwd_after=NULL, updated_at=NOW() WHERE id=$1 AND status='pending' AND step_idx=$2 RETURNING id", [r.id, r.step_idx]);
    if (!u.rows[0]) return err(res, 409, 'Төлөв өөрчлөгдсөн, дахин ачаална уу', '状态已变化，请刷新');
    await pool.query("INSERT INTO request_actions (request_id, step_idx, action, user_id, user_name, comment) VALUES ($1,NULL,'withdrawn',$2,$3,$4)", [r.id, req.user.id, req.user.name, comment]);
    res.json({ ok: true });
  }));
  app.post('/api/requests/:id/cancel', auth, wrap(async (req, res) => {
    const r = await getReq(req.params.id);
    if (!r || r.applicant_id !== req.user.id) return err(res, 403, 'Эрхгүй', '无权限');
    if (!['rejected', 'withdrawn'].includes(r.status)) return err(res, 400, 'Эхлээд буцаан татна уу', '请先撤回申请，再作废');
    await pool.query("UPDATE requests SET status='cancelled', updated_at=NOW() WHERE id=$1", [r.id]);
    await pool.query("INSERT INTO request_actions (request_id, step_idx, action, user_id, user_name) VALUES ($1,NULL,'cancelled',$2,$3)", [r.id, req.user.id, req.user.name]);
    res.json({ ok: true });
  }));

  // 转发选人：能进这家公司的所有在职账号
  app.get('/api/forward-targets', auth, wrap(async (req, res) => {
    const company = req.query.company;
    if (!canAccess(req.user, company)) return err(res, 403, 'Эрхгүй', '无权限');
    const r = await pool.query(
      `SELECT u.id, u.name, u.is_admin, array_agg(r.role) FILTER (WHERE r.role IS NOT NULL) AS roles FROM users u
       LEFT JOIN user_roles r ON r.user_id=u.id AND r.company=$1
       WHERE u.active AND NOT u.pending AND u.id<>$2 GROUP BY u.id ORDER BY u.name`, [company, req.user.id]);
    res.json(r.rows.filter((u) => u.is_admin || (u.roles && u.roles.length)).map((u) => ({ id: u.id, name: u.name, roles: u.roles || [] })));
  }));

  return { canViewRequestId, counts };
};
