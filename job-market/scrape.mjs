// 岗位画像数据采集：职友集(jobui) 全国站列表页 + 抽样详情页
// 仅用于个人生涯发展报告的公开数据调研；低频、限量、带间隔。
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('./data');
fs.mkdirSync(OUT, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HEADERS = { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9', accept: 'text/html,application/xhtml+xml' };

const KEYWORDS = [
  '光伏系统工程师', '储能系统工程师', '光伏工程师', '储能工程师',
  '光伏设计工程师', '光伏电站运维', '储能运维工程师', '新能源电气工程师',
  '电池系统工程师', '光伏电气工程师', '储能电气工程师', '光伏项目经理',
  '储能项目经理', '新能源项目开发', '电站运维工程师', '储能结构工程师',
  '光伏支架工程师', '光储充工程师', '逆变器工程师', 'BMS工程师',
  '新能源运维工程师', '光伏组件工程师', '储能热管理工程师', '分布式光伏工程师',
  '新能源系统工程师',
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.floor(Math.random() * (b - a));

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: HEADERS });
      const t = await r.text();
      if (t.includes('验证码验证') || t.length < 3000) {
        console.log(`[captcha/short] ${url} len=${t.length} try=${i + 1}`);
        await sleep(rand(20000, 45000));
        continue;
      }
      return t;
    } catch (e) {
      console.log(`[err] ${e.message.slice(0, 60)} try=${i + 1}`);
      await sleep(rand(8000, 15000));
    }
  }
  return null;
}

function strip(s) {
  return (s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function parseList(html, kw) {
  const parts = html.split('class="c-job-list"').slice(1);
  const rows = [];
  for (const p of parts) {
    const idm = p.match(/\/job\/(\d+)\//);
    const title = (p.match(/<h3>([\s\S]*?)<\/h3>/) || [])[1];
    if (!idm || !title) continue;
    const exp = (p.match(/title="工作经验要求：([^"]*)"/) || [])[1] || '';
    const edu = (p.match(/title="学历要求：([^"]*)"/) || [])[1] || '';
    const pay = strip((p.match(/class="job-pay-text">([\s\S]*?)<\/span>/) || [])[1] || '');
    const company = strip((p.match(/class="job-company-name"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
    const metaRaw = (p.match(/<span class="job-desc">([\s\S]*?)<\/span>/) || [])[1] || '';
    const meta = strip(metaRaw);
    // 形如: 964人次浏览 / 机械/设备/重工 / 100-499人
    const seg = meta.split('/').map(s => s.trim()).filter(Boolean);
    const views = (seg.find(s => s.includes('人次浏览')) || '').replace('人次浏览', '');
    const scale = (seg.find(s => /人$|人以上/.test(s) && /^\d/.test(s)) || '');
    const industry = (seg.find(s => s !== scale && !s.includes('人次浏览') && s.length > 1) || '');
    const intro = strip((p.match(/job-desc fwb">([\s\S]*?)<\/span>/) || [])[1] || '');
    const date = strip((p.match(/class="job-add-date">([\s\S]*?)<\/div>/) || [])[1] || '');
    rows.push({ jobId: idm[1], kw, title: strip(title), exp, edu, pay, company, industry, scale, intro, date, views });
  }
  return rows;
}

function parseDetail(html) {
  const txt = strip(html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' '));
  return txt.slice(0, 6000);
}

const main = async () => {
  const listPath = path.join(OUT, 'jobs.jsonl');
  const seen = new Set();
  if (fs.existsSync(listPath)) {
    for (const line of fs.readFileSync(listPath, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { seen.add(JSON.parse(line).jobId); } catch {}
    }
    console.log(`resume: ${seen.size} existing records`);
  }
  const out = fs.createWriteStream(listPath, { flags: 'a' });

  for (const kw of KEYWORDS) {
    const url = `https://www.jobui.com/jobs?jobKw=${encodeURIComponent(kw)}&cityKw=%E5%85%A8%E5%9B%BD`;
    const html = await get(url);
    if (!html) { console.log(`[skip] ${kw}`); continue; }
    const rows = parseList(html, kw);
    let added = 0;
    for (const r of rows) {
      if (seen.has(r.jobId)) continue;
      seen.add(r.jobId);
      out.write(JSON.stringify(r) + '\n');
      added++;
    }
    console.log(`${kw}: parsed=${rows.length} added=${added} total=${seen.size}`);
    await sleep(rand(4000, 9000));
  }
  out.end();
  console.log(`DONE list total=${seen.size}`);
};

main();
