/* Даалгавар Батлах систем 前端 */
(() => {
'use strict';

const S = { me: null, meta: null, company: null, counts: {}, tab: null, filters: {} };
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = (mn, zh) => `<span class="mn">${mn}</span><span class="zh">${zh}</span>`;
const CUR_SYM = { MNT: '₮', CNY: '¥', USD: '$' };
const curSym = (c) => CUR_SYM[c || 'MNT'] || c;
const money = (n, cur) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ' + curSym(cur);
// 币种选择按钮
const curSeg = (cur) => `<label class="f" style="margin-top:0">${T('Валют', '币种')}</label><div class="seg small curseg">${S.meta.currencies.map((x) => `<button type="button" data-cur="${x.code}" class="${(cur || 'MNT') === x.code ? 'on' : ''}">${x.sym} ${esc(x.mn)}<span class="zh">${esc(x.zh)} ${x.code}</span></button>`).join('')}</div>`;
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

function takeAfterLogin() {
  let h = null;
  try { h = sessionStorage.getItem('afterLogin'); sessionStorage.removeItem('afterLogin'); } catch {}
  return h || '#/company';
}

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let data = null;
  try { data = await r.json(); } catch {}
  if (r.status === 401 && !url.includes('/login')) {
    // 记住要打开的单子，登录后直接跳过去（别人转发来的链接）
    if (/^#\/c\//.test(location.hash)) { try { sessionStorage.setItem('afterLogin', location.hash); } catch {} }
    S.me = null; go('#/login'); throw new Error('401');
  }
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
// 凭证类型显示（旧单子没有勾选记录时，显示原来的「有/无 ebarimt」）
const docLabels = (i) => i.doc_types && i.doc_types.length
  ? i.doc_types.map((k) => { const d = S.meta.doc_types.find((x) => x.code === k); return d ? T(esc(d.mn), esc(d.zh)) : esc(k); }).join('<br>')
  : (i.has_ebarimt ? T('И-баримт', '有 ebarimt') : `<span style="color:var(--warn)">${T('Баримтгүй', '无发票')}</span>`);
const statusPill = (s, fwd) => fwd ? `<span class="pill pending_exec">↪ ${esc(fwd)} · ${L('хянаж байна', '审批中（转发）')}</span>`
  : `<span class="pill ${s}">${L((S.meta.status[s] || { mn: s }).mn, (S.meta.status[s] || { zh: '' }).zh)}</span>`;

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
    <button data-m="reg">📝 ${T('Шинэ хэрэглэгч бүртгүүлэх', '新用户注册')}</button>
    <button data-m="acct">👤 ${T('Нэвтрэх', '登录')}</button>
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
    if (k === 'reg') go('#/register');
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
    <div class="logo"><img src="/icon-192.png" alt=""><h1>${T('Даалгавар Батлах систем', '审批系统')}</h1></div>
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
      go(S.me.must_change ? '#/password' : takeAfterLogin());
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
      <p class="zh" style="margin:8px 0 0">${T('Нэг хэрэглэгчээр бүх компанид нэвтэрнэ.', '一个账号可以进入全部公司，不用每家公司分别注册。')}</p>
      <label class="f">${T('Нууц үг (6+)', '密码（至少 6 位）')}</label><input type="password" id="rp1" required autocomplete="new-password">
      <label class="f">${T('Дахин оруулах', '再输一次')}</label><input type="password" id="rp2" required autocomplete="new-password">
      <div id="rerr"></div>
      <p><button class="btn block">${T('Бүртгүүлэх', '提交注册')}</button></p>
    </form></div>
    <p><button class="btn ghost block" data-go="${S.me ? '#/company' : '#/login'}">‹ ${T('Нэвтрэх хуудас', '返回登录')}</button></p>
  </div>`;
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  document.getElementById('rf').onsubmit = async (e) => {
    e.preventDefault();
    const bad = (m) => document.getElementById('rerr').innerHTML = `<div class="alert bad">${m}</div>`;
    const p1 = document.getElementById('rp1').value;
    if (p1 !== document.getElementById('rp2').value) return bad(T('Хоёр нууц үг таарахгүй байна', '两次输入的密码不一致'));
    try {
      const name = document.getElementById('rn').value.trim();
      await api('POST', '/api/register', { name, password: p1 });
      $app.innerHTML = `<div class="login"><div class="card" style="text-align:center">
        <h3>✓ ${T('Бүртгэл илгээгдлээ', '注册已提交')}</h3>
        <p>${T('Админ зөвшөөрсний дараа нэвтэрч болно.', '管理员批准后就可以登录了。')}</p>
        <p><b>${esc(name)}</b></p>
        <button class="btn block" data-go="${S.me ? '#/company' : '#/login'}">${T('Нэвтрэх хуудас', '返回登录')}</button></div></div>`;
      $app.querySelector('[data-go]').onclick = () => go(S.me ? '#/company' : '#/login');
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
      go(S.company ? '#/c/' + S.company : takeAfterLogin());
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
  await loadAllCounts();
  const todoAll = (c) => ((S.counts[c] || {}).todo || 0) + Object.values((S.rcounts || {})[c] || {}).reduce((n, x) => n + (x.todo || 0), 0);
  $app.innerHTML = `<div class="login">
    <div class="logo"><img src="/icon-192.png" alt=""><h1>${T('Компани сонгох', '选择公司')}</h1><p>${esc(S.me.name)}</p></div>
    ${langSwitch()}
    ${list.length ? list.map((c) => { const x = S.meta.companies[c]; const n = todoAll(c);
      return `<button class="co" style="background:${x.color}" data-c="${c}">${esc(x.mn)} ${n ? `<span class="badge">${n}</span>` : ''}${isMN() ? '' : `<small>${esc(x.zh)}</small>`}</button>`; }).join('')
      : `<div class="alert warn">${T('Танд компани хуваарилаагүй байна. Админд хандана уу.', '您还没有被分配到任何公司，请联系管理员。')}</div>`}
    <p><button class="btn ghost block" id="lo">${T('Нэвтрэх', '登录')}</button></p>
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
  await loadAllCounts();
  try { if (S.me.is_admin) S.me = await api('GET', '/api/me'); } catch {}
  const cnt = S.counts[S.company] || {};
  // 有人转发报销单给我时，也显示「待我审批」
  if (cnt.todo && !tabs.some((t) => t[0] === 'todo')) tabs.unshift(['todo', T('Батлах', '待我审批')]);
  if (!tabs.some((t) => t[0] === S.tab)) S.tab = tabs[0][0];
  const f = S.filters;
  $app.innerHTML = `${topBar()}<div class="wrap">
    ${moduleBar('EXP')}
    ${isViewer() && !S.me.is_admin ? '' : `<p style="margin-top:0"><button class="btn block" data-go="#/c/${S.company}/new">＋ ${T('Шинэ төлбөрийн даалгавар', '新建报销申请')}</button></p>`}
    ${S.me.pending_users ? `<div class="alert warn" style="cursor:pointer" data-go="#/admin">👤 ${T(S.me.pending_users + ' шинэ бүртгэл зөвшөөрөл хүлээж байна', '有 ' + S.me.pending_users + ' 个新员工注册等待批准')} ›</div>` : ''}
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}${k === 'todo' && cnt.todo ? `<span class="badge">${cnt.todo}</span>` : ''}${k === 'mine' && cnt.rejected ? `<span class="badge">${cnt.rejected}</span>` : ''}</button>`).join('')}</div>
    ${S.tab === 'sum' ? `<div class="filters"><input type="month" id="sm" value="${esc(f.month || '')}"><select id="scur">${S.meta.currencies.map((x) => `<option value="${x.code}" ${(f.cur || 'MNT') === x.code ? 'selected' : ''}>${x.sym} ${L(x.mn, x.zh)}</option>`).join('')}</select></div>` : ''}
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
  if (S.tab === 'sum') { const sm = document.getElementById('sm'); sm.onchange = () => { f.month = sm.value; loadSummary(); }; const sc = document.getElementById('scur'); sc.onchange = () => { f.cur = sc.value; loadSummary(); }; return loadSummary(); }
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
  const qs = new URLSearchParams({ company: S.company, currency: f.cur || 'MNT' }); if (f.month) qs.set('month', f.month);
  const d = await api('GET', '/api/summary?' + qs);
  const el = document.getElementById('list'); if (!el) return;
  const a = d.all;
  const tbl = (rows, name) => `<div style="overflow-x:auto"><table class="items" style="font-size:13px"><tr><th>${name}</th><th class="r">${T('Тоо', '笔数')}</th><th class="r">${T('Нийт', '合计')}</th><th class="r">${T('Төлсөн', '已付')}</th><th class="r">${T('Хүлээгдэж', '审批中')}</th></tr>
    ${rows.map((r) => `<tr><td>${r._n}</td><td class="r">${r.n}</td><td class="r">${money(r.total, f.cur)}</td><td class="r">${money(r.paid, f.cur)}</td><td class="r">${money(r.pending, f.cur)}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">—</td></tr>`}</table></div>`;
  el.innerHTML = `<div class="card"><h3>${T('Нийт', '总计')} ${f.month ? esc(f.month) : T('(бүх хугацаа)', '（全部时间）')}</h3>
      <dl class="kv"><dt>${T('Хүсэлтийн тоо', '报销单数')}</dt><dd>${a.n}</dd><dt>${T('Нийт дүн', '总金额')}</dt><dd><b>${money(a.total, f.cur)}</b></dd>
      <dt>${T('Төлсөн', '已付款')}</dt><dd style="color:var(--ok)">${money(a.paid, f.cur)}</dd><dt>${T('Батлагдаж байгаа', '审批中')}</dt><dd style="color:var(--c)">${money(a.pending, f.cur)}</dd><dt>${T('Буцаагдсан', '已退回')}</dt><dd style="color:var(--bad)">${money(a.rejected, f.cur)}</dd></dl></div>
    <div class="card"><h3>${T('Шат бүрт хүлээгдэж буй', '各审批环节')}</h3>${S.meta.steps.map((s) => { const x = d.byStatus.find((y) => y.k === s.status) || { n: 0, total: 0 }; return `<div class="urow"><span>${T(s.mn, s.zh)}</span><span>${x.n} · ${money(x.total, f.cur)}</span></div>`; }).join('')}</div>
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
    <div class="l1"><span><b>${esc(r.claim_no)}</b> · ${esc(r.applicant_name)}</span><span class="amt">${money(r.total, r.currency)}</span></div>
    <div class="sum">${esc(r.first_summary || '')}${r.item_count > 1 ? ` <span class="zh">+${r.item_count - 1}</span>` : ''}</div>
    <div class="meta">${statusPill(r.status, r.fwd_user_name)}<span>${(r.categories || [r.category]).filter(Boolean).map((k) => catName(k)).join(', ')}</span><span>${fmtD(r.created_at)}</span>${r.photo_count ? `<span>📷 ${r.photo_count}</span>` : ''}${r.has_warning ? `<span style="color:var(--warn)">⚠ ${L('данс', '账号提醒')}</span>` : ''}</div>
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
  const blank = () => ({ expense_date: '', summary: '', amount: '', doc_types: [], no_receipt_reason: '', photos: [] });
  let uploading = 0;
  let d = { category: '', currency: 'MNT', items: [blank()], bank: '', account_name: '', account_no: '', note: '' };
  if (editId) {
    const c = await api('GET', '/api/claims/' + editId);
    if (!c.can_edit) { toast(L('Засах боломжгүй', '不能修改')); return go(`#/c/${S.company}/claim/${editId}`); }
    d = { category: c.category, currency: c.currency || 'MNT', items: c.items.map((i) => ({ category: i.category || '', expense_date: i.expense_date || '', summary: i.summary, amount: Number(i.amount), doc_types: i.doc_types || [], no_receipt_reason: i.no_receipt_reason || '', photos: i.photos || [] })), bank: c.bank, account_name: c.account_name, account_no: c.account_no, note: c.note || '', _last: c };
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
      <div id="curbox"></div>
      <div id="items"></div>
      <button type="button" class="btn light block" id="add">＋ ${T('Мөр нэмэх', '增加一笔')}</button>
      <div class="total"><span>${T('Нийт дүн', '合计')}</span><b id="tot"></b></div>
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
        <div><label class="f">${T(`Дүн (${curSym(d.currency)})`, `金额 (${curSym(d.currency)})`)}</label><input type="number" data-k="amount" inputmode="decimal" min="0" step="0.01" value="${esc(it.amount)}"></div>
      </div>
      <label class="f">${T('Баримт', '凭证')} <span class="zh">${T('нэг буюу хэдийг сонгоно', '可多选，至少选一个')}</span></label>
      <div class="docs">${S.meta.doc_types.map((x) => `<label class="ck doc ${it.doc_types.includes(x.code) ? 'on' : ''}"><input type="checkbox" data-doc="${x.code}" ${it.doc_types.includes(x.code) ? 'checked' : ''}>${esc(x.mn)}<span class="zh">${esc(x.zh)}</span></label>`).join('')}</div>
      ${it.doc_types.includes('NONE') ? `<label class="f">${T('Баримтгүй шалтгаан', '没有凭证的原因')}</label><input type="text" data-k="no_receipt_reason" value="${esc(it.no_receipt_reason)}" placeholder="${L('Жишээ: хувь хүнээс худалдан авсан', '例：从个人处购买')}">`
        : it.doc_types.includes('OTHER') ? `<label class="f">${T('Бусад баримтын тайлбар', '其他凭证说明')}</label><input type="text" data-k="no_receipt_reason" value="${esc(it.no_receipt_reason)}" placeholder="${L('Жишээ: гар бичмэл баримт', '例：手写收据')}">` : ''}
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
      el.querySelectorAll('[data-doc]').forEach((cb) => cb.onchange = () => {
        const it = d.items[i], k = cb.dataset.doc;
        // 「Үгүй（没有发票）」和其他选项互斥
        if (cb.checked) it.doc_types = k === 'NONE' ? ['NONE'] : [...new Set([...it.doc_types.filter((x) => x !== 'NONE'), k])];
        else it.doc_types = it.doc_types.filter((x) => x !== k);
        renderItems();
        if ((k === 'NONE' || k === 'OTHER') && cb.checked) { const r = document.querySelector(`.item[data-i="${i}"] [data-k=no_receipt_reason]`); if (r) r.focus(); }
      });
      const del = el.querySelector('[data-del]');
      if (del) del.onclick = () => { d.items.splice(i, 1); renderItems(); };
    });
    calc();
  };
  const calc = () => { document.getElementById('tot').textContent = money(d.items.reduce((s, it) => s + (Number(it.amount) || 0), 0), d.currency); };
  const renderCur = () => {
    const box = document.getElementById('curbox');
    box.innerHTML = curSeg(d.currency);
    box.querySelectorAll('[data-cur]').forEach((b) => b.onclick = () => { d.currency = b.dataset.cur; renderCur(); renderItems(); });
  };
  renderCur();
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
    const body = { company: S.company, currency: d.currency, items: d.items.map((it) => ({ category: it.category, expense_date: it.expense_date, summary: it.summary, amount: Number(it.amount), doc_types: it.doc_types, no_receipt_reason: it.no_receipt_reason, photo_ids: it.photos })),
      bank: bank.value, account_name: an.value, account_no: ano.value, note: document.getElementById('note').value, confirm_warning: !!confirm };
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
// 审批进度（报销单和其他审批通用）。key：报销单用 step（1..5），其他审批用 idx（0..）
function fwdRows(c, key, before) {
  return (c.forwards || []).filter((f) => f.after === key).map((f) => {
    const st = f.state === 'fwd_approved' ? 'done' : f.state === 'rejected' ? 'rej' : f.state === 'pending' ? 'cur' : '';
    const body = f.state === 'fwd_approved' ? `<span class="stamp">${esc(f.to)} Approved</span><div class="when">${fmtDT(f.done_at)}${f.comment ? ' — ' + esc(f.comment) : ''}</div>`
      : f.state === 'rejected' ? `<span class="stamp rej">${esc(f.to)} REJECTED</span><div class="when">${fmtDT(f.done_at)} — ${esc(f.comment || '')}</div>`
      : f.state === 'pending' ? `<div class="when">${T('Хүлээгдэж байна…', '等待中…')}</div>` : '';
    const how = before ? T(`${esc(f.by)} хянуулахаар илгээсэн`, `${esc(f.by)} 转交先审`) : T(`${esc(f.by)} дамжуулсан`, `${esc(f.by)} 转发加签`);
    return `<div class="st fwd ${st}"><div class="dot">↪</div><div class="who"><b>${esc(f.to)}</b> <span class="zh" style="margin:0">${how}</span>${f.note ? `<div class="when">💬 ${esc(f.note)}</div>` : ''}${body}</div></div>`;
  }).join('');
}
function chainHtml(c, isReq) {
  const key = (s) => (isReq ? s.idx : s.step);
  const isCur = (s) => !c.fwd_user_id && (isReq ? c.status === 'pending' && c.step_idx === s.idx : c.status === s.status);
  return `<div class="chain">${c.chain.map((s) => {
    const dn = s.done;
    let cls = '', body = '';
    if (dn && dn.action === 'rejected') { cls = 'rej'; body = `<span class="stamp rej">${esc(dn.user_name)} REJECTED</span><div class="when">${fmtDT(dn.created_at)} — ${esc(dn.comment || '')}</div>`; }
    else if (dn) { cls = 'done'; body = `<span class="stamp">${esc(dn.user_name)} ${s.stamp}</span><div class="when">${fmtDT(dn.created_at)}${dn.comment ? ' — ' + esc(dn.comment) : ''}</div>`; }
    else if (isCur(s)) { cls = 'cur'; body = `<div class="when">${T('Хүлээгдэж байна…', '等待中…')}</div>`; }
    const row = `<div class="st ${cls}"><div class="dot">${dn ? (cls === 'rej' ? '✕' : '✓') : (isReq ? s.idx + 1 : s.step)}</div><div class="who">${T(s.mn, s.zh)}${body}</div></div>`;
    // 其他审批：转交的人在执行经理之前审批
    return isReq && c.type === 'OTH' ? fwdRows(c, key(s), true) + row : row + fwdRows(c, key(s));
  }).join('')}</div>`;
}

const ACT_MAP = { submitted: ['Илгээсэн', '提交'], resubmitted: ['Дахин илгээсэн', '重新提交'], approved: ['Баталсан', '审批通过'], rejected: ['Буцаасан', '退回'], paid: ['Төлсөн', '已付款'], booked: ['Бүртгэлд авсан', '已入账'], archived: ['Архивласан', '已归档'], forwarded: ['Хянуулахаар илгээсэн', '转交他人审批'], fwd_approved: ['Хянаж баталсан', '转交审批同意'], issued: ['Бараа гаргасан', '已出库'], cancelled: ['Цуцалсан', '作废'], withdrawn: ['Буцаан татсан', '撤回'] };
const histHtml = (hist) => hist.map((h) => `<div>${fmtDT(h.created_at)} · <b>${esc(h.user_name)}</b> · ${T(...(ACT_MAP[h.action] || [h.action, h.action]))}${h.target_name ? ' → <b>' + esc(h.target_name) + '</b>' : ''}${h.comment ? ' — ' + esc(h.comment) : ''}</div>`).join('');

// ================== 转发申请链接（微信、Viber 等） ==================
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
}
function shareDialog(title, text, url) {
  const full = text + '\n' + url;
  const e = encodeURIComponent;
  modal(`<h3>📤 ${T('Хүсэлтээ илгээх', '转发申请给审批人')}</h3>
    <div class="alert info" style="white-space:pre-wrap;word-break:break-all">${esc(full)}</div>
    <div class="sharegrid">
      ${navigator.share ? `<button class="btn" id="shs">📱 ${T('Утасны апп-аар', '用手机应用转发')}<span class="zh" style="display:block;margin:0">${T('WeChat, Viber, Messenger…', '微信、Viber、Messenger…')}</span></button>` : ''}
      <a class="btn light" href="viber://forward?text=${e(full)}">💜 Viber</a>
      <a class="btn light" href="https://wa.me/?text=${e(full)}" target="_blank" rel="noopener">💬 WhatsApp</a>
      <a class="btn light" href="https://t.me/share/url?url=${e(url)}&text=${e(text)}" target="_blank" rel="noopener">✈️ Telegram</a>
      <button class="btn light" id="shc">📋 ${T('Хуулах (WeChat-д буулгах)', '复制（粘贴到微信）')}</button>
    </div>
    <p class="zh" style="margin:10px 0 0">${T('Хүлээн авагч холбоосыг нээгээд нэвтэрвэл шууд энэ хүсэлт гарч ирнэ.', '对方点开链接、登录后，会直接打开这张单子。')}</p>
    <p><button class="btn ghost block" id="shx">${T('Хаах', '关闭')}</button></p>`);
  document.getElementById('shx').onclick = closeModal;
  document.getElementById('shc').onclick = async () => { toast((await copyText(full)) ? '✓ ' + L('Хуулсан', '已复制，去微信里粘贴发送') : L('Хуулж чадсангүй', '复制失败')); };
  const shs = document.getElementById('shs');
  if (shs) shs.onclick = async () => { try { await navigator.share({ title, text, url }); closeModal(); } catch (er) { if (er && er.name !== 'AbortError') toast(L('Хуваалцаж чадсангүй', '无法打开分享')); } };
}
const linkTo = (hash) => location.origin + '/' + hash;

// 打印报销单 / 审批单里的转发加签行
const printFwd = (c, key, before) => (c.forwards || []).filter((f) => f.after === key).map((f) => `<tr><td>↪ ${before ? 'Хянуулсан<span class="zh">转交审批</span>' : 'Дамжуулсан<span class="zh">转发加签</span>'} <small>(${esc(f.by)} →)</small></td><td>${esc(f.to)}</td><td class="c">${
  f.state === 'fwd_approved' ? '<span class="stamp">APPROVED</span><br>Баталсан<span class="zh">已批准</span>' : f.state === 'rejected' ? '<span class="stamp rej">REJECTED</span><br>Буцаасан<span class="zh">退回</span>' : f.state === 'pending' ? 'Хүлээгдэж байна<br><span class="zh">待审批</span>' : '—'
}</td><td class="c">${f.done_at ? fmtDT(f.done_at) : ''}</td><td class="sig">${f.comment ? `<small>${esc(f.comment)}</small>` : ''}</td></tr>`).join('');

// 同意并转发给他人加签
async function forwardDialog(company, url, onDone) {
  const users = await api('GET', '/api/forward-targets?company=' + company);
  const rn = (u) => (u.roles || []).map((r) => (S.meta.roles[r] ? L(S.meta.roles[r].mn, S.meta.roles[r].zh) : r)).join(', ');
  modal(`<h3>↪ ${T('Өөр хүнээр эхлээд хянуулах', '先转给他人审批')}</h3>
    <div class="alert info">${T('Та одоо батлахгүй. Сонгосон хүн эхлээд хянаж батална, дараа нь танд буцаж ирнэ.', '您先不审批。选中的人审批同意后，单子再回到您这里，由您最后审批。')}</div>
    <label class="f">${T('Хэнд хянуулах', '转给谁审批')}</label>
    <select id="fwu"><option value="">— ${L('Сонгох', '请选择')} —</option>${users.map((u) => `<option value="${u.id}">${esc(u.name)}${u.roles.length ? ' (' + esc(rn(u)) + ')' : ''}</option>`).join('')}</select>
    <label class="f">${T('Тайлбар', '说明（选填）')}</label><textarea id="fwc"></textarea>
    <div class="actions" style="margin-top:12px"><button class="btn ghost" id="fwn">${T('Болих', '取消')}</button><button class="btn" id="fwy">↪ ${T('Илгээх', '转交')}</button></div>`);
  document.getElementById('fwn').onclick = closeModal;
  document.getElementById('fwy').onclick = async () => {
    const to = Number(document.getElementById('fwu').value);
    if (!to) { toast(L('Хүнээ сонгоно уу', '请选择转发给谁')); return; }
    try { await api('POST', url, { to_user_id: to, comment: document.getElementById('fwc').value }); closeModal(); toast('✓ ' + L('Илгээлээ', '已转交')); onDone(); }
    catch (er) { toast(er.message, 4000); }
  };
}

async function viewClaim(id) {
  setTheme();
  const c = await api('GET', '/api/claims/' + id);
  const curStep = S.meta.steps.find((s) => s.status === c.status);
  const isCashier = curStep && curStep.role === 'cashier';
  const allPh = c.items.flatMap((i) => i.photos || []);
  const hasCats = S.meta.companies[c.company].categories.length > 0;
  const actMap = ACT_MAP;
  $app.innerHTML = `${topBar('#/c/' + S.company)}<div class="wrap">
    <div class="card">
      <div class="l1" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b style="font-size:17px">${esc(c.claim_no)}</b>${statusPill(c.status, c.fwd_user_name)}</div>
      <dl class="kv" style="margin:12px 0 0">
        <dt>${T('Хүсэлт гаргагч', '申请人')}</dt><dd>${esc(c.applicant_name)}</dd>
        <dt>${T('Огноо', '日期')}</dt><dd>${fmtDT(c.created_at)}</dd>
        ${hasCats ? `<dt>${T('Ангилал', '费用归属')}</dt><dd>${[...new Set(c.items.map((i) => i.category || c.category))].map((k) => catName(k, c.company)).join('<br>')}</dd>` : ''}
        <dt>${T('Нийт дүн', '合计')}</dt><dd style="font-size:18px;color:var(--c)"><b>${money(c.total, c.currency)}</b></dd>
      </dl>
    </div>
    <div class="card"><h3>${T('Зардлын задаргаа', '费用明细')}</h3>
      <table class="items"><tr><th>№</th><th>${T('Огноо', '日期')}</th><th>${T('Хураангуй', '摘要')}</th><th class="r">${T('Дүн', '金额')}</th></tr>
      ${c.items.map((i) => `<tr><td>${i.seq}</td><td style="white-space:nowrap">${esc(i.expense_date || '—')}</td><td>${esc(i.summary)}${hasCats ? `<div style="font-size:12px;color:var(--c)">${catName(i.category || c.category, c.company)}</div>` : ''}<div style="font-size:12px;color:var(--muted)">🧾 ${docLabels(i).replace(/<br>/g, ', ')}</div>${i.no_receipt_reason ? `<div style="font-size:12px;color:var(--warn)">${T('Тайлбар', '说明')}: ${esc(i.no_receipt_reason)}</div>` : ''}</td><td class="r">${money(i.amount, c.currency)}</td></tr>${i.photos && i.photos.length ? `<tr class="phrow"><td></td><td colspan="3">${thumbs(i.photos, allPh)}</td></tr>` : ''}`).join('')}
      <tr><td></td><td></td><td><b>${T('Нийт', '合计')}</b></td><td class="r"><b>${money(c.total, c.currency)}</b></td></tr></table>
      ${c.note ? `<p><b>${T('Тайлбар', '备注')}:</b> ${esc(c.note)}</p>` : ''}
    </div>
    <div class="card"><h3>${T('Хүлээн авах данс', '收款账户')}</h3>
      <dl class="kv"><dt>${T('Банк', '银行')}</dt><dd>${esc(c.bank)}</dd><dt>${T('Дансны нэр', '户名')}</dt><dd>${esc(c.account_name)}</dd><dt>${T('Дансны дугаар', '账号')}</dt><dd style="font-size:16px;letter-spacing:.5px"><b>${esc(c.account_no)}</b> <button class="chip" id="cp" style="padding:2px 8px">${T('Хуулах', '复制')}</button></dd></dl>
      ${c.account_warning ? `<div class="alert warn">⚠ ${T('Дансны анхааруулга (хүсэлт гаргагч баталгаажуулсан)', '账号提醒（申请人已确认继续提交）')}\n${esc(tr(c.account_warning))}</div>` : ''}
    </div>
    <div class="card"><h3>${T('Батлах явц', '审批进度')}</h3>${chainHtml(c)}</div>
    ${c.can_act && c.fwd_user_id ? `<div class="card"><h3>↪ ${T('Танд дамжуулсан — батлах', '转发给您审批')}</h3>
      <textarea id="cm" placeholder="${c.can_reject ? L('Тайлбар (буцаах бол заавал)', '意见（退回时必填）') : L('Тайлбар', '备注')}"></textarea>
      <div class="actions" style="margin-top:10px">${c.can_reject ? `<button class="btn bad" id="rj">✕ ${T('Буцаах', '退回')}</button>` : ''}<button class="btn ghost" id="fw">↪ ${T('Дахин дамжуулах', '再转发')}</button><button class="btn ok" id="ap">✓ ${T('Батлах', '同意')}</button></div>
    </div>` : ''}
    ${c.can_act && !c.fwd_user_id ? `<div class="card"><h3>${T(curStep.mn, curStep.zh)}: ${T(curStep.btn_mn, curStep.btn_zh)}</h3>
      ${isCashier ? `<div class="alert info">${T('Дээрх данс руу шилжүүлсний дараа «Төлбөр хийсэн» дарна уу.', '按上面的收款账户转账后，再点「确认已付款」。')}</div>` : ''}
      ${curStep.step === 5 ? `<div class="alert info">${T('Хэвлэсэн хуудсыг архивт хийсний дараа дарна уу.', '把打印好的报销单放进档案后，再点「确认已归档」。')}</div>` : ''}
      <textarea id="cm" placeholder="${c.can_reject ? L('Тайлбар (буцаах бол заавал)', '意见（退回时必填）') : L('Тайлбар', '备注')}"></textarea>
      <div class="actions" style="margin-top:10px">${c.can_reject ? `<button class="btn bad" id="rj">✕ ${T('Буцаах', '退回')}</button>` : ''}${c.can_forward ? `<button class="btn ghost" id="fw">↪ ${T('Батлаад дамжуулах', '同意并转发')}</button>` : ''}<button class="btn ok" id="ap">✓ ${T(curStep.btn_mn, curStep.btn_zh)}</button></div>
    </div>` : ''}
    <div class="actions" style="margin-bottom:12px">
      ${c.can_edit ? `<button class="btn" data-go="#/c/${S.company}/edit/${c.id}">✎ ${T('Засаад дахин илгээх', '修改并重新提交')}</button>` : ''}
      <button class="btn light" id="share">📤 ${T('Илгээх', '转发给审批人')}</button>
      <button class="btn light" data-go="#/c/${S.company}/print/${c.id}">🖨 ${T('Хэвлэх хуудас', '打印报销单')}</button>
      ${c.can_withdraw ? `<button class="btn ghost" id="wd" style="color:var(--warn);border-color:var(--warn)">↩ ${T('Буцаан татах', '撤回申请')}</button>` : ''}
      ${c.can_cancel ? `<button class="btn ghost" id="cx">${T('Бүр мөсөн цуцлах', '作废申请')}</button>` : ''}
    </div>
    <div class="card hist"><h3 style="color:var(--text)">${T('Түүх', '操作记录')}</h3>
      ${histHtml(c.history)}
    </div>
  </div>`;
  bindCommon();
  $app.querySelectorAll('[data-view]').forEach((im) => im.onclick = () => viewPhotos(allPh, +im.dataset.view));
  document.getElementById('share').onclick = () => {
    const who = c.fwd_user_name || (curStep ? L(curStep.mn, curStep.zh, ' / ') : '');
    const text = `${L('Төлбөрийн даалгавар', '报销申请', ' / ')} ${c.claim_no} · ${c.applicant_name} · ${money(c.total, c.currency)}\n${(c.items[0] || {}).summary || ''}${c.items.length > 1 ? ` (+${c.items.length - 1})` : ''}` +
      (curStep ? `\n${L('Батлах', '请审批', ' / ')}: ${who}` : `\n${L(S.meta.status[c.status].mn, S.meta.status[c.status].zh, ' / ')}`);
    shareDialog(c.claim_no, text, linkTo(`#/c/${c.company}/claim/${c.id}`));
  };
  const cp = document.getElementById('cp');
  if (cp) cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(c.account_no).then(() => toast('✓ ' + L('Хуулсан', '已复制'))); };
  const doAct = async (kind) => {
    const comment = document.getElementById('cm').value.trim();
    if (kind === 'reject' && !comment) { toast(L('Буцаах шалтгаанаа бичнэ үү', '请填写退回原因')); document.getElementById('cm').focus(); return; }
    const label = kind === 'reject' ? L('Буцаах уу?', '确定退回？', ' / ') : (c.fwd_user_id ? L('Батлах уу?', '确定同意？', ' / ') : isCashier ? L(`Төлсөн гэж баталгаажуулах уу? ${money(c.total, c.currency)}`, `确认已付款 ${money(c.total, c.currency)}？`, ' / ') : L(curStep.btn_mn + '?', curStep.btn_zh + '？', ' / '));
    if (!confirm(label)) return;
    try { await api('POST', `/api/claims/${c.id}/${kind}`, { comment }); toast('✓'); viewClaim(id); } catch (er) { toast(er.message, 4000); }
  };
  if (c.can_act) {
    document.getElementById('ap').onclick = () => doAct('approve');
    const rjb = document.getElementById('rj'); if (rjb) rjb.onclick = () => doAct('reject');
    const fwb = document.getElementById('fw'); if (fwb) fwb.onclick = () => forwardDialog(c.company, `/api/claims/${c.id}/forward`, () => viewClaim(id));
  }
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
    <h1>ТӨЛБӨРИЙН ДААЛГАВАР<span class="zh">费 用 报 销 单</span></h1>
    <div class="hdr"><span>Дугаар<span class="zh">单号</span>: <b>${esc(c.claim_no)}</b></span><span>Хүсэлт гаргасан<span class="zh">申请日期</span>: <b>${fmtD(c.created_at)}</b></span><span>Төлөв<span class="zh">状态</span>: <b>${st.mn} ${Z(st.zh)}</b></span></div>
    <table>
      <tr><td class="lbl">Хүсэлт гаргагч<span class="zh">申请人</span></td><td><b>${esc(c.applicant_name)}</b></td><td class="lbl">Нийт дүн<span class="zh">合计</span></td><td><b>${money(c.total, c.currency)}</b></td></tr>
    </table>
    <div class="sec">Зардлын задаргаа<span class="zh">费用明细</span></div>
    <table>
      <tr><th style="width:5%">№</th><th style="width:11%">Зардлын огноо<br><span class="zh">费用日期</span></th>${hasCats ? `<th style="width:17%">Ангилал<br><span class="zh">费用归属</span></th>` : ''}<th>Хураангуй<span class="zh">摘要</span></th><th style="width:24%">Баримт<br><span class="zh">凭证</span></th><th style="width:15%">Дүн<span class="zh">金额</span> (${curSym(c.currency)})</th></tr>
      ${c.items.map((i) => `<tr><td class="c">${i.seq}</td><td class="c" style="white-space:nowrap">${esc(i.expense_date || '—')}</td>${hasCats ? `<td>${esc(catOf(i.category || c.category).mn)}${Z(esc(catOf(i.category || c.category).zh))}</td>` : ''}<td>${esc(i.summary)}</td><td>${(i.doc_types && i.doc_types.length ? i.doc_types.map((k) => { const x = S.meta.doc_types.find((y) => y.code === k); return x ? x.mn + Z(x.zh) : k; }).join(', ') : (i.has_ebarimt ? 'И-баримт' + Z('有') : 'Баримтгүй' + Z('无')))}${i.no_receipt_reason ? `<br><small>${esc(i.no_receipt_reason)}</small>` : ''}</td><td class="r">${Number(i.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}</td></tr>`).join('')}
      <tr class="tot"><td colspan="${hasCats ? 5 : 4}" class="r">Нийт дүн<span class="zh">合计</span></td><td class="r">${money(c.total, c.currency)}</td></tr>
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
      ${c.chain.map((s) => `<tr><td>${s.mn} ${Z(s.zh)}</td><td>${s.done ? esc(s.done.user_name) : ''}</td><td class="c">${stampFor(s)}</td><td class="c">${s.done ? fmtDT(s.done.created_at) : ''}</td><td class="sig">${s.done && s.done.comment ? `<small>${esc(s.done.comment)}</small>` : ''}</td></tr>`+printFwd(c, s.step)).join('')}
    </table>
    <div class="foot"><span>Хэвлэсэн<span class="zh">打印时间</span>: ${fmtDT(new Date())}</span><span>${esc(c.claim_no)}</span></div>
  </div>
  ${hasPh ? `<div class="sheet photos-sheet"><div class="sec" style="margin-top:0">Хавсралт зураг<span class="zh">附件照片</span> — ${esc(c.claim_no)}</div>
    <div class="pgrid">${c.items.flatMap((i) => (i.photos || []).map((pid) => `<figure><img src="/api/photos/${pid}" alt=""><figcaption>#${i.seq} ${esc(i.expense_date || '')} ${esc(i.summary)} — ${money(i.amount, c.currency)}</figcaption></figure>`)).join('')}</div></div>` : ''}`;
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
  const comps = Object.keys(S.meta.companies);
  // 新账号默认在所有公司都是「员工」
  u = u || { name: '', is_admin: false, active: true, roles: Object.fromEntries(comps.map((c) => [c, ['member']])) };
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

// ================== 模块切换：报销 / 出库 / 采购 / 其他 ==================
const MODULES = [
  { key: 'EXP', mn: 'Төлбөрийн даалгавар', zh: '报销', icon: '🧾' },
  { key: 'OUT', mn: 'Бараа материалын борлуулалтын даалгавар', zh: '出库', icon: '📦' },
  { key: 'PUR', mn: 'Худалдан авалт', zh: '采购', icon: '🛒' },
  { key: 'OTH', mn: 'Бусад даалгавар', zh: '其他', icon: '📝' },
];
async function loadAllCounts() {
  try {
    const [a, b] = await Promise.all([api('GET', '/api/counts'), api('GET', '/api/rcounts')]);
    S.counts = a; S.rcounts = b;
  } catch {}
}
function moduleBar(active) {
  const rc = (S.rcounts || {})[S.company] || {};
  const ec = (S.counts || {})[S.company] || {};
  return `<div class="mods">${MODULES.map((m) => {
    const n = m.key === 'EXP' ? (ec.todo || 0) + (ec.rejected || 0) : ((rc[m.key] || {}).todo || 0) + ((rc[m.key] || {}).rejected || 0);
    return `<button data-go="${m.key === 'EXP' ? `#/c/${S.company}` : `#/c/${S.company}/r/${m.key}`}" class="${active === m.key ? 'on' : ''}"><span class="ic">${m.icon}</span>${T(m.mn, m.zh)}${n ? `<span class="badge">${n}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

// ================== 出库 / 采购 / 其他：列表 ==================
const RT = (type) => S.meta.req_types[type];
const SEE_ALL_ROLES = ['finance', 'exec', 'accountant', 'viewer'];
const reqSeeAll = (type, c = S.company) => S.me.is_admin || SEE_ALL_ROLES.some((r) => myRoles(c).includes(r)) || RT(type).see.some((r) => myRoles(c).includes(r));
const reqCanCreate = (type, c = S.company) => !RT(type).creator || myRoles(c).includes(RT(type).creator);
const reqIsApprover = (type, c = S.company) => ['finance', 'exec', 'accountant', 'parent'].some((r) => myRoles(c).includes(r)) || (type === 'OUT' && myRoles(c).includes('storekeeper'));
function reqStatus(r) {
  const cur = r.cur || (r.flow && r.flow[r.step_idx]);
  if (r.status === 'pending') {
    if (r.fwd_user_name) return `<span class="pill pending_exec">↪ ${esc(r.fwd_user_name)} · ${L('хянаж байна', '审批中')}</span>`;
    return `<span class="pill ${cur && cur.post ? 'pending_archive' : 'pending_finance'}">${L('Хүлээгдэж: ' + cur.mn, '待' + cur.zh)}</span>`;
  }
  if (r.status === 'done') return `<span class="pill archived">${r.type === 'OUT' ? L('Архивласан (дууссан)', '已归档（完成）') : L('Батлагдсан (дууссан)', '已批准（完成）')}</span>`;
  return statusPill(r.status);
}
const originTxt = (code, country) => { const o = S.meta.origins.find((x) => x.code === code); return o ? (code === 'OTHER' && country ? `${esc(country)}` : L(o.mn, o.zh)) : ''; };

async function viewReqList(type) {
  setTheme();
  const tabs = [];
  if (reqIsApprover(type)) tabs.push(['todo', T('Батлах', '待我审批')]);
  if (reqCanCreate(type) && !(isViewer() && !S.me.is_admin && !myRoles().some((r) => r !== 'viewer'))) tabs.push(['mine', T('Миний хүсэлт', '我的申请')]);
  if (reqSeeAll(type)) tabs.push(['all', T('Бүгд', '全部')]);
  if (!tabs.length) tabs.push(['mine', T('Миний хүсэлт', '我的申请')]);
  const tk = 'rtab-' + S.company + type;
  S.rtab = S.rtab || {};
  if (!tabs.some((t) => t[0] === S.rtab[tk])) S.rtab[tk] = tabs.some((t) => t[0] === ls.get(tk)) ? ls.get(tk) : tabs[0][0];
  const tab = S.rtab[tk];
  await loadAllCounts();
  const rc = ((S.rcounts || {})[S.company] || {})[type] || {};
  // 有人转发给我时，即使不是审批人也显示「待我审批」
  if (rc.todo && !tabs.some((t) => t[0] === 'todo')) tabs.unshift(['todo', T('Батлах', '待我审批')]);
  const f = (S.rfilters = S.rfilters || {})[tk] = (S.rfilters || {})[tk] || {};
  $app.innerHTML = `${topBar()}<div class="wrap">
    ${moduleBar(type)}
    ${reqCanCreate(type) ? `<p style="margin-top:0"><button class="btn block" data-go="#/c/${S.company}/r/${type}/new">＋ ${T('Шинэ ' + RT(type).mn.toLowerCase(), '新建' + RT(type).zh.replace('审批', '申请'))}</button></p>`
      : (type === 'OUT' ? `<div class="alert info">${T('Зарлагын хүсэлтийг зөвхөн нярав гаргана.', '出库申请只能由库管提出。')}</div>` : '')}
    <div class="tabs">${tabs.map(([k, l]) => `<button data-rtab="${k}" class="${tab === k ? 'on' : ''}">${l}${k === 'todo' && rc.todo ? `<span class="badge">${rc.todo}</span>` : ''}${k === 'mine' && rc.rejected ? `<span class="badge">${rc.rejected}</span>` : ''}</button>`).join('')}</div>
    ${tab === 'all' ? `<div class="filters">
      <select id="rfs"><option value="">${L('Бүх төлөв', '全部状态')}</option>${[['pending', 'Хүлээгдэж байгаа', '审批中'], ['done', 'Дууссан', '已完成'], ['rejected', 'Буцаагдсан', '已退回'], ['withdrawn', 'Буцаан татсан', '已撤回'], ['cancelled', 'Цуцалсан', '已作废']].map(([k, a, b]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${L(a, b)}</option>`).join('')}</select>
      <input type="month" id="rfm" value="${esc(f.month || '')}">
      <input type="search" id="rfq" class="full" placeholder="${L('Дугаар, нэр, бараа', '单号/姓名/物品')}" value="${esc(f.q || '')}">
    </div>` : ''}
    <div id="list"><div class="empty">…</div></div>
  </div>`;
  bindCommon();
  $app.querySelectorAll('[data-rtab]').forEach((b) => b.onclick = () => { S.rtab[tk] = b.dataset.rtab; ls.set(tk, b.dataset.rtab); viewReqList(type); });
  const load = async () => {
    const qs = new URLSearchParams({ company: S.company, type, scope: tab });
    if (tab === 'all') { if (f.status) qs.set('status', f.status); if (f.month) qs.set('month', f.month); if (f.q) qs.set('q', f.q); }
    const rows = await api('GET', '/api/requests?' + qs);
    const el = document.getElementById('list'); if (!el) return;
    if (!rows.length) { el.innerHTML = `<div class="empty">${tab === 'todo' ? T('Батлах хүсэлт алга', '暂无待审批') : T('Хүсэлт алга', '暂无记录')}</div>`; return; }
    el.innerHTML = rows.map((r) => `<a class="claim" href="#/c/${S.company}/req/${r.id}">
      <div class="l1"><span><b>${esc(r.req_no)}</b> · ${esc(r.applicant_name)}</span>${Number(r.total) ? `<span class="amt">${money(r.total, r.currency)}</span>` : ''}</div>
      <div class="sum">${esc(r.first || '')}${r.item_count > 1 ? ` <span class="zh">+${r.item_count - 1}</span>` : ''}${r.receiver ? ` <span class="zh">→ ${esc(r.receiver)}</span>` : ''}</div>
      <div class="meta">${reqStatus({ ...r, type })}${r.origin ? `<span>${r.origin === 'MN' ? '🇲🇳' : '🌏'} ${originTxt(r.origin)}</span>` : ''}<span>${fmtD(r.created_at)}</span>${r.photo_count ? `<span>📷 ${r.photo_count}</span>` : ''}</div>
    </a>`).join('');
  };
  if (tab === 'all') {
    const fs = document.getElementById('rfs'), fm = document.getElementById('rfm'), fq = document.getElementById('rfq');
    const upd = () => { f.status = fs.value; f.month = fm.value; f.q = fq.value.trim(); load(); };
    fs.onchange = upd; fm.onchange = upd; let tm; fq.oninput = () => { clearTimeout(tm); tm = setTimeout(upd, 350); };
  }
  load();
}

// ================== 出库 / 采购 / 其他：填写 ==================
async function viewReqForm(type, editId) {
  setTheme();
  const t = RT(type);
  const prods = [...(S.meta.products[S.company] || []), S.meta.other_product];
  const customers = type === 'OUT' ? await api('GET', '/api/customers?company=' + S.company) : [];
  let d, photos = [], last = null, uploading = 0, upCount = 0;
  const blankItem = () => (type === 'OUT' ? { product: '', name: '', spec: '', qty: '', unit: '', price: '' } : { name: '', spec: '', qty: '', unit: '', price: '' });
  if (editId) {
    last = await api('GET', '/api/requests/' + editId);
    if (!last.can_edit) { toast(L('Засах боломжгүй', '不能修改')); return go(`#/c/${S.company}/req/${editId}`); }
    d = JSON.parse(JSON.stringify(last.data)); d.currency = d.currency || 'MNT'; photos = last.photos.slice();
    (d.items || []).forEach((it) => { ['qty', 'price'].forEach((k) => { if (it[k] == null) it[k] = ''; }); if (type === 'OUT') { const p = prods.find((x) => x.code === it.product); if (p && !p.free) it.name = ''; } });
  } else {
    d = type === 'OTH' ? { currency: 'MNT', title: '', content: '', amount: '' } : type === 'OUT' ? { currency: 'MNT', items: [blankItem()], receiver: '', purpose: 'SALE', note: '' } : { currency: 'MNT', items: [blankItem()], origin: '', country: '', supplier: '', reason: '', need_date: '', note: '' };
  }
  const rj = last ? last.history.filter((h) => h.action === 'rejected' || h.action === 'withdrawn').pop() : null;
  $app.innerHTML = `${topBar(`#/c/${S.company}/r/${type}`)}<div class="wrap">
    <h2 style="margin:4px 2px 12px;font-size:18px">${T(t.mn, t.zh)}</h2>
    ${rj ? `<div class="alert ${rj.action === 'withdrawn' ? 'warn' : 'bad'}">${rj.action === 'withdrawn' ? T('Та буцаан татсан', '您已撤回') : `${T('Буцаасан', '退回')}: <b>${esc(rj.user_name)}</b>`}${rj.comment ? ' — ' + esc(rj.comment) : ''}<br><small>${T('Дахин илгээхэд эхнээс нь дахин батлагдана.', '重新提交后要从头重新审批。')}</small></div>` : ''}
    <div id="rform"></div>
    <div class="card"><h3>📷 ${T('Зураг / хавсралт', '照片 / 附件')} <span class="zh">${T('заавал биш', '选填')}</span></h3><div id="rph"></div></div>
    <div id="ferr"></div>
    <p><button class="btn block" id="submit" style="padding:14px">${editId ? T('Засаад дахин илгээх', '修改后重新提交') : T('Батлуулахаар илгээх', '提交审批')}</button></p>
  </div>`;
  bindCommon();

  const itemsHtml = () => d.items.map((it, i) => {
    const p = type === 'OUT' ? prods.find((x) => x.code === it.product) : null;
    const unitTxt = p && p.unit ? L(p.unit.mn, p.unit.zh, ' / ') : null;
    const amt = (Number(it.qty) || 0) * (Number(it.price) || 0);
    if (type === 'OUT') return `<div class="item" data-i="${i}"><span class="no">#${i + 1}</span>${d.items.length > 1 ? `<button type="button" class="del" data-del="${i}">✕ ${T('Устгах', '删除')}</button>` : ''}
      <label class="f">${T('Барааны нэр', '产品名称')}</label><select data-k="product"><option value="">— ${L('Сонгох', '请选择')} —</option>${prods.map((x) => `<option value="${x.code}" ${it.product === x.code ? 'selected' : ''}>${esc(L(x.mn, x.zh))}</option>`).join('')}</select>
      ${p && p.free ? `<label class="f">${T('Барааны нэр (бичих)', '物品名称（手填）')}</label><input type="text" data-k="name" value="${esc(it.name)}">` : ''}
      ${p && p.spec ? `<label class="f">${p.code === 'CARTON' ? T('Хэмжээ, нэр', '纸箱尺寸和名称') : T('Үзүүлэлт', '规格')}${p.code === 'CARTON' ? '' : ` <span class="zh">${T('заавал биш', '选填')}</span>`}</label><input type="text" data-k="spec" value="${esc(it.spec)}" placeholder="${p.code === 'CARTON' ? L('Жишээ: 40×30×25 см, 5 давхар', '例：40×30×25 cm 五层') : ''}">` : ''}
      <div class="row">
        <div><label class="f">${T('Тоо хэмжээ', '数量')}${unitTxt ? ` <span class="zh">(${esc(unitTxt)})</span>` : ''}</label><input type="number" data-k="qty" inputmode="decimal" min="0" step="any" value="${esc(it.qty)}"></div>
        ${p && p.free ? `<div><label class="f">${T('Нэгж', '单位')}</label><input type="text" data-k="unit" value="${esc(it.unit)}" placeholder="${L('кг, ширхэг…', 'kg、个…')}"></div>` : ''}
      </div>
      <div class="row">
        <div><label class="f">${T('Нэгжийн үнэ (₮)', '单价 (₮)')}${d.purpose === 'SALE' ? ' <span style="color:var(--bad)">*</span>' : ` <span class="zh">${T('заавал биш', '选填')}</span>`}</label><input type="number" data-k="price" inputmode="decimal" min="0" step="any" value="${esc(it.price)}"></div>
        <div><label class="f">${T('Нийт үнэ', '总价')}</label><input type="text" class="amtv" value="${amt ? money(amt, 'MNT') : ''}" disabled></div>
      </div>
    </div>`;
    return `<div class="item" data-i="${i}"><span class="no">#${i + 1}</span>${d.items.length > 1 ? `<button type="button" class="del" data-del="${i}">✕ ${T('Устгах', '删除')}</button>` : ''}
      ${type === 'OUT' ? `<label class="f">${T('Бараа', '产品')}</label><select data-k="product"><option value="">— ${L('Сонгох', '请选择')} —</option>${prods.map((x) => `<option value="${x.code}" ${it.product === x.code ? 'selected' : ''}>${esc(L(x.mn, x.zh))}</option>`).join('')}</select>` : ''}
      ${type !== 'OUT' || (p && p.free) ? `<label class="f">${T('Барааны нэр', '物品名称')}</label><input type="text" data-k="name" value="${esc(it.name)}">` : ''}
      ${type !== 'OUT' || (p && p.spec) ? `<label class="f">${p && p.code === 'CARTON' ? T('Хэмжээ, нэр', '纸箱尺寸和名称') : T('Үзүүлэлт, хэмжээ', '规格型号')}${p && p.code === 'CARTON' ? '' : ` <span class="zh">${T('заавал биш', '选填')}</span>`}</label><input type="text" data-k="spec" value="${esc(it.spec)}" placeholder="${p && p.code === 'CARTON' ? L('Жишээ: 40×30×25 см, 5 давхар', '例：40×30×25 cm 五层') : ''}">` : ''}
      <div class="row">
        <div><label class="f">${T('Тоо хэмжээ', '数量')}</label><input type="number" data-k="qty" inputmode="decimal" min="0" step="any" value="${esc(it.qty)}"></div>
        <div><label class="f">${T('Нэгж', '单位')}</label>${unitTxt ? `<input type="text" value="${esc(unitTxt)}" disabled>` : `<input type="text" data-k="unit" value="${esc(it.unit)}" placeholder="${L('кг, ширхэг…', 'kg、个…')}">`}</div>
      </div>
      <div class="row">
        <div><label class="f">${type === 'PUR' ? T(`Төсөвт үнэ (${curSym(d.currency)})`, `预估单价 (${curSym(d.currency)})`) : T(`Нэгжийн үнэ (${curSym(d.currency)})`, `单价 (${curSym(d.currency)})`)} <span class="zh">${T('заавал биш', '选填')}</span></label><input type="number" data-k="price" inputmode="decimal" min="0" step="any" value="${esc(it.price)}"></div>
        <div><label class="f">${T('Дүн', '金额')}</label><input type="text" class="amtv" value="${amt ? money(amt, d.currency) : ''}" disabled></div>
      </div>
    </div>`;
  }).join('') + `<button type="button" class="btn light block" id="add">＋ ${T('Мөр нэмэх', '增加一行')}</button><div class="total"><span>${T('Нийт дүн', '合计')}</span><b id="tot"></b></div>`;

  const render = () => {
    const box = document.getElementById('rform');
    if (type === 'OTH') {
      box.innerHTML = `<div class="card">
        ${curSeg(d.currency)}
        <label class="f">${T('Гарчиг', '标题')}</label><input type="text" data-f="title" value="${esc(d.title)}">
        <label class="f">${T('Агуулга', '内容 / 事由')}</label><textarea data-f="content" style="min-height:140px">${esc(d.content)}</textarea>
        <label class="f">${T(`Дүн (${curSym(d.currency)})`, `金额 (${curSym(d.currency)})`)} <span class="zh">${T('заавал биш', '选填')}</span></label><input type="number" data-f="amount" inputmode="decimal" value="${esc(d.amount ?? '')}">
      </div>`;
    } else if (type === 'OUT') {
      const known = customers.some((c) => c.name.toLowerCase() === String(d.receiver || '').trim().replace(/\s+/g, ' ').toLowerCase());
      box.innerHTML = `<div class="card"><h3>1. ${T('Харилцагч', '客户')}</h3>
          <div class="combo"><input type="text" id="cust" autocomplete="off" value="${esc(d.receiver)}" placeholder="${L('Сонгох эсвэл нэрээр хайх…', '点击选择，或输入名称搜索…')}"><span class="combo-arrow">▾</span>
          <div class="combo-list hidden" id="custlist"></div></div>
          <div id="custmsg" style="margin-top:6px">${d.receiver ? (known ? `<span style="color:var(--ok)">✓ ${T('Жагсаалтад байна', '已在客户名单中')}</span>` : `<span style="color:var(--warn)">${T('Жагсаалтад алга', '名单里没有这个客户')}</span>`) : ''}</div>
          <button type="button" class="btn light" id="newcust" style="margin-top:8px">＋ ${T('Шинэ харилцагч нэмэх', '新增客户')}</button>
        </div>
        <div class="card"><h3>2. ${T('Бараа', '产品')}</h3>${itemsHtml()}</div>
        <div class="card"><h3>3. ${T('Зориулалт', '出库用途')}</h3>
          <label class="f" style="margin-top:0">${T('Зориулалт', '出库用途')}</label>
          <div class="seg small">${S.meta.purposes.map((x) => `<button type="button" data-pur="${x.code}" class="${d.purpose === x.code ? 'on' : ''}">${esc(x.mn)}<span class="zh">${esc(x.zh)}</span></button>`).join('')}</div>
          <label class="f">${T('Тайлбар', '备注')} <span class="zh">${T('заавал биш', '选填')}</span></label><textarea data-f="note">${esc(d.note)}</textarea>
        </div>`;
    } else {
      const o = S.meta.origins.find((x) => x.code === d.origin);
      box.innerHTML = `<div class="card"><h3>1. ${T('Хаанаас худалдан авах', '采购来源')}</h3>
          <div class="seg small">${S.meta.origins.map((x) => `<button type="button" data-org="${x.code}" class="${d.origin === x.code ? 'on' : ''}">${x.foreign ? '🌏' : '🇲🇳'} ${esc(x.mn)}<span class="zh">${esc(x.zh)}</span></button>`).join('')}</div>
          ${d.origin === 'OTHER' ? `<label class="f">${T('Улсын нэр', '国家名称')}</label><input type="text" data-f="country" value="${esc(d.country)}">` : ''}
          ${o && o.foreign ? `<div class="alert warn">🌏 ${T('Гадаадаас худалдан авах тул эх компани (Bagana) мөн батална.', '国外采购：财务经理、执行经理之后，还需要母公司 Bagana 审批。')}</div>` : ''}
        </div>
        <div class="card"><h3>2. ${T('Худалдан авах бараа', '采购物品')}</h3>${curSeg(d.currency)}${itemsHtml()}</div>
        <div class="card"><h3>3. ${T('Дэлгэрэнгүй', '详细信息')}</h3>
          <label class="f" style="margin-top:0">${T('Худалдан авах шалтгаан', '采购原因 / 用途')}</label><textarea data-f="reason">${esc(d.reason)}</textarea>
          <label class="f">${T('Нийлүүлэгч', '供应商')} <span class="zh">${T('заавал биш', '选填')}</span></label><input type="text" data-f="supplier" value="${esc(d.supplier)}">
          <label class="f">${T('Хэрэгтэй огноо', '需要日期')} <span class="zh">${T('заавал биш', '选填')}</span></label><input type="date" data-f="need_date" value="${esc(d.need_date)}">
          <label class="f">${T('Тайлбар', '备注')} <span class="zh">${T('заавал биш', '选填')}</span></label><textarea data-f="note">${esc(d.note)}</textarea>
        </div>`;
    }
    box.querySelectorAll('[data-f]').forEach((el) => el.oninput = () => { d[el.dataset.f] = el.value; });
    const cu = document.getElementById('cust');
    if (cu) {
      const chk = () => {
        d.receiver = cu.value;
        const v = cu.value.trim().replace(/\s+/g, ' ').toLowerCase();
        const ok = customers.some((c) => c.name.toLowerCase() === v);
        document.getElementById('custmsg').innerHTML = !v ? '' : ok ? `<span style="color:var(--ok)">✓ ${T('Жагсаалтад байна', '已在客户名单中')}</span>` : `<span style="color:var(--warn)">${T('Жагсаалтад алга — доорх товчоор шинээр нэмнэ үү', '名单里没有这个客户，请点下面「新增客户」')}</span>`;
      };
      // 自制下拉选择：点输入框就列出客户，输入文字会筛选
      const listEl = document.getElementById('custlist');
      const showList = () => {
        const q = cu.value.trim().toLowerCase();
        const all = customers.filter((c) => !q || c.name.toLowerCase().includes(q));
        const hits = all.slice(0, 60);
        listEl.innerHTML = hits.length
          ? hits.map((c) => `<div class="combo-item" data-cid="${c.id}">${esc(c.name)}</div>`).join('') + (all.length > hits.length ? `<div class="combo-more">${T(`… өөр ${all.length - hits.length}, нэрээр хайна уу`, `… 还有 ${all.length - hits.length} 个，请输入名称搜索`)}</div>` : '')
          : `<div class="combo-more">${T('Олдсонгүй — «Шинэ харилцагч нэмэх» дарна уу', '没有找到，请点「新增客户」')}</div>`;
        listEl.classList.remove('hidden');
        listEl.querySelectorAll('[data-cid]').forEach((it) => {
          const pick = (e) => {
            e.preventDefault();
            cu.value = customers.find((c) => c.id === +it.dataset.cid).name;
            listEl.classList.add('hidden'); chk(); cu.blur();
          };
          it.onmousedown = pick; it.onclick = pick;
        });
      };
      cu.onfocus = showList;
      cu.oninput = () => { chk(); showList(); };
      cu.onblur = () => setTimeout(() => listEl.classList.add('hidden'), 250);
      cu.onchange = chk;
      document.querySelector('.combo-arrow').onclick = () => cu.focus();
      document.getElementById('newcust').onclick = () => {
        modal(`<h3>＋ ${T('Шинэ харилцагч', '新增客户')}</h3>
          <label class="f">${T('Харилцагчийн нэр', '客户名称')}</label><input type="text" id="ncn" value="${esc(cu.value)}" placeholder="${L('Жишээ: Баян өндөг ХХК', '例：Баян өндөг ХХК')}">
          <div id="ncerr"></div>
          <div class="actions" style="margin-top:12px"><button class="btn ghost" id="ncx">${T('Болих', '取消')}</button><button class="btn" id="ncy">${T('Нэмэх', '添加')}</button></div>`);
        document.getElementById('ncx').onclick = closeModal;
        document.getElementById('ncy').onclick = async () => {
          try {
            const c = await api('POST', '/api/customers', { company: S.company, name: document.getElementById('ncn').value });
            if (!customers.some((x) => x.id === c.id)) customers.push(c);
            customers.sort((a, b) => a.name.localeCompare(b.name));
            d.receiver = c.name; closeModal(); render();
            toast('✓ ' + (c.existed ? L('Жагсаалтад өмнө нь байсан', '这个客户已经在名单里了') : L('Нэмлээ', '已添加')));
          } catch (er) { document.getElementById('ncerr').innerHTML = `<div class="alert bad">${esc(er.message)}</div>`; }
        };
      };
    }
    box.querySelectorAll('[data-cur]').forEach((b) => b.onclick = () => { d.currency = b.dataset.cur; render(); });
    box.querySelectorAll('[data-pur]').forEach((b) => b.onclick = () => { d.purpose = b.dataset.pur; render(); });
    box.querySelectorAll('[data-org]').forEach((b) => b.onclick = () => { d.origin = b.dataset.org; render(); });
    box.querySelectorAll('.item').forEach((el) => {
      const i = +el.dataset.i;
      el.querySelectorAll('[data-k]').forEach((inp) => {
        const k = inp.dataset.k;
        if (k === 'product') inp.onchange = () => { d.items[i].product = inp.value; render(); };
        else inp.oninput = () => {
          d.items[i][k] = inp.value;
          if (k === 'qty' || k === 'price') { const a = (Number(d.items[i].qty) || 0) * (Number(d.items[i].price) || 0); el.querySelector('.amtv').value = a ? money(a, d.currency) : ''; calc(); }
        };
      });
      const del = el.querySelector('[data-del]'); if (del) del.onclick = () => { d.items.splice(i, 1); render(); };
    });
    const add = document.getElementById('add');
    if (add) add.onclick = () => { d.items.push(blankItem()); render(); };
    calc();
  };
  const calc = () => { const el = document.getElementById('tot'); if (el) el.textContent = money(d.items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.price) || 0), 0), d.currency); };
  const renderPh = () => {
    const el = document.getElementById('rph');
    el.innerHTML = `<div class="thumbs">${photos.map((id, k) => `<div class="th"><img src="/api/photos/${id}" data-pv="${k}" alt=""><button type="button" data-rmp="${k}">✕</button></div>`).join('')}
      ${upCount ? `<div class="th add">⏳ ${upCount}</div>` : ''}
      ${photos.length < 20 ? `<label class="th add">＋📷<small>${T('Зураг', '照片')}</small><input type="file" accept="image/*" multiple hidden id="rup"></label>` : ''}</div>`;
    el.querySelectorAll('[data-rmp]').forEach((b) => b.onclick = () => { photos.splice(+b.dataset.rmp, 1); renderPh(); });
    el.querySelectorAll('[data-pv]').forEach((im) => im.onclick = () => viewPhotos(photos, +im.dataset.pv));
    const up = document.getElementById('rup');
    if (up) up.onchange = async () => {
      const files = [...up.files].slice(0, 20 - photos.length);
      uploading += files.length; upCount += files.length; renderPh();
      for (const fl of files) { try { photos.push(await uploadPhoto(fl)); } catch (er) { toast(er.message, 4000); } uploading--; upCount--; renderPh(); }
    };
  };
  render(); renderPh();

  document.getElementById('submit').onclick = async () => {
    if (uploading > 0) { toast(L('Зураг хуулж байна, түр хүлээнэ үү', '照片还在上传，请稍等')); return; }
    const data = { ...d };
    if (data.items) data.items = data.items.map((it) => ({ ...it, qty: it.qty === '' ? null : Number(it.qty), price: it.price === '' ? null : Number(it.price) }));
    if (type === 'OTH') data.amount = d.amount === '' || d.amount == null ? null : Number(d.amount);
    const btn = document.getElementById('submit'); btn.disabled = true;
    try {
      const r = editId ? await api('PUT', '/api/requests/' + editId, { data, photo_ids: photos }) : await api('POST', '/api/requests', { company: S.company, type, data, photo_ids: photos });
      toast('✓ ' + L('Илгээлээ', '已提交'));
      go(`#/c/${S.company}/req/${r.id}`);
    } catch (er) {
      btn.disabled = false;
      document.getElementById('ferr').innerHTML = `<div class="alert bad">${esc(er.message)}</div>`;
      document.getElementById('ferr').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
}

// ================== 出库 / 采购 / 其他：详情与审批 ==================
function reqBody(r) {
  const d = r.data, t = r.type;
  const money_ = (n) => money(n, d.currency);
  const purpose = (code) => { const x = S.meta.purposes.find((p) => p.code === code); return x ? T(x.mn, x.zh) : ''; };
  if (t === 'OTH') return `<div class="card"><h3>${esc(d.title)}</h3><div style="white-space:pre-wrap">${esc(d.content)}</div>${d.amount != null ? `<p><b>${T('Дүн', '金额')}:</b> ${money_(d.amount)}</p>` : ''}</div>`;
  const items = `<table class="items"><tr><th>№</th><th>${T('Бараа', '物品')}</th><th class="r">${T('Тоо', '数量')}</th><th class="r">${T('Дүн', '金额')}</th></tr>
    ${d.items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(tr(it.name))}${it.spec ? `<div style="font-size:12.5px;color:var(--muted)">${esc(it.spec)}</div>` : ''}</td><td class="r">${Number(it.qty).toLocaleString('en-US')}<div style="font-size:12px;color:var(--muted)">${esc(tr(it.unit))}</div></td><td class="r">${it.amount != null ? money_(it.amount) : '—'}${it.price != null ? `<div style="font-size:12px;color:var(--muted)">@ ${money_(it.price)}</div>` : ''}</td></tr>`).join('')}
    ${Number(r.total) ? `<tr><td></td><td><b>${T('Нийт', '合计')}</b></td><td></td><td class="r"><b>${money_(r.total)}</b></td></tr>` : ''}</table>`;
  if (t === 'OUT') return `<div class="card"><dl class="kv"><dt>${T('Харилцагч', '客户')}</dt><dd><b>${esc(d.receiver)}</b></dd><dt>${T('Зориулалт', '用途')}</dt><dd>${purpose(d.purpose)}</dd>${d.note ? `<dt>${T('Тайлбар', '备注')}</dt><dd>${esc(d.note)}</dd>` : ''}</dl></div>
    <div class="card"><h3>${T('Бараа', '产品')}</h3>${items}</div>`;
  const o = S.meta.origins.find((x) => x.code === d.origin) || {};
  return `<div class="card"><dl class="kv"><dt>${T('Хаанаас', '采购来源')}</dt><dd>${o.foreign ? '🌏' : '🇲🇳'} ${T(o.mn || '', o.zh || '')}${d.origin === 'OTHER' ? ' — ' + esc(d.country) : ''}</dd>
      ${d.supplier ? `<dt>${T('Нийлүүлэгч', '供应商')}</dt><dd>${esc(d.supplier)}</dd>` : ''}${d.need_date ? `<dt>${T('Хэрэгтэй огноо', '需要日期')}</dt><dd>${esc(d.need_date)}</dd>` : ''}
      <dt>${T('Шалтгаан', '采购原因')}</dt><dd style="white-space:pre-wrap">${esc(d.reason)}</dd>${d.note ? `<dt>${T('Тайлбар', '备注')}</dt><dd>${esc(d.note)}</dd>` : ''}</dl></div>
    <div class="card"><h3>${T('Худалдан авах бараа', '采购物品')}</h3>${items}</div>`;
}

async function viewReq(id) {
  setTheme();
  const r = await api('GET', '/api/requests/' + id);
  if (S.company !== r.company) { S.company = r.company; setTheme(); }
  const cur = r.status === 'pending' ? r.flow[r.step_idx] : null;
  const t = RT(r.type);
  $app.innerHTML = `${topBar(`#/c/${r.company}/r/${r.type}`)}<div class="wrap">
    <div class="card">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b style="font-size:17px">${esc(r.req_no)}</b>${reqStatus(r)}</div>
      <dl class="kv" style="margin:12px 0 0">
        <dt>${T('Төрөл', '类型')}</dt><dd>${T(t.mn, t.zh)}</dd>
        <dt>${T('Хүсэлт гаргагч', '申请人')}</dt><dd>${esc(r.applicant_name)}</dd>
        <dt>${T('Огноо', '日期')}</dt><dd>${fmtDT(r.created_at)}</dd>
        ${Number(r.total) ? `<dt>${T('Нийт дүн', '合计')}</dt><dd style="font-size:18px;color:var(--c)"><b>${money(r.total, r.data.currency)}</b></dd>` : ''}
      </dl>
    </div>
    ${reqBody(r)}
    ${r.photos.length ? `<div class="card"><h3>📷 ${T('Зураг', '照片')}</h3>${thumbs(r.photos, r.photos)}</div>` : ''}
    <div class="card"><h3>${T('Батлах явц', '审批进度')}</h3>${chainHtml(r, true)}</div>
    ${r.can_act ? `<div class="card"><h3>${r.fwd_user_id ? `↪ ${T('Танд хянуулахаар илгээсэн', '转交给您审批')}` : `${T(cur.mn, cur.zh)}: ${T(cur.btn_mn, cur.btn_zh)}`}</h3>
      ${r.fwd_user_id ? `<div class="alert info">${T('Таныг баталсны дараа Гүйцэтгэх захиралд буцаж очно.', '您同意后，单子回到执行经理那里做最后审批。')}${(() => { const f = (r.forwards || []).filter((x) => x.state === 'pending').pop(); return f && f.note ? `<br>💬 ${esc(f.by)}: ${esc(f.note)}` : ''; })()}</div>` : ''}
      ${!r.fwd_user_id && cur.action === 'issued' ? `<div class="alert info">${T('Барааг хүлээлгэн өгсний дараа дарна уу.', '物品实际出库交付后，再点「确认已出库」。')}</div>` : ''}
      ${!r.fwd_user_id && cur.action === 'archived' ? `<div class="alert info">${T('Хэвлэсэн хуудсыг архивт хийсний дараа дарна уу.', '把打印好的单据放进档案后，再点「确认已归档」。')}</div>` : ''}
      <textarea id="cm" placeholder="${r.can_reject ? L('Тайлбар (буцаах бол заавал)', '意见（退回时必填）') : L('Тайлбар', '备注')}"></textarea>
      <div class="actions" style="margin-top:10px">${r.can_reject ? `<button class="btn bad" id="rj">✕ ${T('Буцаах', '退回')}</button>` : ''}${r.can_forward ? `<button class="btn ghost" id="fw">↪ ${T('Өөр хүнээр хянуулах', '转给他人先审')}</button>` : ''}<button class="btn ok" id="ap">✓ ${r.fwd_user_id ? T('Батлах', '同意') : T(cur.btn_mn, cur.btn_zh)}</button></div>
    </div>` : ''}
    <div class="actions" style="margin-bottom:12px">
      ${r.can_edit ? `<button class="btn" data-go="#/c/${r.company}/r/${r.type}/edit/${r.id}">✎ ${T('Засаад дахин илгээх', '修改并重新提交')}</button>` : ''}
      <button class="btn light" id="share">📤 ${T('Илгээх', '转发给审批人')}</button>
      <button class="btn light" data-go="#/c/${r.company}/rprint/${r.id}">🖨 ${T('Хэвлэх хуудас', '打印单据')}</button>
      ${r.can_withdraw ? `<button class="btn ghost" id="wd" style="color:var(--warn);border-color:var(--warn)">↩ ${T('Буцаан татах', '撤回申请')}</button>` : ''}
      ${r.can_cancel ? `<button class="btn ghost" id="cx">${T('Бүр мөсөн цуцлах', '作废申请')}</button>` : ''}
    </div>
    <div class="card hist"><h3 style="color:var(--text)">${T('Түүх', '操作记录')}</h3>${histHtml(r.history)}</div>
  </div>`;
  bindCommon();
  $app.querySelectorAll('[data-view]').forEach((im) => im.onclick = () => viewPhotos(r.photos, +im.dataset.view));
  document.getElementById('share').onclick = () => {
    const d = r.data;
    const first = d.title || (d.items && d.items[0] ? tr(d.items[0].name) + (d.items.length > 1 ? ` (+${d.items.length - 1})` : '') : '');
    const who = r.fwd_user_name || (cur ? L(cur.mn, cur.zh, ' / ') : '');
    const text = `${L(t.mn, t.zh, ' / ')} ${r.req_no} · ${r.applicant_name}${Number(r.total) ? ' · ' + money(r.total, d.currency) : ''}\n${first}` +
      (r.status === 'pending' ? `\n${L('Батлах', '请审批', ' / ')}: ${who}` : '');
    shareDialog(r.req_no, text, linkTo(`#/c/${r.company}/req/${r.id}`));
  };
  const doAct = async (kind) => {
    const comment = document.getElementById('cm').value.trim();
    if (kind === 'reject' && !comment) { toast(L('Буцаах шалтгаанаа бичнэ үү', '请填写退回原因')); document.getElementById('cm').focus(); return; }
    const label = kind === 'reject' ? L('Буцаах уу?', '确定退回？', ' / ') : r.fwd_user_id ? L('Батлах уу?', '确定同意？', ' / ') : L(cur.btn_mn + '?', cur.btn_zh + '？', ' / ');
    if (!confirm(label)) return;
    try { await api('POST', `/api/requests/${r.id}/${kind}`, { comment }); toast('✓'); viewReq(id); } catch (er) { toast(er.message, 4000); }
  };
  if (r.can_act) {
    document.getElementById('ap').onclick = () => doAct('approve');
    const rjb = document.getElementById('rj'); if (rjb) rjb.onclick = () => doAct('reject');
    const fwb = document.getElementById('fw'); if (fwb) fwb.onclick = () => forwardDialog(r.company, `/api/requests/${r.id}/forward`, () => viewReq(id));
  }
  const wd = document.getElementById('wd');
  if (wd) wd.onclick = () => {
    modal(`<h3>↩ ${T('Хүсэлтээ буцаан татах уу?', '确定撤回这张申请吗？')}</h3>
      <div class="alert info">${T('Буцаан татсны дараа засаад дахин илгээнэ. Дахин илгээхэд эхнээс нь дахин батлагдана.', '撤回后可以修改再提交，重新提交后从头重新审批。')}</div>
      <label class="f">${T('Шалтгаан', '撤回原因')} <span class="zh">${T('заавал биш', '选填')}</span></label><textarea id="wdc"></textarea>
      <div class="actions" style="margin-top:12px"><button class="btn ghost" id="wdn">${T('Болих', '取消')}</button><button class="btn bad" id="wdy">${T('Буцаан татах', '确认撤回')}</button></div>`);
    document.getElementById('wdn').onclick = closeModal;
    document.getElementById('wdy').onclick = async () => {
      try { await api('POST', `/api/requests/${r.id}/withdraw`, { comment: document.getElementById('wdc').value }); closeModal(); toast('✓'); viewReq(id); }
      catch (er) { closeModal(); toast(er.message, 4000); viewReq(id); }
    };
  };
  const cx = document.getElementById('cx');
  if (cx) cx.onclick = async () => { if (!confirm(L('Бүр мөсөн цуцлах уу? Дахин сэргээх боломжгүй.', '确定作废？作废后不能恢复。', ' / '))) return; await api('POST', `/api/requests/${r.id}/cancel`); toast('✓'); viewReq(id); };
}

// ================== 出库 / 采购 / 其他：打印（中蒙对照） ==================
async function viewReqPrint(id) {
  const r = await api('GET', '/api/requests/' + id);
  const comp = S.meta.companies[r.company], t = RT(r.type), d = r.data;
  const st = r.status === 'pending' ? (r.fwd_user_name ? `↪ ${esc(r.fwd_user_name)}` : `Хүлээгдэж: ${r.flow[r.step_idx].mn}${Z('待' + r.flow[r.step_idx].zh)}`)
    : r.status === 'done' ? (r.type === 'OUT' ? `Архивласан${Z('已归档')}` : `Батлагдсан${Z('已批准')}`) : `${S.meta.status[r.status].mn}${Z(S.meta.status[r.status].zh)}`;
  const two = (s) => { const [a, b] = String(s || '').split(' / '); return b ? `${esc(a)}${Z(esc(b))}` : esc(a); };
  const purpose = S.meta.purposes.find((p) => p.code === d.purpose);
  const o = S.meta.origins.find((x) => x.code === d.origin);
  const stampFor = (s) => {
    const dn = s.done;
    if (!dn) return r.status === 'pending' && r.step_idx === s.idx && !r.fwd_user_id ? `Хүлээгдэж байна<br><span class="zh">待审批</span>` : '—';
    if (dn.action === 'rejected') return `<span class="stamp rej">REJECTED</span><br>Буцаасан<span class="zh">退回</span>`;
    return `<span class="stamp">${s.stamp}</span><br>${s.done_mn}<span class="zh">${s.done_zh}</span>`;
  };
  const items = d.items ? `<div class="sec">${r.type === 'OUT' ? 'Гаргах бараа<span class="zh">出库物品</span>' : 'Худалдан авах бараа<span class="zh">采购物品</span>'}</div>
    <table><tr><th style="width:5%">№</th><th>Бараа<span class="zh">物品</span></th><th style="width:20%">Үзүүлэлт<span class="zh">规格</span></th><th style="width:14%">Тоо<span class="zh">数量</span></th><th style="width:13%">Үнэ<span class="zh">单价</span></th><th style="width:15%">Дүн<span class="zh">金额</span> (${curSym(d.currency)})</th></tr>
    ${d.items.map((it, i) => `<tr><td class="c">${i + 1}</td><td>${two(it.name)}</td><td>${esc(it.spec || '')}</td><td class="r">${Number(it.qty).toLocaleString('en-US')} ${two(it.unit)}</td><td class="r">${it.price != null ? Number(it.price).toLocaleString('en-US') : ''}</td><td class="r">${it.amount != null ? Number(it.amount).toLocaleString('en-US') : ''}</td></tr>`).join('')}
    ${Number(r.total) ? `<tr class="tot"><td colspan="5" class="r">Нийт дүн<span class="zh">合计</span></td><td class="r">${money(r.total, d.currency)}</td></tr>` : ''}</table>` : '';
  $app.innerHTML = `<div class="print-bar"><button class="btn ghost" data-go="#/c/${r.company}/req/${r.id}">‹ ${T('Буцах', '返回')}</button><button class="btn" id="pr">🖨 ${T('Хэвлэх / PDF хадгалах', '打印 / 存为 PDF')}</button></div>
  <div class="sheet">
    <div class="co-name">${esc(comp.mn)}</div>
    <h1>${t.title_mn}<span class="zh">${t.title_zh}</span></h1>
    <div class="hdr"><span>Дугаар<span class="zh">单号</span>: <b>${esc(r.req_no)}</b></span><span>Огноо<span class="zh">申请日期</span>: <b>${fmtD(r.created_at)}</b></span><span>Төлөв<span class="zh">状态</span>: <b>${st}</b></span></div>
    <table>
      <tr><td class="lbl">Хүсэлт гаргагч<span class="zh">申请人</span></td><td><b>${esc(r.applicant_name)}</b></td>
      ${r.type === 'OUT' ? `<td class="lbl">Харилцагч<span class="zh">客户</span></td><td><b>${esc(d.receiver)}</b></td></tr>
        <tr><td class="lbl">Зориулалт<span class="zh">用途</span></td><td colspan="3">${purpose ? purpose.mn + Z(purpose.zh) : ''}${d.note ? ' — ' + esc(d.note) : ''}</td></tr>` : ''}
      ${r.type === 'PUR' ? `<td class="lbl">Хаанаас<span class="zh">采购来源</span></td><td><b>${o ? o.mn + Z(o.zh) : ''}${d.origin === 'OTHER' ? ' — ' + esc(d.country) : ''}</b></td></tr>
        ${d.supplier ? `<tr><td class="lbl">Нийлүүлэгч<span class="zh">供应商</span></td><td colspan="3">${esc(d.supplier)}</td></tr>` : ''}
        <tr><td class="lbl">Шалтгаан<span class="zh">采购原因</span></td><td colspan="3" style="white-space:pre-wrap">${esc(d.reason)}${d.need_date ? `<br>Хэрэгтэй огноо<span class="zh">需要日期</span>: ${esc(d.need_date)}` : ''}${d.note ? `<br>${esc(d.note)}` : ''}</td></tr>` : ''}
      ${r.type === 'OTH' ? `<td class="lbl">Гарчиг<span class="zh">标题</span></td><td><b>${esc(d.title)}</b></td></tr>
        <tr><td class="lbl">Агуулга<span class="zh">内容</span></td><td colspan="3" style="white-space:pre-wrap">${esc(d.content)}</td></tr>
        ${d.amount != null ? `<tr><td class="lbl">Дүн<span class="zh">金额</span></td><td colspan="3">${money(d.amount, d.currency)}</td></tr>` : ''}` : ''}
    </table>
    ${items}
    <div class="sec">Батлалт<span class="zh">审批</span></div>
    <table>
      <tr><th style="width:24%">Албан тушаал<span class="zh">岗位</span></th><th style="width:17%">Нэр<span class="zh">姓名</span></th><th style="width:19%">Төлөв<span class="zh">状态</span></th><th style="width:16%">Огноо<span class="zh">时间</span></th><th>Гарын үсэг<span class="zh">签字</span></th></tr>
      <tr><td>Хүсэлт гаргагч<span class="zh">申请人</span></td><td>${esc(r.applicant_name)}</td><td class="c">Илгээсэн<span class="zh">已提交</span></td><td class="c">${fmtDT(r.created_at)}</td><td class="sig"></td></tr>
      ${r.chain.map((s) => (r.type === 'OTH' ? printFwd(r, s.idx, true) : '') + `<tr><td>${s.mn}${Z(s.zh)}</td><td>${s.done ? esc(s.done.user_name) : (s.role === 'applicant' ? esc(r.applicant_name) : '')}</td><td class="c">${stampFor(s)}</td><td class="c">${s.done ? fmtDT(s.done.created_at) : ''}</td><td class="sig">${s.done && s.done.comment ? `<small>${esc(s.done.comment)}</small>` : ''}</td></tr>` + (r.type === 'OTH' ? '' : printFwd(r, s.idx))).join('')}
    </table>
    <div class="foot"><span>Хэвлэсэн<span class="zh">打印时间</span>: ${fmtDT(new Date())}</span><span>${esc(r.req_no)}</span></div>
  </div>
  ${r.photos.length ? `<div class="sheet photos-sheet"><div class="sec" style="margin-top:0">Хавсралт зураг<span class="zh">附件照片</span> — ${esc(r.req_no)}</div><div class="pgrid">${r.photos.map((pid) => `<figure><img src="/api/photos/${pid}" alt=""></figure>`).join('')}</div></div>` : ''}`;
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  document.getElementById('pr').onclick = async () => {
    await Promise.all([...document.querySelectorAll('.pgrid img')].map((im) => im.complete ? 0 : new Promise((ok) => { im.onload = im.onerror = ok; })));
    window.print();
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
    const rm = h.match(/^#\/c\/(AJ|BE|GW)\/(?:r\/(OUT|PUR|OTH)(?:\/(new|edit)(?:\/(\d+))?)?|(req|rprint)\/(\d+))$/);
    if (rm) {
      if (!myCompanies().includes(rm[1])) return go('#/company');
      if (S.company !== rm[1]) { S.company = rm[1]; S.tab = null; S.filters = {}; ls.set('lastCompany', rm[1]); }
      if (rm[5] === 'req') return viewReq(rm[6]);
      if (rm[5] === 'rprint') return viewReqPrint(rm[6]);
      if (rm[3] === 'new') return reqCanCreate(rm[2]) ? viewReqForm(rm[2], null) : go(`#/c/${rm[1]}/r/${rm[2]}`);
      if (rm[3] === 'edit') return viewReqForm(rm[2], rm[4]);
      return viewReqList(rm[2]);
    }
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
