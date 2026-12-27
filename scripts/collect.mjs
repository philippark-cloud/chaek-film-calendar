// 저자 강연 자동 수집 → data/collected.json. 실패한 출처는 지난 결과를 그대로 둔다.
import { readFile, writeFile } from 'node:fs/promises';
import { SOURCES, get } from '../lib/sources.mjs';
import { todayKST, validate, byDate } from '../lib/core.mjs';
const file = new URL('../data/collected.json', import.meta.url);
const prev = JSON.parse(await readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return '[]'; throw e; }));
const today = todayKST(); let failed = 0;
const parts = await Promise.all(Object.entries(SOURCES).map(async ([key, [name, run]]) => {
  try {
    const got = (await run(today, get)).filter(e => { const bad = validate(e); if (bad.length) console.warn(`  제외 ${e.id}: ${bad.join(', ')}`); return !bad.length; });
    console.log(`${name}: ${got.length}건`);
    return got;
  } catch (err) {
    failed++;
    // 오래된 '신청 가능'은 믿을 수 없으므로 상태만 지운다.
    const keep = prev.filter(e => e.via === key).map(e => (e.checked < today && e.booking?.state === 'open' ? { ...e, booking: { ...e.booking, state: undefined } } : e));
    console.error(`${name}: 수집 실패 (${err.message}). 지난 결과 ${keep.length}건을 유지해요.`);
    return keep;
  }
}));
await writeFile(file, JSON.stringify([...new Map(parts.flat().map(e => [e.id, e])).values()].sort(byDate), null, 1) + '\n');
if (failed) process.exitCode = 1;
