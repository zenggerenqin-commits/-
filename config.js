// 公司、费用归属、银行、审批流程等基础配置
// Компани, зардлын ангилал, банк, батлах дарааллын тохиргоо

const COMPANIES = {
  AJ: {
    code: 'AJ',
    mn: 'Алтан Жирэм ХХК',
    zh: 'Алтан Жирэм 公司',
    color: '#1f5fa8',
    categories: [
      { code: 'CARTON', mn: 'Хайрцагны үйлдвэр', zh: '纸箱厂' },
      { code: 'EGGTRAY', mn: 'Өндөгөний сеткийн үйлдвэр', zh: '蛋托厂' },
      { code: 'MAGNETITE', mn: 'Чойр магнетитийн үйлдвэр', zh: '乔伊尔重介质粉厂' },
    ],
  },
  BE: {
    code: 'BE',
    mn: 'Баялаг Эмээлт ХХК',
    zh: 'Баялаг Эмээлт 公司',
    color: '#2e7d4f',
    categories: [
      { code: 'FEED', mn: 'Тэжээлийн үйлдвэр', zh: '饲料厂' },
      { code: 'OIL', mn: 'Тосны үйлдвэр', zh: '榨油厂' },
      { code: 'BUILD', mn: 'Үйлдвэрийн бүтээн байгуулалт', zh: '工厂建设' },
      { code: 'FARM', mn: 'Газар тариалан', zh: '种地项目' },
    ],
  },
  GW: {
    code: 'GW',
    mn: 'Гэр Варм ХХК',
    zh: 'Гэр Варм 公司',
    color: '#b5541c',
    categories: [], // 不分费用归属
  },
};

const BANKS = [
  'Хаан Банк',
  'ХХБ (Худалдаа Хөгжлийн Банк)',
  'Голомт Банк',
  'Төрийн Банк',
  'Хас Банк',
  'Капитрон Банк',
  'Богд Банк',
  'Ариг Банк',
  'М Банк',
  'Тээвэр Хөгжлийн Банк',
  'Чингис Хаан Банк',
  'ҮХОБ (Үндэсний Хөрөнгө Оруулалтын Банк)',
];

// 审批顺序（三家公司相同；执行经理、出纳按公司分配不同的人）
// 财务经理 → 执行经理 → 出纳付款 → 会计入账 → 归档
const STEPS = [
  { step: 1, role: 'finance', mn: 'Санхүүгийн захирал', zh: '财务经理', status: 'pending_finance', action: 'approved', stamp: 'APPROVED', done_mn: 'Баталсан', done_zh: '已批准', btn_mn: 'Батлах', btn_zh: '同意', can_reject: true },
  { step: 2, role: 'exec', mn: 'Гүйцэтгэх захирал', zh: '执行经理', status: 'pending_exec', action: 'approved', stamp: 'APPROVED', done_mn: 'Баталсан', done_zh: '已批准', btn_mn: 'Батлах', btn_zh: '同意', can_reject: true },
  { step: 3, role: 'cashier', mn: 'Кассир', zh: '出纳', status: 'pending_cashier', action: 'paid', stamp: 'PAID', done_mn: 'Төлсөн', done_zh: '已付款', btn_mn: 'Төлбөр хийсэн', btn_zh: '确认已付款', can_reject: true },
  { step: 4, role: 'accountant', mn: 'Нягтлан бодогч', zh: '会计', status: 'pending_accountant', action: 'booked', stamp: 'BOOKED', done_mn: 'Бүртгэлд авсан', done_zh: '已入账', btn_mn: 'Бүртгэлд авах', btn_zh: '审核入账', can_reject: false },
  { step: 5, role: 'accountant', mn: 'Архив', zh: '归档', status: 'pending_archive', action: 'archived', stamp: 'ARCHIVED', done_mn: 'Архивласан', done_zh: '已归档', btn_mn: 'Архивласан', btn_zh: '确认已归档', can_reject: false },
];
const FINAL_STATUS = 'archived';
const PAID_STATUSES = ['pending_accountant', 'pending_archive', 'archived', 'paid'];

const ROLES = {
  member: { mn: 'Ажилтан', zh: '员工' },
  finance: { mn: 'Санхүүгийн захирал', zh: '财务经理' },
  exec: { mn: 'Гүйцэтгэх захирал', zh: '执行经理' },
  cashier: { mn: 'Кассир', zh: '出纳' },
  accountant: { mn: 'Нягтлан бодогч', zh: '会计' },
  viewer: { mn: 'Захирал (зөвхөн харах)', zh: '老板（只查看）' },
  storekeeper: { mn: 'Нярав', zh: '库管' },
  parent: { mn: 'Эх компани (гадаад худалдан авалт)', zh: '母公司审批（国外采购）' },
};

const STATUS = {
  pending_finance: { mn: 'Санхүүгийн захирал хянаж байна', zh: '待财务经理审核' },
  pending_exec: { mn: 'Гүйцэтгэх захирал хянаж байна', zh: '待执行经理审核' },
  pending_cashier: { mn: 'Төлбөр хүлээгдэж байна', zh: '待出纳付款' },
  pending_accountant: { mn: 'Төлсөн, нягтлан бүртгэх', zh: '已付款，待会计入账' },
  pending_archive: { mn: 'Архивлах хүлээгдэж байна', zh: '已入账，待归档' },
  archived: { mn: 'Архивласан (дууссан)', zh: '已归档（完成）' },
  paid: { mn: 'Төлөгдсөн', zh: '已付款' },
  rejected: { mn: 'Буцаагдсан', zh: '已退回' },
  withdrawn: { mn: 'Буцаан татсан', zh: '已撤回' },
  cancelled: { mn: 'Цуцалсан', zh: '已作废' },
};

// 首次启动时自动创建的账号（初始密码见部署说明，首次登录必须改密码）
const SEED_USERS = [
  { name: 'Admin', admin: true, roles: { AJ: ['member'], BE: ['member'], GW: ['member'] } },
  { name: 'Ренчин', roles: { AJ: ['finance'], BE: ['finance'], GW: ['finance'] } },
  { name: 'Сайжрах', roles: { AJ: ['exec'] } },
  { name: 'Хас', roles: { BE: ['exec'] } },
  { name: 'Bao Shan', ensure: true, roles: { GW: ['exec'] } },
  { name: 'Батдэлгэр', roles: { AJ: ['accountant'], BE: ['accountant'], GW: ['accountant'] } },
  { name: 'Кассир', roles: { AJ: ['cashier'], BE: ['cashier'] } },
  { name: 'Mei Hua', ensure: true, roles: { GW: ['cashier'] } },
  { name: 'Boss', ensure: true, roles: { AJ: ['viewer'], BE: ['viewer'], GW: ['viewer'] } },
  { name: 'Bagana', ensure: true, roles: { AJ: ['parent'], BE: ['parent'], GW: ['parent'] } },
];

// 已部署的系统升级时，给已有账号补加 Гэр Варм 的角色（只加一次，账号不存在就跳过）
const GW_ROLE_GRANTS = [
  ['Admin', 'member'], ['Ренчин', 'finance'], ['Ринчен', 'finance'], ['Батдэлгэр', 'accountant'], ['Boss', 'viewer'],
];

// ================== 出库 / 采购 / 其他 审批 ==================
const U = (mn, zh) => ({ mn, zh });
const KG = U('кг', 'kg'), PCS = U('ширхэг', '个'), SET = U('ширхэг', '台'), BAG = U('шуудай', '袋');
// 出库产品清单（OTHER = 其他，手填名称）
const PRODUCTS = {
  AJ: [
    { code: 'TRAY31', mn: 'Өндөгөний сетке 31×31', zh: '蛋托大 31×31', unit: PCS },
    { code: 'TRAY29', mn: 'Өндөгөний сетке 29×29', zh: '蛋托小 29×29', unit: PCS },
    { code: 'CARTON', mn: 'Цаасан хайрцаг', zh: '纸箱', unit: PCS, spec: true },
  ],
  BE: [
    { code: 'WHEAT', mn: 'Улаан буудай', zh: '小麦', unit: BAG },
    { code: 'RAPESEED', mn: 'Рапсын үр', zh: '菜籽', unit: KG },
    { code: 'SUNSEED', mn: 'Тосны наранцэцгийн үр', zh: '油葵', unit: KG },
    { code: 'RAPEOIL', mn: 'Рапсын тос', zh: '菜籽油', unit: KG },
    { code: 'SUNOIL', mn: 'Наранцэцгийн тос', zh: '葵花油', unit: KG },
    { code: 'RAPECAKE', mn: 'Рапсын шахдас', zh: '菜籽饼', unit: KG },
    { code: 'SUNCAKE', mn: 'Наранцэцгийн шахдас', zh: '葵花饼', unit: KG },
    { code: 'PREMIX', mn: 'Премикс', zh: '预混料', unit: KG },
    { code: 'SOYMEAL', mn: 'Шар буурцгийн шахдас', zh: '豆粕', unit: KG },
    { code: 'DAIRY_BASIC', mn: 'Саалийн үхрийн энгийн тэжээл', zh: '奶牛低端料', unit: KG },
    { code: 'DAIRY_FERM', mn: 'Саалийн үхрийн исгэсэн тэжээл', zh: '奶牛发酵料', unit: KG },
    { code: 'DAIRY_CORN', mn: 'Саалийн үхрийн эрдэнэ шишийн бүрэн тэжээл', zh: '奶牛玉米全价料', unit: KG },
    { code: 'DAIRY_CONC', mn: 'Саалийн үхрийн өтгөрүүлсэн тэжээл', zh: '奶牛浓缩料', unit: KG },
    { code: 'BEEF_FULL', mn: 'Махны үхрийн бүрэн тэжээл', zh: '肉牛全价料', unit: KG },
    { code: 'BEEF_CONC', mn: 'Махны үхрийн өтгөрүүлсэн тэжээл', zh: '肉牛浓缩料', unit: KG },
  ],
  GW: [
    { code: 'H16', mn: 'Байшингийн халаагуур 1.6KW', zh: '电暖器 1.6KW', unit: SET },
    { code: 'H24', mn: 'Байшингийн халаагуур 2.4KW', zh: '电暖器 2.4KW', unit: SET },
    { code: 'H32', mn: 'Байшингийн халаагуур 3.2KW', zh: '电暖器 3.2KW', unit: SET },
    { code: 'HGER', mn: 'Гэрийн халаагуур', zh: '蒙古包电暖器', unit: SET },
  ],
};
const OTHER_PRODUCT = { code: 'OTHER', mn: 'Бусад (нэрийг бичих)', zh: '其他（手填名称）', unit: null, spec: true, free: true };

const OUT_PURPOSES = [
  { code: 'SALE', mn: 'Борлуулалт', zh: '销售' },
  { code: 'USE', mn: 'Дотоод хэрэглээ', zh: '内部使用' },
  { code: 'SAMPLE', mn: 'Дээж', zh: '样品' },
  { code: 'OTHER', mn: 'Бусад', zh: '其他' },
];
const ORIGINS = [
  { code: 'MN', mn: 'Монгол улсын дотоод', zh: '蒙古国境内', foreign: false },
  { code: 'CN', mn: 'Хятад', zh: '中国', foreign: true },
  { code: 'RU', mn: 'Орос', zh: '俄罗斯', foreign: true },
  { code: 'OTHER', mn: 'Бусад улс', zh: '其他国家', foreign: true },
];

const S = (o) => ({ action: 'approved', stamp: 'APPROVED', done_mn: 'Баталсан', done_zh: '已批准', btn_mn: 'Батлах', btn_zh: '同意', ...o });
const STEP_FIN = S({ role: 'finance', mn: 'Санхүүгийн захирал', zh: '财务经理' });
const STEP_EXEC = S({ role: 'exec', mn: 'Гүйцэтгэх захирал', zh: '执行经理' });
const STEP_PARENT = S({ role: 'parent', mn: 'Эх компани', zh: '母公司审批' });
const STEP_ISSUE = S({ role: 'storekeeper', mn: 'Нярав — бараа гаргах', zh: '库管出库', action: 'issued', stamp: 'ISSUED', done_mn: 'Гаргасан', done_zh: '已出库', btn_mn: 'Бараа гаргасан', btn_zh: '确认已出库', post: true });
const STEP_ARCHIVE = S({ role: 'accountant', mn: 'Нягтлан — архив', zh: '会计归档', action: 'archived', stamp: 'ARCHIVED', done_mn: 'Архивласан', done_zh: '已归档', btn_mn: 'Архивласан', btn_zh: '确认已归档', post: true });

const REQ_TYPES = {
  OUT: { code: 'OUT', mn: 'Бараа материалын борлуулалтын даалгавар', zh: '出库审批', title_mn: 'БАРАА МАТЕРИАЛЫН БОРЛУУЛАЛТЫН ДААЛГАВАР', title_zh: '出 库 单', creator: null, see: ['storekeeper'] }, // 谁都可以提出出库申请；批准后由库管确认出库
  PUR: { code: 'PUR', mn: 'Худалдан авалт', zh: '采购审批', title_mn: 'ХУДАЛДАН АВАЛТЫН ХҮСЭЛТ', title_zh: '采 购 申 请 单', creator: null, see: ['parent'] },
  OTH: { code: 'OTH', mn: 'Бусад даалгавар', zh: '其他审批', title_mn: 'БУСАД ДААЛГАВАР', title_zh: '审 批 单', creator: null, see: [] },
};
function buildFlow(type, data) {
  if (type === 'OUT') return [STEP_FIN, STEP_EXEC, STEP_ISSUE, STEP_ARCHIVE];
  if (type === 'PUR') {
    const o = ORIGINS.find((x) => x.code === data.origin);
    return o && o.foreign ? [STEP_FIN, STEP_EXEC, STEP_PARENT] : [STEP_FIN, STEP_EXEC];
  }
  return [STEP_EXEC];
}

// 费用凭证（Баримт）：可多选，至少选一个；选「Бусад」要写说明；
// 「Үгүй（没有）」不能和其他一起选，选了要写原因
const DOC_TYPES = [
  { code: 'VAT', mn: 'НӨАТ-ийн падан', zh: '增值税发票' },
  { code: 'EBARIMT', mn: 'Хувь хүний и-баримт', zh: '个人电子发票' },
  { code: 'EXPENSE_SLIP', mn: 'Зарлагын падан', zh: '支出单' },
  { code: 'INVOICE', mn: 'Нэхэмжлэхийн хуудас', zh: '催款单' },
  { code: 'OTHER', mn: 'Бусад', zh: '其他' },
  { code: 'NONE', mn: 'Үгүй', zh: '没有凭证' },
];

const CURRENCIES = [
  { code: 'MNT', sym: '₮', mn: 'Төгрөг', zh: '蒙图' },
  { code: 'CNY', sym: '¥', mn: 'Юань', zh: '人民币' },
  { code: 'USD', sym: '$', mn: 'Ам.доллар', zh: '美元' },
];

module.exports = { DOC_TYPES, CURRENCIES, PRODUCTS, OTHER_PRODUCT, OUT_PURPOSES, ORIGINS, REQ_TYPES, buildFlow, COMPANIES, BANKS, STEPS, ROLES, STATUS, SEED_USERS, FINAL_STATUS, PAID_STATUSES, GW_ROLE_GRANTS };
