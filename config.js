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
      { code: 'EGGTRAY', mn: 'Өндөгний сеткийн үйлдвэр', zh: '蛋托厂' },
      { code: 'MAGNETITE', mn: 'Чойр магнетитийн үйлдвэр', zh: '乔伊尔磁铁矿厂' },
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
    categories: [
      { code: 'GW_SALES', mn: 'Цахилгаан халаагуурын борлуулалт', zh: '电暖器销售' },
      { code: 'GW_STORE', mn: 'Агуулах, тээвэр', zh: '仓储运输' },
      { code: 'GW_ADMIN', mn: 'Захиргааны зардал', zh: '行政管理' },
    ],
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
];

// 已部署的系统升级时，给已有账号补加 Гэр Варм 的角色（只加一次，账号不存在就跳过）
const GW_ROLE_GRANTS = [
  ['Admin', 'member'], ['Ренчин', 'finance'], ['Ринчен', 'finance'], ['Батдэлгэр', 'accountant'], ['Boss', 'viewer'],
];

module.exports = { COMPANIES, BANKS, STEPS, ROLES, STATUS, SEED_USERS, FINAL_STATUS, PAID_STATUSES, GW_ROLE_GRANTS };
