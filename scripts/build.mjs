// data/*.json + src → dist/ (정적 사이트). SITE_URL 을 주면 sitemap 과 canonical 도 만든다.
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { validate, byDate, esc, todayKST, toICS, fmtRange, placeOf, status } from '../lib/core.mjs';
import { detail } from '../lib/view.mjs';
const root = new URL('../', import.meta.url), dist = new URL('dist/', root);
const read = async (p, d) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch (e) { if (e.code === 'ENOENT' && d) return d; throw e; } };
const manual = await read('data/events.json'), auto = await read('data/collected.json', []);
// 직접 정리한 일정이 우선. 같은 날 같은 제목이면 자동 수집분은 뺀다.
const key = e => `${e.start}|${e.title.replace(/\s/g, '')}`, taken = new Set(manual.map(key));
const all = [...manual, ...auto.filter(e => !taken.has(key(e)))].sort(byDate);
const ids = new Set(), bad = [];
for (const e of all) { const v = validate(e); if (ids.has(e.id)) v.push('id 중복'); ids.add(e.id); if (v.length) bad.push(`${e.id}: ${v.join(', ')}`); }
if (bad.length) { console.error(`데이터 오류\n${bad.join('\n')}`); process.exit(1); }

const site = process.env.SITE_URL?.replace(/\/$/, ''), today = todayKST();
await rm(dist, { recursive: true, force: true }); await mkdir(dist);
await cp(new URL('src/', root), dist, { recursive: true });
// CONTACT_URL 을 주면 아래쪽에 제보·정정 링크를 넣는다.
const contact = /^(https?:|mailto:)/.test(process.env.CONTACT_URL || '') ? `<p><a href="${esc(process.env.CONTACT_URL)}">일정 제보·정정·삭제 요청</a></p>` : '';
const indexFile = new URL('index.html', dist);
await writeFile(indexFile, (await readFile(indexFile, 'utf8')).replace('<!--contact-->', contact).replace('</head>', site ? `<link rel="canonical" href="${esc(site)}/"></head>` : '</head>'));
await mkdir(new URL('lib/', dist));
for (const f of ['core.mjs', 'view.mjs']) await cp(new URL(`lib/${f}`, root), new URL(`lib/${f}`, dist));
await writeFile(new URL('data.js', dist), `export const BUILT=${JSON.stringify(today)};\nexport const EVENTS=${JSON.stringify(all)};\n`);
await writeFile(new URL('calendar.ics', dist), toICS(all.filter(e => status(e).key !== 'ended')));
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
await Promise.all(all.map(async e => {
  const dir = new URL(`e/${e.id}/`, dist), desc = `${fmtRange(e, true)} ${[placeOf(e), e.venue].filter(Boolean).join(' ')}`;
  await mkdir(dir, { recursive: true });
  const ld = e.start ? `<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@type': 'Event', name: e.title, startDate: e.start, endDate: e.end || e.start, url: e.url, location: { '@type': 'Place', name: e.venue || placeOf(e) || e.country, address: placeOf(e) || e.country } })}</script>` : '';
  await writeFile(new URL('index.html', dir), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(e.title)} 일정 — 책과영화</title><meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(e.title)}"><meta property="og:description" content="${esc(desc)}">${site ? `<link rel="canonical" href="${esc(site)}/e/${e.id}/">` : ''}<link rel="icon" href="../../icon.svg" type="image/svg+xml"><link rel="stylesheet" href="../../style.css">${ld}</head><body><header class="top"><a class="logo" href="../../"><i></i>책과영화</a><nav><a href="../../#all">일정</a><a href="../../#mine">내 일정</a></nav></header><main data-id="${e.id}">${detail(e, all)}</main><footer>${contact}<p>일정은 바뀔 수 있어요. 예매하거나 떠나기 전에 공식 안내를 확인하세요.</p></footer><script type="module" src="../../detail.js"></script></body></html>`);
}));
const home = site ? `${site}/` : '/';
await writeFile(new URL('404.html', dist), `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>페이지를 찾을 수 없어요 — 책과영화</title><body style="font:17px/1.6 system-ui;padding:15vh 24px;text-align:center"><h1>페이지를 찾을 수 없어요</h1><p>끝난 일정은 목록에서 내려가요.</p><p><a href="${esc(home)}">일정 보러 가기</a></p></body></html>`);
if (site) await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', ...all.map(e => `e/${e.id}/`)].map(p => `<url><loc>${esc(site)}/${p}</loc><lastmod>${today}</lastmod></url>`).join('')}</urlset>`);
console.log(`dist/ 완성: 일정 ${all.length}개 (직접 정리 ${manual.length}, 자동 수집 ${all.length - manual.length})`);
