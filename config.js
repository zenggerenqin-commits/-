// 公司、费用归属、银行、审批流程等基础配置
// Компани, зардлын ангилал, банк, батлах дарааллын тохиргоо

const COMPANIES = {
  AJ: {
    code: 'AJ',
    mn: 'Алтан Жирэм ХХК',
    zh: 'Алтан Жирэм 公司',
    color: '#1f5fa8',
    categories: [
      { code: 'CARTON', mn: 'Цаасан хайрцагны үйлдвэр', zh: '纸箱厂' },
      { code: 'EGGTRAY', mn: 'Өндөгний тавиурын үйлдвэр', zh: '蛋托厂' },
    ],
  },
  BE: {
    code: 'BE',
    mn: 'Баялаг Эмээлт ХХК',
    zh: 'Баялаг Эмээлт 公司',
    color: '#2e7d4f',
    categories: [
      { code: 'FEED', mn: 'Тэжээл', zh: '饲料' },
      { code: 'OIL', mn: 'Тос шахалт', zh: '榨油' },
      { code: 'BUILD', mn: 'Үйлдвэрийн барилга', zh: '工厂建设' },
      { code: 'FARM', mn: 'Газар тариалан', zh: '种地项目' },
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

// 审批顺序（两家公司相同；执行经理按公司分配不同的人）
const STEPS = [
  { step: 1, role: 'finance', mn: 'Санхүүгийн менежер', zh: '财务经理', status: 'pending_finance' },
  { step: 2, role: 'exec', mn: 'Гүйцэтгэх менежер', zh: '执行经理', status: 'pending_exec' },
  { step: 3, role: 'accountant', mn: 'Нягтлан бодогч', zh: '会计', status: 'pending_accountant' },
  { step: 4, role: 'cashier', mn: 'Кассир', zh: '出纳', status: 'pending_cashier' },
];

const ROLES = {
  member: { mn: 'Ажилтан', zh: '员工' },
  finance: { mn: 'Санхүүгийн менежер', zh: '财务经理' },
  exec: { mn: 'Гүйцэтгэх менежер', zh: '执行经理' },
  accountant: { mn: 'Нягтлан бодогч', zh: '会计' },
  cashier: { mn: 'Кассир', zh: '出纳' },
  viewer: { mn: 'Захирал (зөвхөн харах)', zh: '老板（只查看）' },
};

const STATUS = {
  pending_finance: { mn: 'Санхүүгийн менежер хянаж байна', zh: '待财务经理审核' },
  pending_exec: { mn: 'Гүйцэтгэх менежер хянаж байна', zh: '待执行经理审核' },
  pending_accountant: { mn: 'Нягтлан хянаж байна', zh: '待会计审核' },
  pending_cashier: { mn: 'Төлбөр хүлээгдэж байна', zh: '待出纳付款' },
  paid: { mn: 'Төлөгдсөн', zh: '已付款' },
  rejected: { mn: 'Буцаагдсан', zh: '已退回' },
  withdrawn: { mn: 'Буцаан татсан', zh: '已撤回' },
  cancelled: { mn: 'Цуцалсан', zh: '已作废' },
};

// 首次启动时自动创建的账号（初始密码见部署说明，首次登录必须改密码）
const SEED_USERS = [
  { name: 'Admin', admin: true, roles: { AJ: ['member'], BE: ['member'] } },
  { name: 'Ренчин', roles: { AJ: ['finance'], BE: ['finance'] } },
  { name: 'Сайжрах', roles: { AJ: ['exec'] } },
  { name: 'Хас', roles: { BE: ['exec'] } },
  { name: 'Батдэлгэр', roles: { AJ: ['accountant'], BE: ['accountant'] } },
  { name: 'Кассир', roles: { AJ: ['cashier'], BE: ['cashier'] } },
  { name: 'Boss', ensure: true, roles: { AJ: ['viewer'], BE: ['viewer'] } },
];

module.exports = { COMPANIES, BANKS, STEPS, ROLES, STATUS, SEED_USERS };
