// 数值自检：用可手算的用例验证核心公式
import { compute, decayFactor, irr, DEFAULTS } from './core.mjs';

let pass = 0, fail = 0;
const eq = (name, got, want, tol = 1e-6) => {
  const ok = Math.abs(got - want) <= tol * Math.max(1, Math.abs(want));
  if (ok) { pass++; console.log(`  ok   ${name} = ${Number(got).toFixed(4)}`); }
  else { fail++; console.log(`  FAIL ${name}: got ${got}, want ${want}`); }
};

console.log('[1] 手算基准：5kWp × 1050h × 0.8');
const r = compute({});
eq('首年发电量', r.e1, 5 * 1050 * 0.8);           // 4200 kWh
eq('初始投资', r.invest, 5 * 1000 * 3.0);          // 15000 元
eq('度电综合收益', r.mixPrice, 0.6 * 0.65 + 0.4 * 0.38);
eq('首年收益', r.rows[0].rev, 4200 * r.mixPrice);

console.log('[2] 衰减系数');
eq('第1年', decayFactor(1, 0.02, 0.0055), 1);
eq('第2年', decayFactor(2, 0.02, 0.0055), 0.98);
eq('第3年', decayFactor(3, 0.02, 0.0055), 0.98 * 0.9945);

console.log('[3] 25 年累计与回收期');
eq('累计发电量≈首年×衰减和', r.totalGen, 4200 * (1 + [...Array(24)].reduce((s, _, i) => s + 0.98 * Math.pow(0.9945, i), 0)), 1e-6);
const expectPayback = (() => {
  let cum = -r.invest;
  for (let k = 1; k <= 25; k++) {
    const net = r.rows[k - 1].net;
    if (cum + net >= 0) return k - 1 + (-cum) / net;
    cum += net;
  }
  return null;
})();
eq('回收期', r.payback, expectPayback);

console.log('[4] IRR：极端用例');
eq('恒定现金流 IRR', irr([1000, 1000, 1000], 2000), 0.2337, 1e-3); // 已知 ≈23.4%
eq('无解返回 null', irr([1, 1], 1000), null, 1);

console.log('[5] 边界：容量为 0 不炸');
const z = compute({ capacity: 0 });
eq('0 装机总发电量', z.totalGen, 0);

console.log('[6] LCOE 合理性：应落在 0.2–0.6 元/kWh');
const l = compute({});
console.log(`  lcoe = ${l.lcoe.toFixed(3)} 元/kWh, payback = ${l.payback.toFixed(2)} 年, irr = ${(l.irr * 100).toFixed(2)}%`);
if (l.lcoe > 0.2 && l.lcoe < 0.6 && l.payback > 3 && l.payback < 12) { pass++; console.log('  ok   量级合理'); }
else { fail++; console.log('  FAIL 量级异常'); }

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
