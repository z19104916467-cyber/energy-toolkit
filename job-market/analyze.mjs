import fs from 'node:fs';

const raw = fs.readFileSync('./data/jobs.jsonl', 'utf8').split('\n').filter(Boolean).map(JSON.parse);

const NOISE = /网络|软件|通信|算法|Java|前端|后端|销售|市场|客服|行政|人事|财务|采购|直播|电商|游戏|测试开发/;
const KEEP = /光伏|储能|新能源|电池|逆变器|电站|BMS|光储|热管理|电气|运维|充电|换电/;

function normTitle(t) {
  const s = t.replace(/[（(].*?[)）]/g, '').replace(/\s/g, '');
  if (/储能系统/.test(s)) return '储能系统工程师';
  if (/光伏系统/.test(s)) return '光伏系统工程师';
  if (/储能.*结构|储能.*热管理|储能.*电气|储能工程师/.test(s)) return '储能工程（细分）';
  if (/光伏.*结构|光伏.*电气|光伏.*设计|光伏.*组件|分布式光伏|光伏工程师/.test(s)) return '光伏工程（细分）';
  if (/运维|值班|检修/.test(s)) return '电站运维';
  if (/项目经理|项目开发|项目工程师/.test(s)) return '项目管理';
  if (/电池|BMS|逆变器|热管理/.test(s)) return '核心部件（电池/BMS/逆变器）';
  if (/电气/.test(s)) return '电气工程师（通用）';
  return '其他相关';
}

function parsePay(p) {
  if (!p) return null;
  const m = p.replace(/[·・].*$/, '').match(/(\d+(?:\.\d+)?)\s*[-~—]\s*(\d+(?:\.\d+)?)\s*(千|万|k|K|元)?/);
  if (!m) return null;
  let [, a, b, u] = m;
  a = parseFloat(a); b = parseFloat(b);
  const mul = (u === '千' || u === 'k' || u === 'K') ? 1000 : (u === '万') ? 10000 : 1;
  // 单值猜测：如 5-8k 已带单位；若 a<100 且无单位，按 k 处理
  if (!u && a < 100) return [a * 1000, b * 1000];
  return [a * mul, b * mul];
}

const recs = raw.map(r => ({
  ...r,
  group: normTitle(r.title),
  payRange: parsePay(r.pay),
  monthly: parsePay(r.pay) ? Math.round((parsePay(r.pay)[0] + parsePay(r.pay)[1]) / 2) : null,
  noise: NOISE.test(r.title) || !KEEP.test(r.title),
}));

const clean = recs.filter(r => !r.noise);
const stat = (arr, k) => {
  const m = {};
  arr.forEach(r => { const v = (r[k] || '未标注').trim() || '未标注'; m[v] = (m[v] || 0) + 1; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};
const pct = (n, d) => (n / d * 100).toFixed(1) + '%';

const N = clean.length;
console.log('原始', raw.length, '| 剔除噪声', raw.length - N, '| 有效样本', N);
console.log('\n=== 岗位类型分布 ===');
stat(clean, 'group').forEach(([k, v]) => console.log(`${k}\t${v}\t${pct(v, N)}`));

console.log('\n=== 学历门槛 ===');
stat(clean, 'edu').forEach(([k, v]) => console.log(`${k}\t${v}\t${pct(v, N)}`));

console.log('\n=== 经验门槛 ===');
stat(clean, 'exp').forEach(([k, v]) => console.log(`${k}\t${v}\t${pct(v, N)}`));

console.log('\n=== 行业 ===');
stat(clean, 'industry').slice(0, 8).forEach(([k, v]) => console.log(`${k}\t${v}\t${pct(v, N)}`));

console.log('\n=== 公司规模 ===');
stat(clean, 'scale').slice(0, 8).forEach(([k, v]) => console.log(`${k}\t${v}\t${pct(v, N)}`));

// 入门窗口：不限经验 / 应届
const entry = clean.filter(r => /不限经验|应届/.test(r.exp));
console.log('\n=== 入门窗口（不限经验/应届）===');
console.log('计数', entry.length, pct(entry.length, N));
console.log('其中本科及以上', entry.filter(r => /本科|硕士/.test(r.edu)).length);
console.log('其中要求3年以上', clean.filter(r => /3-5年|5-10年/.test(r.exp)).length, pct(clean.filter(r => /3-5年|5-10年/.test(r.exp)).length, N));

// 薪资
const withPay = clean.filter(r => r.monthly);
console.log('\n=== 薪资（月薪中位）===');
console.log('可解析', withPay.length, pct(withPay.length, N));
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (const g of ['不限经验', '1-3年', '3-5年', '5-10年']) {
  const a = withPay.filter(r => r.exp === g).map(r => r.monthly);
  if (a.length) console.log(`${g}\tn=${a.length}\t中位 ${med(a)}\tP25 ${[...a].sort((x,y)=>x-y)[Math.floor(a.length*0.25)]}\tP75 ${[...a].sort((x,y)=>x-y)[Math.floor(a.length*0.75)]}`);
}
const byEdu = ['本科以上', '硕士以上', '大专以上'];
byEdu.forEach(e => {
  const a = withPay.filter(r => r.edu === e).map(r => r.monthly);
  if (a.length) console.log(`学历=${e}\tn=${a.length}\t中位 ${med(a)}`);
});
const allPay = withPay.map(r => r.monthly).sort((x, y) => x - y);
console.log(`全部\tn=${allPay.length}\t中位 ${med(allPay)}\tP25 ${allPay[Math.floor(allPay.length*0.25)]}\tP75 ${allPay[Math.floor(allPay.length*0.75)]}\tmin ${allPay[0]}\tmax ${allPay[allPay.length-1]}`);

fs.writeFileSync('./data/jobs_clean.json', JSON.stringify(clean, null, 1));
console.log('\n已写出 data/jobs_clean.json');
