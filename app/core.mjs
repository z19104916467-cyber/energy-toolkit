// 光伏收益测算核心（纯函数，供页面与测试共用）
// 单位：容量 kWp、电量 kWh、金额 元

export const DEFAULTS = {
  capacity: 5,        // kWp
  hours: 1050,        // 年等效满发小时数 h
  pr: 0.80,           // 系统效率
  decayFirst: 0.02,   // 首年衰减
  decayAfter: 0.0055, // 第二年起年衰减
  selfRatio: 0.60,    // 自用比例
  priceSelf: 0.65,    // 自用电价 元/kWh
  priceGrid: 0.38,    // 上网电价 元/kWh
  costPerW: 3.0,      // 初始投资 元/W
  omRate: 0.01,       // 年运维费率（占初始投资）
  years: 25,
  discount: 0.05,     // 折现率
};

/** 第 k 年（k 从 1 开始）的发电量系数 */
export function decayFactor(k, d1, da) {
  if (k <= 1) return 1;
  return (1 - d1) * Math.pow(1 - da, k - 2);
}

export function compute(input) {
  const p = { ...DEFAULTS, ...input };
  const invest = p.capacity * 1000 * p.costPerW;
  const om = invest * p.omRate;
  const e1 = p.capacity * p.hours * p.pr;
  const mixPrice = p.selfRatio * p.priceSelf + (1 - p.selfRatio) * p.priceGrid;

  const rows = [];
  let cum = -invest;
  let payback = null;
  let npv = -invest;
  let genSum = 0, revSum = 0, costSum = 0;

  for (let k = 1; k <= p.years; k++) {
    const e = e1 * decayFactor(k, p.decayFirst, p.decayAfter);
    const rev = e * mixPrice;
    const net = rev - om;
    const prev = cum;
    cum += net;
    if (payback === null && cum >= 0 && prev < 0) {
      payback = k - 1 + (-prev) / net; // 线性插值，单位：年
    }
    npv += net / Math.pow(1 + p.discount, k);
    genSum += e; revSum += rev; costSum += om;
    rows.push({ year: k, gen: e, rev, om, net, cum });
  }

  // LCOE：全生命周期成本现值 / 发电量现值
  let costPv = invest, genPv = 0;
  for (let k = 1; k <= p.years; k++) {
    const e = e1 * decayFactor(k, p.decayFirst, p.decayAfter);
    costPv += om / Math.pow(1 + p.discount, k);
    genPv += e / Math.pow(1 + p.discount, k);
  }
  const lcoe = costPv / genPv;

  return {
    invest, om, e1, mixPrice, rows,
    totalGen: genSum, totalRev: revSum, totalOm: costSum,
    totalNet: revSum - costSum - invest,
    payback, npv, lcoe,
    irr: irr(rows.map(r => r.net), invest),
    yearlySaveCo2: e1 * 0.000581, // 吨 CO2/年，0.581 kg/kWh 电网因子
  };
}

/** 逐期净现金流 + 初始投资 的内部收益率（二分法） */
export function irr(nets, invest, lo = -0.9, hi = 1.5) {
  const npv = (r) => nets.reduce((s, v, i) => s + v / Math.pow(1 + r, i + 1), -invest);
  let a = lo, b = hi, fa = npv(a);
  if (fa * npv(b) > 0) return null; // 无解
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2, fm = npv(m);
    if (Math.abs(fm) < 1e-6) return m;
    if (fa * fm < 0) { b = m; } else { a = m; fa = fm; }
  }
  return (a + b) / 2;
}

/** 灵敏度：投资 / 小时数 / 自用比例 三档扰动后的回收期 */
export function sensitivity(base) {
  const cases = [];
  for (const [label, patch] of [
    ['投资 +20%', { costPerW: base.costPerW * 1.2 }],
    ['投资 −20%', { costPerW: base.costPerW * 0.8 }],
    ['小时数 −15%', { hours: base.hours * 0.85 }],
    ['小时数 +15%', { hours: base.hours * 1.15 }],
    ['自用比例 30%', { selfRatio: 0.3 }],
    ['自用比例 90%', { selfRatio: 0.9 }],
  ]) {
    const r = compute({ ...base, ...patch });
    cases.push({ label, payback: r.payback, lcoe: r.lcoe });
  }
  return cases;
}
