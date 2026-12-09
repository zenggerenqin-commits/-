/* 报销审批系统 前端 / Зардал нөхөн олговор батлах систем */
(() => {
'use strict';

const S = { me: null, meta: null, company: null, counts: {}, tab: null, filters: {} };
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = (mn, zh) => `<span class="mn">${mn}</span><span class="zh">${zh}</span>`;
const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ₮';
const fmtDT = (d) => d ? new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).slice(0, 16) : '';
const fmtD = (d) => d ? fmtDT(d).slice(0, 10) : '';
const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// 界面语言：'bi' = 西里尔蒙文 + 中文；'mn' = 纯西里尔蒙文
const isMN = () => ls.get('lang', 'bi') === 'mn';
const L = (mn, zh, sep = ' · ') => (isMN() ? mn : mn + sep + zh);
const tr = (t) => (isMN() ? String(t ?? '').split('\n').map((l) => l.split(' / ')[0]).join('\n') : String(t ?? ''));
const Z = (zh) => `<span class="zh">${zh}</span>`;
const applyLang = () => document.body.classList.toggle('mn-only', isMN());
function setLang(v) { ls.set('lang', v); applyLang(); route(); }
const langSwitch = () => `<div class="seg small langsw"><button type="button" data-lang="mn" class="${isMN() ? 'on' : ''}">Монгол</button><button type="button" data-lang="bi" class="${isMN() ? '' : 'on'}">Монгол + 中文</button></div>`;
const bindLang = () => document.querySelectorAll('[data-lang]').forEach((b) => b.onclick = () => setLang(b.dataset.lang));
applyLang();

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let data = null;
  try { data = await r.json(); } catch {}
  if (r.status === 401 && !url.includes('/login')) { S.me = null; go('#/login'); throw new Error('401'); }
  if (data && Array.isArray(data.warnings)) data.warnings = data.warnings.map(tr);
  if (!r.ok) { const e = new Error(tr((data && data.error) || ('HTTP ' + r.status))); e.status = r.status; e.data = data; throw e; }
  return data;
}
function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}
function modal(html) {
  document.getElementById('modal-box').innerHTML = html;
  document.getElementById('modal').classList.remove('hidden');
}
function closeModal() { document.getElementById('modal').classList.add('hidden'); }
document.getElementById('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

const co = () => S.meta.companies[S.company];
const myRoles = (c = S.company) => (S.me.roles[c] || []);
const isApprover = (c = S.company) => myRoles(c).some((r) => ['finance', 'exec', 'accountant', 'cashier'].includes(r));
const isViewer = (c = S.company) => myRoles(c).includes('viewer');
const canSeeAll = (c = S.company) => S.me.is_admin || isViewer(c) || isApprover(c);
const myCompanies = () => Object.keys(S.meta.companies).filter((c) => S.me.is_admin || myRoles(c).length);
const catName = (code, c = S.company) => { const x = S.meta.companies[c].categories.find((k) => k.code === code); return x ? T(esc(x.mn), esc(x.zh)) : esc(code); };
const statusPill = (s) => `<span class="pill ${s}">${L(S.meta.status[s].mn, S.meta.status[s].zh)}</span>`;

function setTheme() {
  const color = S.company ? co().color : '#1f5fa8';
  document.documentElement.style.setProperty('--c', color);
  document.documentElement.style.setProperty('--c-soft', color + '1a');
  document.querySelector('meta[name=theme-color]').setAttribute('content', color);
}

function topBar(back) {
  const c = co();
  return `<div class="top">
    ${back ? `<button data-go="${back}">‹</button>` : ''}
    <div class="title"><b>${esc(c.mn)}</b><small>${esc(S.me.name)}</small></div>
    ${myCompanies().length > 1 ? `<button data-act="switchco">⇄ ${T('Компани', '公司')}</button>` : ''}
    <button data-act="menu">☰</button>
  </div>`;
}

function bindCommon() {
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  const sw = $app.querySelector('[data-act=switchco]');
  if (sw) sw.onclick = () => go('#/company');
  const m = $app.querySelector('[data-act=menu]');
  if (m) m.onclick = showMenu;
}

function showMenu() {
  modal(`<h3>${esc(S.me.name)}</h3><div class="menu">
    ${myCompanies().length > 1 ? `<button data-m="co">⇄ ${T('Компани солих', '切换公司')}</button>` : ''}
    <button data-m="acct">👤 ${T('Хэрэглэгч солих', '切换账号')}</button>
    <button data-m="pw">🔑 ${T('Нууц үг солих', '修改密码')}</button>
    ${S.me.is_admin ? `<button data-m="admin">⚙ ${T('Хэрэглэгчийн удирдлага', '账号管理')}${S.me.pending_users ? `<span class="badge">${S.me.pending_users}</span>` : ''}</button>` : ''}
    <button data-m="lang">🌐 ${isMN() ? 'Хэл: Монгол → Монгол + 中文' : T('Хэл: зөвхөн Монгол болгох', '切换为纯蒙文界面')}</button>
    <button data-m="install">📱 ${T('Утсанд суулгах заавар', '安装到手机')}</button>
    <button data-m="out">⎋ ${T('Гарах', '退出登录')}</button>
  </div><p><button class="btn ghost block" data-m="x">${T('Хаах', '关闭')}</button></p>`);
  document.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => {
    const k = b.dataset.m; closeModal();
    if (k === 'co') go('#/company');
    if (k === 'pw') go('#/password');
    if (k === 'admin') go('#/admin');
    if (k === 'install') showInstall();
    if (k === 'lang') setLang(isMN() ? 'bi' : 'mn');
    if (k === 'acct' || k === 'out') { await api('POST', '/api/logout'); S.me = null; go('#/login'); }
  });
}

function showInstall() {
  modal(`<h3>${T('Утсанд суулгах', '安装到手机')}</h3>
  <p><b>iPhone (Safari):</b> ${T('Доод талын «Хуваалцах ⬆» → «Нүүр дэлгэцэнд нэмэх»', '点下方「分享 ⬆」→「添加到主屏幕」')}</p>
  <p><b>Android (Chrome):</b> ${T('Баруун дээд «⋮» → «Апп суулгах / Нүүр дэлгэцэнд нэмэх»', '点右上角「⋮」→「安装应用 / 添加到主屏幕」')}</p>
  <p class="zh" style="margin:0">${T('Суулгасны дараа апп шиг нээгдэнэ.', '安装后就像 App 一样从桌面图标打开。')}</p>
  <p><button class="btn block" onclick="document.getElementById('modal').classList.add('hidden')">OK</button></p>`);
}

// ================== 登录 ==================
function viewLogin() {
  setTheme();
  const recent = ls.get('recentUsers', []);
  $app.innerHTML = `<div class="login">
    <div class="logo"><img src="/icon-192.png" alt=""><h1>${T('Зардал нөхөн олговор батлах', '报销审批系统')}</h1></div>
    ${langSwitch()}
    <div class="card">
      ${recent.length ? `<label class="f">${T('Өмнө нэвтэрсэн', '最近登录的账号')}</label><div class="chips">${recent.map((n) => `<button class="chip" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
      <form id="lf">
        <label class="f">${T('Нэр', '姓名（账号）')}</label>
        <input type="text" id="ln" autocomplete="username" autocapitalize="words" required>
        <label class="f">${T('Нууц үг', '密码')}</label>
        <input type="password" id="lp" autocomplete="current-password" required>
        <div id="lerr"></div>
        <p><button class="btn block" type="submit">${T('Нэвтрэх', '登录')}</button></p>
      </form>
    </div>
    <p><button class="btn ghost block" data-go="#/register">${T('Шинэ ажилтан? Бүртгүүлэх', '新员工？注册账号')}</button></p>
  </div>`;
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  bindLang();
  $app.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => { document.getElementById('ln').value = b.dataset.n; $app.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b)); document.getElementById('lp').focus(); });
  document.getElementById('lf').onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('ln').value.trim();
    try {
      await api('POST', '/api/login', { name, password: document.getElementById('lp').value });
      S.me = await api('GET', '/api/me');
      ls.set('recentUsers', [S.me.name, ...recent.filter((n) => n.toLowerCase() !== S.me.name.toLowerCase())].slice(0, 6));
      S.company = null;
      go(S.me.must_change ? '#/password' : '#/company');
    } catch (er) {
      document.getElementById('lerr').innerHTML = `<div class="alert bad">${esc(er.message)}</div>`;
    }
  };
}

// ================== 员工注册 ==================
function viewRegister() {
  S.company = null; setTheme();
  const pref = ((location.pathname.match(/^\/(aj|be|gw)/i) || [])[1] || '').toUpperCase();
  $app.innerHTML = `<div class="login">
    <div class="logo"><img src="/icon-192.png" alt=""><h1>${T('Бүртгүүлэх', '员工注册')}</h1></div>
    <div class="card"><form id="rf">
      <label class="f">${T('Нэр (нэвтрэх нэр)', '姓名（以后用它登录）')}</label>
      <input type="text" id="rn" required autocapitalize="words" placeholder="${L('Жишээ: Болд', '例：Болд')}">
      <p class="zh" style="margin:4px 0 0">${T('Ижил нэртэй хүн байвал овгийн үсгийг нэмнэ (Бат.Д)', '如果有同名的人，名字后面加姓的首字母，如 Бат.Д')}</p>
      <label class="f">${T('Компани', '所在公司')}</label>
      <div class="seg">${Object.values(S.meta.companies).map((c) => `<button type="button" data-rc="${c.code}" class="${pref === c.code ? 'on' : ''}">${esc(c.mn)}<span class="zh">${esc(c.zh)}</span></button>`).join('')}</div>
      <label class="f">${T('Нууц үг (6+)', '密码（至少 6 位）')}</label><input type="password" id="rp1" required autocomplete="new-password">
      <label class="f">${T('Дахин оруулах', '再输一次')}</label><input type="password" id="rp2" required autocomplete="new-password">
      <div id="rerr"></div>
      <p><button class="btn block">${T('Бүртгүүлэх', '提交注册')}</button></p>
    </form></div>
    <p><button class="btn ghost block" data-go="#/login">‹ ${T('Нэвтрэх хуудас', '返回登录')}</button></p>
  </div>`;
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  $app.querySelectorAll('[data-rc]').forEach((b) => b.onclick = () => b.classList.toggle('on'));
  document.getElementById('rf').onsubmit = async (e) => {
    e.preventDefault();
    const bad = (m) => document.getElementById('rerr').innerHTML = `<div class="alert bad">${m}</div>`;
    const p1 = document.getElementById('rp1').value;
    if (p1 !== document.getElementById('rp2').value) return bad(T('Хоёр нууц үг таарахгүй байна', '两次输入的密码不一致'));
    const companies = [...$app.querySelectorAll('[data-rc].on')].map((b) => b.dataset.rc);
    if (!companies.length) return bad(T('Компани сонгоно уу', '请选择公司'));
    try {
      const name = document.getElementById('rn').value.trim();
      await api('POST', '/api/register', { name, password: p1, companies });
      $app.innerHTML = `<div class="login"><div class="card" style="text-align:center">
        <h3>✓ ${T('Бүртгэл илгээгдлээ', '注册已提交')}</h3>
        <p>${T('Админ зөвшөөрсний дараа нэвтэрч болно.', '管理员批准后就可以登录了。')}</p>
        <p><b>${esc(name)}</b></p>
        <button class="btn block" data-go="#/login">${T('Нэвтрэх хуудас', '返回登录')}</button></div></div>`;
      $app.querySelector('[data-go]').onclick = () => go('#/login');
    } catch (er) { bad(esc(er.message)); }
  };
}

// ================== 修改密码 ==================
function viewPassword() {
  setTheme();
  const forced = S.me.must_change;
  $app.innerHTML = `<div class="login"><div class="card">
    <h3>${T('Нууц үг солих', '修改密码')}</h3>
    ${forced ? `<div class="alert info">${T('Анх удаа нэвтэрсэн тул нууц үгээ солино уу.', '首次登录，请先修改密码。')}</div>` : ''}
    <form id="pf">
      <label class="f">${T('Одоогийн нууц үг', '原密码')}</label><input type="password" id="p0" required autocomplete="current-password">
      <label class="f">${T('Шинэ нууц үг (6+)', '新密码（至少 6 位）')}</label><input type="password" id="p1" required autocomplete="new-password">
      <label class="f">${T('Дахин оруулах', '再输一次')}</label><input type="password" id="p2" required autocomplete="new-password">
      <div id="perr"></div>
      <p><button class="btn block">${T('Хадгалах', '保存')}</button></p>
      ${forced ? '' : `<p><button type="button" class="btn ghost block" id="pback">${T('Буцах', '返回')}</button></p>`}
    </form></div></div>`;
  const back = document.getElementById('pback');
  if (back) back.onclick = () => history.back();
  document.getElementById('pf').onsubmit = async (e) => {
    e.preventDefault();
    const p1 = document.getElementById('p1').value;
    if (p1 !== document.getElementById('p2').value) { document.getElementById('perr').innerHTML = `<div class="alert bad">${T('Хоёр нууц үг таарахгүй байна', '两次输入的密码不一致')}</div>`; return; }
    try {
      await api('POST', '/api/me/password', { old_password: document.getElementById('p0').value, new_password: p1 });
      S.me.must_change = false;
      toast('✓ ' + L('Хадгаллаа', '已保存'));
      go(S.company ? '#/c/' + S.company : '#/company');
    } catch (er) { document.getElementById('perr').innerHTML = `<div class="alert bad">${esc(er.message)}</div>`; }
  };
}

// ================== 选择公司 ==================
async function viewCompany() {
  S.company = null; setTheme();
  const list = myCompanies();
  const pref = (location.pathname.match(/^\/(aj|be|gw)/i) || [])[1];
  if (list.length === 1) return go('#/c/' + list[0]);
  if (pref && list.includes(pref.toUpperCase()) && !viewCompany._used) { viewCompany._used = true; return go('#/c/' + pref.toUpperCase()); }
  try { S.counts = await api('GET', '/api/counts'); } catch {}
  $app.innerHTML = `<div class="login">
    <div class="logo"><img src="/icon-192.png" alt=""><h1>${T('Компани сонгох', '选择公司')}</h1><p>${esc(S.me.name)}</p></div>
    ${langSwitch()}
    ${list.length ? list.map((c) => { const x = S.meta.companies[c]; const n = (S.counts[c] || {}).todo || 0;
      return `<button class="co" style="background:${x.color}" data-c="${c}">${esc(x.mn)} ${n ? `<span class="badge">${n}</span>` : ''}${isMN() ? '' : `<small>${esc(x.zh)}</small>`}</button>`; }).join('')
      : `<div class="alert warn">${T('Танд компани хуваарилаагүй байна. Админд хандана уу.', '您还没有被分配到任何公司，请联系管理员。')}</div>`}
    <p><button class="btn ghost block" id="lo">${T('Хэрэглэгч солих', '切换账号')}</button></p>
  </div>`;
  $app.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => go('#/c/' + b.dataset.c));
  bindLang();
  document.getElementById('lo').onclick = async () => { await api('POST', '/api/logout'); S.me = null; go('#/login'); };
}

// ================== 列表 ==================
async function viewList() {
  setTheme();
  const tabs = [];
  if (isApprover()) tabs.push(['todo', T('Батлах', '待我审批')]);
  if (canSeeAll()) tabs.push(['sum', T('Тайлан', '汇总')]);
  if (canSeeAll()) tabs.push(['all', T('Бүгд', '全部')]);
  if (!isViewer() || S.me.is_admin) tabs.splice(isApprover() ? 1 : 0, 0, ['mine', T('Миний хүсэлт', '我的申请')]);
  const saved = ls.get('tab-' + S.company, null);
  if (!S.tab || !tabs.some((t) => t[0] === S.tab)) S.tab = tabs.some((t) => t[0] === saved) ? saved : tabs[0][0];
  try { S.counts = await api('GET', '/api/counts'); if (S.me.is_admin) S.me = await api('GET', '/api/me'); } catch {}
  const cnt = S.counts[S.company] || {};
  const f = S.filters;
  $app.innerHTML = `${topBar()}<div class="wrap">
    ${isViewer() && !S.me.is_admin ? '' : `<p style="margin-top:0"><button class="btn block" data-go="#/c/${S.company}/new">＋ ${T('Шинэ зардлын хүсэлт', '新建报销申请')}</button></p>`}
    ${S.me.pending_users ? `<div class="alert warn" style="cursor:pointer" data-go="#/admin">👤 ${T(S.me.pending_users + ' шинэ бүртгэл зөвшөөрөл хүлээж байна', '有 ' + S.me.pending_users + ' 个新员工注册等待批准')} ›</div>` : ''}
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}${k === 'todo' && cnt.todo ? `<span class="badge">${cnt.todo}</span>` : ''}${k === 'mine' && cnt.rejected ? `<span class="badge">${cnt.rejected}</span>` : ''}</button>`).join('')}</div>
    ${S.tab === 'sum' ? `<div class="filters"><input type="month" id="sm" class="full" value="${esc(f.month || '')}"></div>` : ''}
    ${S.tab === 'all' ? `<div class="filters">
      <select id="fs"><option value="">${L('Бүх төлөв', '全部状态')}</option>${Object.entries(S.meta.status).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${L(v.mn, v.zh)}</option>`).join('')}</select>
      <input type="month" id="fm" value="${esc(f.month || '')}">
      <input type="search" id="fq" class="full" placeholder="${L('Дугаар, нэр, хураангуй', '单号/姓名/摘要')}" value="${esc(f.q || '')}">
      <a class="btn light full" id="fx" href="#">⬇ ${T('Excel татах', '导出 Excel 明细')}</a>
    </div>` : ''}
    <div id="list"><div class="empty">…</div></div>
  </div>`;
  bindCommon();
  $app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; ls.set('tab-' + S.company, S.tab); viewList(); });
  if (S.tab === 'sum') { const sm = document.getElementById('sm'); sm.onchange = () => { f.month = sm.value; loadSummary(); }; return loadSummary(); }
  if (S.tab === 'all') {
    const upd = () => { f.status = fs.value; f.month = fm.value; f.q = fq.value.trim(); loadList(); };
    const fs = document.getElementById('fs'), fm = document.getElementById('fm'), fq = document.getElementById('fq');
    fs.onchange = upd; fm.onchange = upd; let tm; fq.oninput = () => { clearTimeout(tm); tm = setTimeout(upd, 350); };
    document.getElementById('fx').onclick = (e) => { e.preventDefault(); location.href = `/api/export.csv?company=${S.company}${f.month ? '&month=' + f.month : ''}`; };
  }
  loadList();
}
async function loadSummary() {
  const f = S.filters;
  const qs = new URLSearchParams({ company: S.company }); if (f.month) qs.set('month', f.month);
  const d = await api('GET', '/api/summary?' + qs);
  const el = document.getElementById('list'); if (!el) return;
  const a = d.all;
  const tbl = (rows, name) => `<div style="overflow-x:auto"><table class="items" style="font-size:13px"><tr><th>${name}</th><th class="r">${T('Тоо', '笔数')}</th><th class="r">${T('Нийт', '合计')}</th><th class="r">${T('Төлсөн', '已付')}</th><th class="r">${T('Хүлээгдэж', '审批中')}</th></tr>
    ${rows.map((r) => `<tr><td>${r._n}</td><td class="r">${r.n}</td><td class="r">${money(r.total)}</td><td class="r">${money(r.paid)}</td><td class="r">${money(r.pending)}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">—</td></tr>`}</table></div>`;
  el.innerHTML = `<div class="card"><h3>${T('Нийт', '总计')} ${f.month ? esc(f.month) : T('(бүх хугацаа)', '（全部时间）')}</h3>
      <dl class="kv"><dt>${T('Хүсэлтийн тоо', '报销单数')}</dt><dd>${a.n}</dd><dt>${T('Нийт дүн', '总金额')}</dt><dd><b>${money(a.total)}</b></dd>
      <dt>${T('Төлсөн', '已付款')}</dt><dd style="color:var(--ok)">${money(a.paid)}</dd><dt>${T('Батлагдаж байгаа', '审批中')}</dt><dd style="color:var(--c)">${money(a.pending)}</dd><dt>${T('Буцаагдсан', '已退回')}</dt><dd style="color:var(--bad)">${money(a.rejected)}</dd></dl></div>
    <div class="card"><h3>${T('Шат бүрт хүлээгдэж буй', '各审批环节')}</h3>${S.meta.steps.map((s) => { const x = d.byStatus.find((y) => y.k === s.status) || { n: 0, total: 0 }; return `<div class="urow"><span>${T(s.mn, s.zh)}</span><span>${x.n} · ${money(x.total)}</span></div>`; }).join('')}</div>
    <div class="card"><h3>${T('Хүнээр', '按人员')}</h3>${tbl(d.byPerson.map((r) => ({ ...r, _n: esc(r.k) })), T('Нэр', '姓名'))}</div>
    ${co().categories.length ? `<div class="card"><h3>${T('Ангиллаар', '按费用归属')}</h3>${tbl(d.byCat.map((r) => ({ ...r, _n: catName(r.k) })), T('Ангилал', '归属'))}</div>` : ''}
    <p class="zh" style="text-align:center">${T('Дэлгэрэнгүйг «Бүгд» хэсгээс харна', '每一笔的明细和审批情况请看「全部」')}</p>`;
}
async function loadList() {
  const f = S.filters;
  const qs = new URLSearchParams({ company: S.company, scope: S.tab });
  if (S.tab === 'all') { if (f.status) qs.set('status', f.status); if (f.month) qs.set('month', f.month); if (f.q) qs.set('q', f.q); }
  const rows = await api('GET', '/api/claims?' + qs);
  const el = document.getElementById('list');
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<div class="empty">${S.tab === 'todo' ? T('Батлах хүсэлт алга', '暂无待审批') : T('Хүсэлт алга', '暂无记录')}</div>`; return; }
  el.innerHTML = rows.map((r) => `<a class="claim" href="#/c/${S.company}/claim/${r.id}">
    <div class="l1"><span><b>${esc(r.claim_no)}</b> · ${esc(r.applicant_name)}</span><span class="amt">${money(r.total)}</span></div>
    <div class="sum">${esc(r.first_summary || '')}${r.item_count > 1 ? ` <span class="zh">+${r.item_count - 1}</span>` : ''}</div>
    <div class="meta">${statusPill(r.status)}<span>${(r.categories || [r.category]).filter(Boolean).map((k) => catName(k)).join(', ')}</span><span>${fmtD(r.created_at)}</span>${r.photo_count ? `<span>📷 ${r.photo_count}</span>` : ''}${r.has_warning ? `<span style="color:var(--warn)">⚠ ${L('данс', '账号提醒')}</span>` : ''}</div>
  </a>`).join('');
}

// ================== 照片 ==================
async function compressImage(file) {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url; });
    const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.78));
    if (blob) return blob;
  } catch {}
  if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size < 6e6) return file;
  throw new Error(L('Зургийг уншиж чадсангүй', '无法读取这张图片', ' / '));
}
async function uploadPhoto(file) {
  const blob = await compressImage(file);
  const r = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob, credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(tr(data.error || 'HTTP ' + r.status));
  return data.id;
}
function viewPhotos(ids, start) {
  let k = start;
  const show = () => {
    modal(`<div class="viewer"><img src="/api/photos/${ids[k]}" alt="">
      ${ids.length > 1 ? `<div style="display:flex;gap:12px;align-items:center;justify-content:center;margin-top:10px"><button class="btn ghost" id="vp" style="min-width:64px">‹</button><span>${k + 1} / ${ids.length}</span><button class="btn ghost" id="vn" style="min-width:64px">›</button></div>` : ''}
      <div class="actions" style="margin-top:10px"><a class="btn light" href="/api/photos/${ids[k]}" target="_blank">${T('Томоор', '原图')}</a><button class="btn" id="vx">${T('Хаах', '关闭')}</button></div></div>`);
    document.getElementById('vx').onclick = closeModal;
    const p = document.getElementById('vp'), n = document.getElementById('vn');
    if (p) p.onclick = () => { k = (k - 1 + ids.length) % ids.length; show(); };
    if (n) n.onclick = () => { k = (k + 1) % ids.length; show(); };
  };
  show();
}
const thumbs = (ids, all) => ids.length ? `<div class="thumbs">${ids.map((id) => `<div class="th"><img src="/api/photos/${id}" loading="lazy" data-view="${all.indexOf(id)}" alt=""></div>`).join('')}</div>` : '';

// ================== 新建 / 修改 ==================
async function viewForm(editId) {
  setTheme();
  const today = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).slice(0, 10);
  const blank = () => ({ expense_date: '', summary: '', amount: '', has_ebarimt: null, no_receipt_reason: '', photos: [] });
  let uploading = 0;
  let d = { category: '', items: [blank()], bank: '', account_name: '', account_no: '', note: '' };
  if (editId) {
    const c = await api('GET', '/api/claims/' + editId);
    if (!c.can_edit) { toast(L('Засах боломжгүй', '不能修改')); return go(`#/c/${S.company}/claim/${editId}`); }
    d = { category: c.category, items: c.items.map((i) => ({ category: i.category || '', expense_date: i.expense_date || '', summary: i.summary, amount: Number(i.amount), has_ebarimt: i.has_ebarimt, no_receipt_reason: i.no_receipt_reason || '', photos: i.photos || [] })), bank: c.bank, account_name: c.account_name, account_no: c.account_no, note: c.note || '', _last: c };
  }
  const saved = await api('GET', '/api/bank-accounts');
  const cats = co().categories;
  // 旧报销单没有每笔的归属，用整张单的归属补上
  d.items.forEach((it) => { if (!it.category) it.category = d.category || (cats.length === 1 ? cats[0].code : ''); });

  $app.innerHTML = `${topBar('#/c/' + S.company)}<div class="wrap">
    ${editId ? (() => { const rj = d._last.history.filter((h) => h.action === 'rejected' || h.action === 'withdrawn').pop(); if (!rj) return '';
      const who = rj.action === 'withdrawn' ? T('Та буцаан татсан', '您已撤回') : `${T('Буцаасан', '退回')}: <b>${esc(rj.user_name)}</b>`;
      return `<div class="alert ${rj.action === 'withdrawn' ? 'warn' : 'bad'}">${who}${rj.comment ? ' — ' + esc(rj.comment) : ''}<br><small>${T('Дахин илгээхэд эхнээс нь дахин батлагдана.', '重新提交后要从财务经理开始重新审批。')}</small></div>`; })() : ''}
    <div class="card"><h3>1. ${T('Зардлын задаргаа', '费用明细')}</h3>
      <div id="items"></div>
      <button type="button" class="btn light block" id="add">＋ ${T('Мөр нэмэх', '增加一笔')}</button>
      <div class="total"><span>${T('Нийт дүн', '合计')}</span><b id="tot">0 ₮</b></div>
    </div>
    <div class="card"><h3>2. ${T('Хүлээн авах данс', '收款银行账户')}</h3>
      ${saved.length ? `<label class="f" style="margin-top:0">${T('Өмнө ашигласан данс — сонгох', '以前用过的账号，点击选择')}</label>
        <div class="chips" id="saved">${saved.map((a, i) => `<button type="button" class="chip" data-i="${i}">${esc(a.account_name)} · ${esc(a.account_no)}<small>${esc(a.bank)}</small></button>`).join('')}</div>` : ''}
      <label class="f">${T('Банк', '银行')}</label>
      <select id="bank"><option value="">— ${L('Сонгох', '请选择')} —</option>${S.meta.banks.map((b) => `<option ${d.bank === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
      <label class="f">${T('Дансны нэр', '收款户名')}</label>
      <input type="text" id="an" value="${esc(d.account_name)}" list="anlist" autocomplete="off">
      <datalist id="anlist">${[...new Set(saved.map((a) => a.account_name))].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <label class="f">${T('Дансны дугаар', '收款账号')}</label>
      <input type="text" id="ano" inputmode="numeric" value="${esc(d.account_no)}" list="anolist" autocomplete="off">
      <datalist id="anolist">${saved.map((a) => `<option value="${esc(a.account_no)}">${esc(a.account_name)} · ${esc(a.bank)}</option>`).join('')}</datalist>
      <div id="aw"></div>
    </div>
    <div class="card"><h3>3. ${T('Нэмэлт тайлбар', '备注')} <span class="zh">(${T('заавал биш', '选填')})</span></h3>
      <textarea id="note">${esc(d.note)}</textarea>
    </div>
    <div id="ferr"></div>
    <p><button class="btn block" id="submit" style="padding:14px">${editId ? T('Засаад дахин илгээх', '修改后重新提交') : T('Батлуулахаар илгээх', '提交审批')}</button></p>
  </div>`;
  bindCommon();

  const renderItems = () => {
    const box = document.getElementById('items');
    box.innerHTML = d.items.map((it, i) => `<div class="item" data-i="${i}">
      <span class="no">#${i + 1}</span>${d.items.length > 1 ? `<button type="button" class="del" data-del="${i}">✕ ${T('Устгах', '删除')}</button>` : ''}
      ${cats.length ? `<label class="f">${T('Зардлын ангилал', '费用归属')}</label>
      <div class="seg small">${cats.map((c) => `<button type="button" data-icat="${c.code}" class="${it.category === c.code ? 'on' : ''}">${esc(c.mn)}<span class="zh">${esc(c.zh)}</span></button>`).join('')}</div>` : ''}
      <label class="f">${T('Хураангуй', '摘要')}</label><input type="text" data-k="summary" value="${esc(it.summary)}" placeholder="${L('Юунд зарцуулсан', '用途说明')}">
      <div class="row">
        <div><label class="f">${T('Зардал гарсан огноо', '费用产生日期')}</label><input type="date" data-k="expense_date" max="${today()}" value="${esc(it.expense_date)}"></div>
        <div><label class="f">${T('Дүн (₮)', '金额 (₮)')}</label><input type="number" data-k="amount" inputmode="decimal" min="0" step="0.01" value="${esc(it.amount)}"></div>
      </div>
      <label class="f">${T('И-баримт (ebarimt) байгаа юу?', '是否有 ebarimt 电子发票？')}</label>
      <div class="seg small"><button type="button" data-eb="1" class="${it.has_ebarimt === true ? 'on' : ''}">✓ ${T('Тийм', '有')}</button><button type="button" data-eb="0" class="${it.has_ebarimt === false ? 'on no' : ''}">✕ ${T('Үгүй', '没有')}</button></div>
      ${it.has_ebarimt === false ? `<label class="f">${T('Баримтгүй шалтгаан', '没有发票的原因')}</label><input type="text" data-k="no_receipt_reason" value="${esc(it.no_receipt_reason)}" placeholder="${L('Жишээ: хувь хүнээс худалдан авсан', '例：从个人处购买')}">` : ''}
      <label class="f">📷 ${T('Зураг (баримт, бараа г.м.)', '照片（发票、实物等）')} <span class="zh">${T('заавал биш', '选填')}</span></label>
      <div class="thumbs">${it.photos.map((id, k) => `<div class="th"><img src="/api/photos/${id}" data-pv="${k}" alt=""><button type="button" data-rmp="${k}">✕</button></div>`).join('')}
        ${it._up ? `<div class="th add">⏳ ${it._up}</div>` : ''}
        ${it.photos.length < 10 ? `<label class="th add">＋📷<small>${T('Зураг', '照片')}</small><input type="file" accept="image/*" multiple hidden data-up></label>` : ''}</div>
    </div>`).join('');
    box.querySelectorAll('.item').forEach((el) => {
      const i = +el.dataset.i;
      el.querySelectorAll('[data-k]').forEach((inp) => inp.oninput = () => { d.items[i][inp.dataset.k] = inp.value; calc(); });
      el.querySelectorAll('[data-icat]').forEach((b) => b.onclick = () => { d.items[i].category = b.dataset.icat; el.querySelectorAll('[data-icat]').forEach((x) => x.classList.toggle('on', x === b)); });
      el.querySelectorAll('[data-rmp]').forEach((b) => b.onclick = () => { d.items[i].photos.splice(+b.dataset.rmp, 1); renderItems(); });
      el.querySelectorAll('[data-pv]').forEach((im) => im.onclick = () => viewPhotos(d.items[i].photos, +im.dataset.pv));
      const up = el.querySelector('[data-up]');
      if (up) up.onchange = async () => {
        const files = [...up.files].slice(0, 10 - d.items[i].photos.length);
        if (!files.length) return;
        const it = d.items[i];
        uploading += files.length; it._up = (it._up || 0) + files.length; renderItems();
        for (const f of files) {
          try { it.photos.push(await uploadPhoto(f)); } catch (er) { toast(er.message, 4000); }
          uploading--; it._up--; renderItems();
        }
      };
      el.querySelectorAll('[data-eb]').forEach((b) => b.onclick = () => { d.items[i].has_ebarimt = b.dataset.eb === '1'; renderItems(); if (!d.items[i].has_ebarimt) { const r = document.querySelector(`.item[data-i="${i}"] [data-k=no_receipt_reason]`); if (r) r.focus(); } });
      const del = el.querySelector('[data-del]');
      if (del) del.onclick = () => { d.items.splice(i, 1); renderItems(); };
    });
    calc();
  };
  const calc = () => { document.getElementById('tot').textContent = money(d.items.reduce((s, it) => s + (Number(it.amount) || 0), 0)); };
  renderItems();

  document.getElementById('add').onclick = () => { d.items.push({ ...blank(), category: d.items.length ? d.items[d.items.length - 1].category : '' }); renderItems(); const all = document.querySelectorAll('.item [data-k=summary]'); all[all.length - 1].focus(); };

  const bank = document.getElementById('bank'), an = document.getElementById('an'), ano = document.getElementById('ano');
  const check = async () => {
    const box = document.getElementById('aw');
    if (!an.value.trim() || !ano.value.trim()) { box.innerHTML = ''; return []; }
    const r = await api('POST', '/api/bank-accounts/check', { bank: bank.value, account_name: an.value, account_no: ano.value });
    box.innerHTML = r.warnings.length ? `<div class="alert warn">⚠ ${T('Анхааруулга', '账号提醒')}\n${r.warnings.map(esc).join('\n')}</div>` : '';
    return r.warnings;
  };
  let warnedKey = '';
  const checkAndPopup = async () => {
    const w = await check();
    const key = bank.value + '|' + an.value + '|' + ano.value;
    if (w.length && key !== warnedKey) { warnedKey = key; modal(`<h3>⚠ ${T('Дансны мэдээлэл таарахгүй байна', '收款账号与以前记录不一致')}</h3><div class="alert warn">${w.map(esc).join('\n\n')}</div><p class="zh">${T('Дахин шалгана уу.', '请再核对一遍户名和账号。')}</p><p><button class="btn block" id="okw">${T('Ойлголоо', '知道了')}</button></p>`); document.getElementById('okw').onclick = closeModal; }
  };
  an.onchange = checkAndPopup; ano.onchange = checkAndPopup; bank.onchange = check;
  // 输入账号时如果和以前记录完全一致，自动补全户名和银行
  ano.oninput = () => { const m = saved.find((a) => a.account_no === ano.value.replace(/[\s-]/g, '')); if (m && !an.value) { an.value = m.account_name; bank.value = m.bank; } };
  document.querySelectorAll('#saved [data-i]').forEach((b) => b.onclick = () => {
    const a = saved[+b.dataset.i]; bank.value = a.bank; an.value = a.account_name; ano.value = a.account_no;
    document.querySelectorAll('#saved .chip').forEach((x) => x.classList.toggle('on', x === b)); check();
  });
  if (d.account_no) check();

  const submit = async (confirm) => {
    const body = { company: S.company, items: d.items.map((it) => ({ category: it.category, expense_date: it.expense_date, summary: it.summary, amount: Number(it.amount), has_ebarimt: it.has_ebarimt, no_receipt_reason: it.no_receipt_reason, photo_ids: it.photos })),
      bank: bank.value, account_name: an.value, account_no: ano.value, note: document.getElementById('note').value, confirm_warning: !!confirm };
    if (body.items.some((it) => it.has_ebarimt === null)) body.items = body.items.map((it) => ({ ...it, has_ebarimt: it.has_ebarimt === null ? undefined : it.has_ebarimt }));
    if (uploading > 0) { toast(L('Зураг хуулж байна, түр хүлээнэ үү', '照片还在上传，请稍等')); return; }
    const btn = document.getElementById('submit'); btn.disabled = true;
    try {
      const r = editId ? await api('PUT', '/api/claims/' + editId, body) : await api('POST', '/api/claims', body);
      closeModal();
      toast('✓ ' + L('Илгээлээ', '已提交'));
      go(`#/c/${S.company}/claim/${r.id}`);
    } catch (er) {
      btn.disabled = false;
      if (er.status === 409 && er.data && er.data.warnings) {
        modal(`<h3>⚠ ${T('Дансны мэдээлэл өмнөхөөс өөр байна', '收款账号与以前记录不一致')}</h3>
          <div class="alert warn">${er.data.warnings.map(esc).join('\n\n')}</div>
          <p class="zh">${T('Үргэлжлүүлбэл энэ анхааруулга батлагчдад харагдана.', '如果继续提交，这条提醒会显示给所有审批人。')}</p>
          <div class="actions"><button class="btn ghost" id="wb">${T('Буцаж засах', '返回修改')}</button><button class="btn bad" id="wc">${T('Зөв, үргэлжлүүлэх', '确认无误，继续提交')}</button></div>`);
        document.getElementById('wb').onclick = closeModal;
        document.getElementById('wc').onclick = () => submit(true);
      } else {
        document.getElementById('ferr').innerHTML = `<div class="alert bad">${esc(er.message)}</div>`;
        document.getElementById('ferr').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };
  document.getElementById('submit').onclick = () => submit(false);
}

// ================== 详情 / 审批 ==================
function chainHtml(c) {
  const failedStep = c.status === 'rejected' ? (c.chain.find((s) => s.done && s.done.action === 'rejected') || {}).step : null;
  return `<div class="chain">${c.chain.map((s) => {
    const dn = s.done;
    let cls = '', body = '';
    if (dn && dn.action === 'rejected') { cls = 'rej'; body = `<span class="stamp rej">${esc(dn.user_name)} REJECTED</span><div class="when">${fmtDT(dn.created_at)} — ${esc(dn.comment || '')}</div>`; }
    else if (dn) { cls = 'done'; body = `<span class="stamp">${esc(dn.user_name)} ${s.stamp}</span><div class="when">${fmtDT(dn.created_at)}${dn.comment ? ' — ' + esc(dn.comment) : ''}</div>`; }
    else if (c.status === s.status) { cls = 'cur'; body = `<div class="when">${T('Хүлээгдэж байна…', '等待中…')}</div>`; }
    else if (failedStep && s.step > failedStep) body = '';
    return `<div class="st ${cls}"><div class="dot">${dn ? (cls === 'rej' ? '✕' : '✓') : s.step}</div><div class="who">${T(s.mn, s.zh)}${body}</div></div>`;
  }).join('')}</div>`;
}

async function viewClaim(id) {
  setTheme();
  const c = await api('GET', '/api/claims/' + id);
  const curStep = S.meta.steps.find((s) => s.status === c.status);
  const isCashier = curStep && curStep.role === 'cashier';
  const allPh = c.items.flatMap((i) => i.photos || []);
  const hasCats = S.meta.companies[c.company].categories.length > 0;
  const actMap = { submitted: ['Илгээсэн', '提交'], resubmitted: ['Дахин илгээсэн', '重新提交'], approved: ['Баталсан', '审批通过'], rejected: ['Буцаасан', '退回'], paid: ['Төлсөн', '已付款'], booked: ['Бүртгэлд авсан', '已入账'], archived: ['Архивласан', '已归档'], cancelled: ['Цуцалсан', '作废'], withdrawn: ['Буцаан татсан', '撤回'] };
  $app.innerHTML = `${topBar('#/c/' + S.company)}<div class="wrap">
    <div class="card">
      <div class="l1" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b style="font-size:17px">${esc(c.claim_no)}</b>${statusPill(c.status)}</div>
      <dl class="kv" style="margin:12px 0 0">
        <dt>${T('Хүсэлт гаргагч', '申请人')}</dt><dd>${esc(c.applicant_name)}</dd>
        <dt>${T('Огноо', '日期')}</dt><dd>${fmtDT(c.created_at)}</dd>
        ${hasCats ? `<dt>${T('Ангилал', '费用归属')}</dt><dd>${[...new Set(c.items.map((i) => i.category || c.category))].map((k) => catName(k, c.company)).join('<br>')}</dd>` : ''}
        <dt>${T('Нийт дүн', '合计')}</dt><dd style="font-size:18px;color:var(--c)"><b>${money(c.total)}</b></dd>
      </dl>
    </div>
    <div class="card"><h3>${T('Зардлын задаргаа', '费用明细')}</h3>
      <table class="items"><tr><th>№</th><th>${T('Огноо', '日期')}</th><th>${T('Хураангуй', '摘要')}</th><th>ebarimt</th><th class="r">${T('Дүн', '金额')}</th></tr>
      ${c.items.map((i) => `<tr><td>${i.seq}</td><td style="white-space:nowrap">${esc(i.expense_date || '—')}</td><td>${esc(i.summary)}${hasCats ? `<div style="font-size:12px;color:var(--c)">${catName(i.category || c.category, c.company)}</div>` : ''}${!i.has_ebarimt ? `<div class="zh" style="margin:0;color:var(--warn)">${T('Шалтгаан', '原因')}: ${esc(i.no_receipt_reason)}</div>` : ''}</td><td>${i.has_ebarimt ? '✓ ' + T('Тийм', '有') : '<span style="color:var(--warn)">✕ ' + T('Үгүй', '无') + '</span>'}</td><td class="r">${money(i.amount)}</td></tr>${i.photos && i.photos.length ? `<tr class="phrow"><td></td><td colspan="4">${thumbs(i.photos, allPh)}</td></tr>` : ''}`).join('')}
      <tr><td></td><td></td><td><b>${T('Нийт', '合计')}</b></td><td></td><td class="r"><b>${money(c.total)}</b></td></tr></table>
      ${c.note ? `<p><b>${T('Тайлбар', '备注')}:</b> ${esc(c.note)}</p>` : ''}
    </div>
    <div class="card"><h3>${T('Хүлээн авах данс', '收款账户')}</h3>
      <dl class="kv"><dt>${T('Банк', '银行')}</dt><dd>${esc(c.bank)}</dd><dt>${T('Дансны нэр', '户名')}</dt><dd>${esc(c.account_name)}</dd><dt>${T('Дансны дугаар', '账号')}</dt><dd style="font-size:16px;letter-spacing:.5px"><b>${esc(c.account_no)}</b> <button class="chip" id="cp" style="padding:2px 8px">${T('Хуулах', '复制')}</button></dd></dl>
      ${c.account_warning ? `<div class="alert warn">⚠ ${T('Дансны анхааруулга (хүсэлт гаргагч баталгаажуулсан)', '账号提醒（申请人已确认继续提交）')}\n${esc(tr(c.account_warning))}</div>` : ''}
    </div>
    <div class="card"><h3>${T('Батлах явц', '审批进度')}</h3>${chainHtml(c)}</div>
    ${c.can_act ? `<div class="card"><h3>${T(curStep.mn, curStep.zh)}: ${T(curStep.btn_mn, curStep.btn_zh)}</h3>
      ${isCashier ? `<div class="alert info">${T('Дээрх данс руу шилжүүлсний дараа «Төлбөр хийсэн» дарна уу.', '按上面的收款账户转账后，再点「确认已付款」。')}</div>` : ''}
      ${curStep.step === 5 ? `<div class="alert info">${T('Хэвлэсэн хуудсыг архивт хийсний дараа дарна уу.', '把打印好的报销单放进档案后，再点「确认已归档」。')}</div>` : ''}
      <textarea id="cm" placeholder="${c.can_reject ? L('Тайлбар (буцаах бол заавал)', '意见（退回时必填）') : L('Тайлбар', '备注')}"></textarea>
      <div class="actions" style="margin-top:10px">${c.can_reject ? `<button class="btn bad" id="rj">✕ ${T('Буцаах', '退回')}</button>` : ''}<button class="btn ok" id="ap">✓ ${T(curStep.btn_mn, curStep.btn_zh)}</button></div>
    </div>` : ''}
    <div class="actions" style="margin-bottom:12px">
      ${c.can_edit ? `<button class="btn" data-go="#/c/${S.company}/edit/${c.id}">✎ ${T('Засаад дахин илгээх', '修改并重新提交')}</button>` : ''}
      <button class="btn light" data-go="#/c/${S.company}/print/${c.id}">🖨 ${T('Хэвлэх хуудас', '打印报销单')}</button>
      ${c.can_withdraw ? `<button class="btn ghost" id="wd" style="color:var(--warn);border-color:var(--warn)">↩ ${T('Буцаан татах', '撤回申请')}</button>` : ''}
      ${c.can_cancel ? `<button class="btn ghost" id="cx">${T('Бүр мөсөн цуцлах', '作废申请')}</button>` : ''}
    </div>
    <div class="card hist"><h3 style="color:var(--text)">${T('Түүх', '操作记录')}</h3>
      ${c.history.map((h) => `<div>${fmtDT(h.created_at)} · <b>${esc(h.user_name)}</b> · ${T(...(actMap[h.action] || [h.action, h.action]))}${h.comment ? ' — ' + esc(h.comment) : ''}</div>`).join('')}
    </div>
  </div>`;
  bindCommon();
  $app.querySelectorAll('[data-view]').forEach((im) => im.onclick = () => viewPhotos(allPh, +im.dataset.view));
  const cp = document.getElementById('cp');
  if (cp) cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(c.account_no).then(() => toast('✓ ' + L('Хуулсан', '已复制'))); };
  const doAct = async (kind) => {
    const comment = document.getElementById('cm').value.trim();
    if (kind === 'reject' && !comment) { toast(L('Буцаах шалтгаанаа бичнэ үү', '请填写退回原因')); document.getElementById('cm').focus(); return; }
    const label = kind === 'reject' ? L('Буцаах уу?', '确定退回？', ' / ') : (isCashier ? L(`Төлсөн гэж баталгаажуулах уу? ${money(c.total)}`, `确认已付款 ${money(c.total)}？`, ' / ') : L(curStep.btn_mn + '?', curStep.btn_zh + '？', ' / '));
    if (!confirm(label)) return;
    try { await api('POST', `/api/claims/${c.id}/${kind}`, { comment }); toast('✓'); viewClaim(id); } catch (er) { toast(er.message, 4000); }
  };
  if (c.can_act) { document.getElementById('ap').onclick = () => doAct('approve'); const rjb = document.getElementById('rj'); if (rjb) rjb.onclick = () => doAct('reject'); }
  const wd = document.getElementById('wd');
  if (wd) wd.onclick = () => {
    modal(`<h3>↩ ${T('Хүсэлтээ буцаан татах уу?', '确定撤回这张申请吗？')}</h3>
      <div class="alert info">${T('Буцаан татсны дараа засаад дахин илгээнэ. Дахин илгээхэд Санхүүгийн захирлаас эхлэн шинээр батлагдана.', '撤回后可以修改再提交。重新提交后要从财务经理开始，重新走一遍审批。')}</div>
      <label class="f">${T('Шалтгаан', '撤回原因')} <span class="zh">${T('заавал биш', '选填')}</span></label><textarea id="wdc"></textarea>
      <div class="actions" style="margin-top:12px"><button class="btn ghost" id="wdn">${T('Болих', '取消')}</button><button class="btn bad" id="wdy">${T('Буцаан татах', '确认撤回')}</button></div>`);
    document.getElementById('wdn').onclick = closeModal;
    document.getElementById('wdy').onclick = async () => {
      try { await api('POST', `/api/claims/${c.id}/withdraw`, { comment: document.getElementById('wdc').value }); closeModal(); toast('✓ ' + L('Буцаан татлаа', '已撤回')); viewClaim(id); }
      catch (er) { closeModal(); toast(er.message, 4000); viewClaim(id); }
    };
  };
  const cx = document.getElementById('cx');
  if (cx) cx.onclick = async () => { if (!confirm(L('Бүр мөсөн цуцлах уу? Дахин сэргээх боломжгүй.', '确定作废？作废后不能恢复。', ' / '))) return; await api('POST', `/api/claims/${c.id}/cancel`); toast('✓'); viewClaim(id); };
}

// ================== 打印报销单（中蒙对照） ==================
async function viewPrint(id) {
  const c = await api('GET', '/api/claims/' + id);
  const hasPh = c.items.some((i) => i.photos && i.photos.length);
  const comp = S.meta.companies[c.company];
  const hasCats = comp.categories.length > 0;
  const catOf = (code) => comp.categories.find((k) => k.code === code) || { mn: code || '', zh: '' };
  const st = S.meta.status[c.status];
  const stampFor = (s) => {
    const dn = s.done;
    if (!dn) return c.status === s.status ? `<span>Хүлээгдэж байна<br><span class="zh">待审批</span></span>` : '—';
    if (dn.action === 'rejected') return `<span class="stamp rej">REJECTED</span><br>Буцаасан<span class="zh">退回</span>`;
    return `<span class="stamp">${s.stamp}</span><br>${s.done_mn}<span class="zh">${s.done_zh}</span>`;
  };
  $app.innerHTML = `<div class="print-bar"><button class="btn ghost" data-go="#/c/${c.company}/claim/${c.id}">‹ ${T('Буцах', '返回')}</button><button class="btn" id="pr">🖨 ${T('Хэвлэх / PDF хадгалах', '打印 / 存为 PDF')}</button>${hasPh ? `<label class="btn ghost" style="font-weight:400"><input type="checkbox" id="pph" checked style="margin-right:6px">📷 ${T('Зураг хэвлэх', '打印照片')}</label>` : ''}</div>
  <div class="sheet">
    <div class="co-name">${esc(comp.mn)}</div>
    <h1>ЗАРДАЛ НӨХӨН ОЛГОХ ХУУДАС<span class="zh">费 用 报 销 单</span></h1>
    <div class="hdr"><span>Дугаар<span class="zh">单号</span>: <b>${esc(c.claim_no)}</b></span><span>Хүсэлт гаргасан<span class="zh">申请日期</span>: <b>${fmtD(c.created_at)}</b></span><span>Төлөв<span class="zh">状态</span>: <b>${st.mn} ${Z(st.zh)}</b></span></div>
    <table>
      <tr><td class="lbl">Хүсэлт гаргагч<span class="zh">申请人</span></td><td><b>${esc(c.applicant_name)}</b></td><td class="lbl">Нийт дүн<span class="zh">合计</span></td><td><b>${money(c.total)}</b></td></tr>
    </table>
    <div class="sec">Зардлын задаргаа<span class="zh">费用明细</span></div>
    <table>
      <tr><th style="width:5%">№</th><th style="width:11%">Зардлын огноо<br><span class="zh">费用日期</span></th>${hasCats ? `<th style="width:17%">Ангилал<br><span class="zh">费用归属</span></th>` : ''}<th>Хураангуй<span class="zh">摘要</span></th><th style="width:11%">И-баримт<br>ebarimt</th><th style="width:20%">Баримтгүй шалтгаан<br><span class="zh">无发票原因</span></th><th style="width:15%">Дүн<span class="zh">金额</span> (₮)</th></tr>
      ${c.items.map((i) => `<tr><td class="c">${i.seq}</td><td class="c" style="white-space:nowrap">${esc(i.expense_date || '—')}</td>${hasCats ? `<td>${esc(catOf(i.category || c.category).mn)}${Z(esc(catOf(i.category || c.category).zh))}</td>` : ''}<td>${esc(i.summary)}</td><td class="c">${i.has_ebarimt ? 'Тийм<span class="zh">有</span>' : 'Үгүй<span class="zh">无</span>'}</td><td>${esc(i.no_receipt_reason || '')}</td><td class="r">${Number(i.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}</td></tr>`).join('')}
      <tr class="tot"><td colspan="${hasCats ? 6 : 5}" class="r">Нийт дүн<span class="zh">合计</span></td><td class="r">${money(c.total)}</td></tr>
    </table>
    ${c.note ? `<div style="margin-top:5px">Тайлбар<span class="zh">备注</span>: ${esc(c.note)}</div>` : ''}
    <div class="sec">Хүлээн авах данс<span class="zh">收款账户</span></div>
    <table>
      <tr><td class="lbl">Банк<span class="zh">银行</span></td><td>${esc(c.bank)}</td></tr>
      <tr><td class="lbl">Дансны нэр<span class="zh">户名</span></td><td>${esc(c.account_name)}</td></tr>
      <tr><td class="lbl">Дансны дугаар<span class="zh">账号</span></td><td><b>${esc(c.account_no)}</b></td></tr>
    </table>
    ${c.account_warning ? `<div class="warnbox">⚠ Дансны анхааруулга<span class="zh">账号提醒</span>:\n${esc(tr(c.account_warning))}</div>` : ''}
    <div class="sec">Батлалт<span class="zh">审批</span></div>
    <table>
      <tr><th style="width:24%">Албан тушаал<span class="zh">岗位</span></th><th style="width:17%">Нэр<span class="zh">姓名</span></th><th style="width:19%">Төлөв<span class="zh">状态</span></th><th style="width:16%">Огноо<span class="zh">时间</span></th><th>Гарын үсэг<span class="zh">签字</span></th></tr>
      <tr><td>Хүсэлт гаргагч<span class="zh">申请人</span></td><td>${esc(c.applicant_name)}</td><td class="c">Илгээсэн<span class="zh">已提交</span></td><td class="c">${fmtDT(c.created_at)}</td><td class="sig"></td></tr>
      ${c.chain.map((s) => `<tr><td>${s.mn} ${Z(s.zh)}</td><td>${s.done ? esc(s.done.user_name) : ''}</td><td class="c">${stampFor(s)}</td><td class="c">${s.done ? fmtDT(s.done.created_at) : ''}</td><td class="sig">${s.done && s.done.comment ? `<small>${esc(s.done.comment)}</small>` : ''}</td></tr>`).join('')}
    </table>
    <div class="foot"><span>Хэвлэсэн<span class="zh">打印时间</span>: ${fmtDT(new Date())}</span><span>${esc(c.claim_no)}</span></div>
  </div>
  ${hasPh ? `<div class="sheet photos-sheet"><div class="sec" style="margin-top:0">Хавсралт зураг<span class="zh">附件照片</span> — ${esc(c.claim_no)}</div>
    <div class="pgrid">${c.items.flatMap((i) => (i.photos || []).map((pid) => `<figure><img src="/api/photos/${pid}" alt=""><figcaption>#${i.seq} ${esc(i.expense_date || '')} ${esc(i.summary)} — ${money(i.amount)}</figcaption></figure>`)).join('')}</div></div>` : ''}`;
  const pph = document.getElementById('pph');
  if (pph) pph.onchange = () => document.body.classList.toggle('noph', !pph.checked);
  document.body.classList.remove('noph');
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  document.getElementById('pr').onclick = async () => {
    // 等照片全部加载完再打印
    await Promise.all([...document.querySelectorAll('.pgrid img')].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
    window.print();
  };
}

// ================== 账号管理 ==================
async function viewAdmin() {
  if (!S.me.is_admin) return go('#/company');
  if (!S.company) S.company = myCompanies()[0];
  setTheme();
  const users = await api('GET', '/api/users');
  S.me.pending_users = users.filter((u) => u.pending).length;
  const pend = users.filter((u) => u.pending);
  const roleTxt = (u) => Object.entries(u.roles).map(([c, rs]) => `${c}: ${rs.map((r) => (isMN() ? S.meta.roles[r].mn : S.meta.roles[r].zh)).join(', ')}`).join(' | ') || '—';
  $app.innerHTML = `${topBar('#/c/' + S.company)}<div class="wrap">
    ${pend.length ? `<div class="card" style="border:2px solid var(--warn)"><h3>${T('Зөвшөөрөл хүлээж буй бүртгэл', '待批准的注册')} (${pend.length})</h3>
      ${pend.map((u) => `<div class="urow" style="flex-wrap:wrap"><div><b>${esc(u.name)}</b><div class="roles">${esc(roleTxt(u))} · ${fmtDT(u.created_at)}</div></div>
        <div style="display:flex;gap:8px;width:100%"><button class="btn bad" style="flex:1" data-rej="${u.id}">${T('Татгалзах', '拒绝')}</button><button class="btn ok" style="flex:1" data-apr="${u.id}">${T('Зөвшөөрөх', '批准')}</button></div></div>`).join('')}
    </div>` : ''}
    <div class="card"><h3>${T('Хэрэглэгчид', '账号管理')}</h3>
      <p><button class="btn block" id="nu">＋ ${T('Шинэ хэрэглэгч', '新建员工账号')}</button></p>
      ${users.filter((u) => !u.pending).map((u) => `<div class="urow"><div><b>${esc(u.name)}</b> ${u.is_admin ? '<span class="pill">Admin</span>' : ''} ${!u.active ? `<span class="pill cancelled">${T('Идэвхгүй', '停用')}</span>` : ''}<div class="roles">${esc(roleTxt(u))}</div></div><button class="btn ghost" data-u="${u.id}">${T('Засах', '编辑')}</button></div>`).join('')}
    </div>
    <div class="alert info">${T('Ажилтан: хүсэлт гаргах. Батлагч нар тухайн компанийн бүх хүсэлтийг харна.', '员工：只能提交和查看自己的报销；审批人（财务经理/执行经理/会计/出纳）可以看到该公司全部报销单。')}</div>
  </div>`;
  bindCommon();
  document.getElementById('nu').onclick = () => userForm(null);
  $app.querySelectorAll('[data-apr]').forEach((b) => b.onclick = async () => { await api('POST', `/api/users/${b.dataset.apr}/approve`); toast('✓ ' + L('Зөвшөөрлөө', '已批准')); viewAdmin(); });
  $app.querySelectorAll('[data-rej]').forEach((b) => b.onclick = async () => { if (!confirm(L('Татгалзах уу?', '确定拒绝并删除这个注册？', ' / '))) return; await api('POST', `/api/users/${b.dataset.rej}/reject`); toast('✓'); viewAdmin(); });
  $app.querySelectorAll('[data-u]').forEach((b) => b.onclick = () => userForm(users.find((u) => u.id === +b.dataset.u)));
}
function userForm(u) {
  const isNew = !u;
  u = u || { name: '', is_admin: false, active: true, roles: {} };
  const comps = Object.keys(S.meta.companies);
  modal(`<h3>${isNew ? T('Шинэ хэрэглэгч', '新建账号') : T('Засах', '编辑账号')}</h3>
    <label class="f">${T('Нэр (нэвтрэх нэр)', '姓名（登录名）')}</label><input type="text" id="un" value="${esc(u.name)}">
    <label class="f">${isNew ? T('Анхны нууц үг (6+)', '初始密码（至少 6 位）') : T('Нууц үг шинэчлэх (хоосон бол өөрчлөхгүй)', '重置密码（不改就留空）')}</label><input type="text" id="up" autocomplete="off">
    <label class="f">${T('Компани ба үүрэг', '所属公司与角色')}</label>
    <div class="rgrid">${comps.map((c) => `<div class="card"><b>${esc(S.meta.companies[c].mn)}</b>${Object.entries(S.meta.roles).map(([r, v]) => `<label class="ck"><input type="checkbox" data-c="${c}" data-r="${r}" ${(u.roles[c] || []).includes(r) ? 'checked' : ''}>${v.mn}<span class="zh">${v.zh}</span></label>`).join('')}</div>`).join('')}</div>
    <label class="ck" style="margin-top:10px"><input type="checkbox" id="ua" ${u.is_admin ? 'checked' : ''}>${T('Админ (хэрэглэгч удирдах)', '管理员（可管理账号）')}</label>
    ${isNew ? '' : `<label class="ck"><input type="checkbox" id="uact" ${u.active ? 'checked' : ''}>${T('Идэвхтэй', '启用')}</label>`}
    <div id="uerr"></div>
    <div class="actions" style="margin-top:12px"><button class="btn ghost" id="uc">${T('Болих', '取消')}</button><button class="btn" id="us">${T('Хадгалах', '保存')}</button></div>`);
  document.getElementById('uc').onclick = closeModal;
  document.getElementById('us').onclick = async () => {
    const roles = {};
    document.querySelectorAll('#modal-box [data-c]').forEach((cb) => { if (cb.checked) (roles[cb.dataset.c] = roles[cb.dataset.c] || []).push(cb.dataset.r); });
    const body = { name: document.getElementById('un').value, password: document.getElementById('up').value, is_admin: document.getElementById('ua').checked, roles };
    if (!isNew) body.active = document.getElementById('uact').checked;
    try {
      if (isNew) await api('POST', '/api/users', body); else await api('PUT', '/api/users/' + u.id, body);
      closeModal(); toast('✓ ' + L('Хадгаллаа', '已保存'));
      if (!isNew && u.id === S.me.id) S.me = await api('GET', '/api/me');
      viewAdmin();
    } catch (er) { document.getElementById('uerr').innerHTML = `<div class="alert bad">${esc(er.message)}</div>`; }
  };
}

// ================== 路由 ==================
async function route() {
  closeModal();
  const h = location.hash || '#/';
  try {
    if (!S.meta) S.meta = await api('GET', '/api/meta');
    if (h === '#/login') return viewLogin();
    if (h === '#/register') return viewRegister();
    if (!S.me) {
      try { S.me = await api('GET', '/api/me'); } catch { return; }
    }
    if (S.me.must_change && h !== '#/password') return go('#/password');
    if (h === '#/password') return viewPassword();
    if (h === '#/admin') return viewAdmin();
    const m = h.match(/^#\/c\/(AJ|BE|GW)(?:\/(new|edit|claim|print)(?:\/(\d+))?)?$/);
    if (m) {
      if (!myCompanies().includes(m[1])) return go('#/company');
      if (S.company !== m[1]) { S.company = m[1]; S.tab = null; S.filters = {}; ls.set('lastCompany', m[1]); }
      if (!m[2]) return viewList();
      if (m[2] === 'new') return viewForm(null);
      if (m[2] === 'edit') return viewForm(m[3]);
      if (m[2] === 'claim') return viewClaim(m[3]);
      if (m[2] === 'print') return viewPrint(m[3]);
    }
    return viewCompany();
  } catch (e) {
    if (e.message !== '401') { console.error(e); $app.innerHTML = `<div class="wrap"><div class="alert bad">${esc(e.message)}</div><button class="btn" onclick="location.reload()">↻</button></div>`; }
  }
}
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
