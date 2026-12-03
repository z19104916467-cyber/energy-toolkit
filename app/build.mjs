// 构建：把 core.mjs 内联进模板，产出单文件 index.html；随后自检注入结果
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const core = fs.readFileSync(path.join(here, 'core.mjs'), 'utf8').replace(/^export /gm, '');
const tpl = fs.readFileSync(path.join(here, 'index.tpl.html'), 'utf8');

if (!tpl.includes('/*__CORE__*/')) throw new Error('模板缺少 /*__CORE__*/ 占位');
const html = tpl.replace('/*__CORE__*/', core);

const outDir = path.join(here, '..', 'dist');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'index.html');
fs.writeFileSync(out, html);
console.log(`built ${out}  (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);

// --- 自检：把页面里那段 core 脚本真的执行一遍 ---
const script = html.split('<script>')[1].split('</script>')[0];
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(script + '\n;this.__api={compute,sensitivity,DEFAULTS,irr};', ctx);
const api = ctx.__api;
if (typeof api.compute !== 'function') throw new Error('注入后找不到 compute()');

const r = api.compute({});
const checks = [
  ['首年发电量', r.e1, 4200],
  ['初始投资', r.invest, 15000],
  ['回收期(年)', Number(r.payback.toFixed(4)), 7.2844],
  ['IRR', Number((r.irr * 100).toFixed(2)), 12.80],
  ['LCOE', Number(r.lcoe.toFixed(3)), 0.309],
];
let bad = 0;
for (const [n, got, want] of checks) {
  const ok = Math.abs(got - want) < 0.01;
  if (!ok) bad++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}: ${got} (期望 ${want})`);
}
const sens = api.sensitivity(api.DEFAULTS);
console.log(`  敏感性 ${sens.length} 行，首行 ${sens[0].label} → ${sens[0].payback.toFixed(2)} 年`);

// 结构自检
const struct = [
  ['html 闭合', /<\/html>\s*$/.test(html.trim())],
  ['script 段数', (html.match(/<script>/g) || []).length],
  ['含 CSS 变量', html.includes('--accent:#0F766E')],
  ['无外部依赖', !/src="http|href="http/.test(html)],
];
for (const [n, v] of struct) console.log(`  ${n}: ${v}`);

// 图表几何自检：柱子的 top/height 必须都落在 0–100% 内，零线位置自洽
const pts = [{ v: -r.invest }, ...r.rows.map(x => ({ v: x.cum }))];
const maxV = Math.max(0, ...pts.map(p => p.v));
const minV = Math.min(0, ...pts.map(p => p.v));
const span = maxV - minV;
const zeroPct = (maxV / span) * 100;
let geoBad = 0;
for (const p of pts) {
  const h = Math.abs(p.v) / span * 100;
  const top = p.v >= 0 ? zeroPct - h : zeroPct;
  if (h < -1e-9 || h > 100 + 1e-9 || top < -1e-9 || top + h > 100 + 1e-9) geoBad++;
}
console.log(`  柱子 ${pts.length} 根，零线 ${zeroPct.toFixed(1)}% ，越界 ${geoBad} 根`);
if (geoBad) bad++;
if (pts.length !== 26) { bad++; console.log('  FAIL 柱子数量应为 26（第 0 年 + 25 年）'); }

console.log(bad ? `\n自检失败 ${bad} 项` : '\n自检全部通过');
process.exit(bad ? 1 : 0);
