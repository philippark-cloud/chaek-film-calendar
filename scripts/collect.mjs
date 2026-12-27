// 저자 강연 자동 수집 → data/collected.json. 실패한 출처는 지난 결과를 그대로 둔다.
import { readFile, writeFile } from 'node:fs/promises';
import { SOURCES, get } from '../lib/sources.mjs';
import { todayKST, validate, byDate } from '../lib/core.mjs';
const file = new URL('../data/collected.json', import.meta.url);
const prev = JSON.parse(await readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return '[]'; throw e; }));
const today = todayKST(); let failed = 0;
// GitHub 서버(해외)에서는 연결이 막히는 출처. 국내에서 npm run collect 를 돌릴 때만 갱신된다.
const KOREA_ONLY = new Set(['jeonju']);
// 오래된 '신청 가능'은 믿을 수 없으므로 상태만 지운다.
const stale = key => prev.filter(e => e.via === key).map(e => (e.checked < today && e.booking?.state === 'open' ? { ...e, booking: { ...e.booking, state: undefined } } : e));
// 연결이 잠깐 끊기는 출처는 30초 뒤 한 번만 더 시도한다. 거절(HTTP 오류)이나 구조 변경은 다시 하지 않는다.
const twice = async fn => {
  try { return await fn(); } catch (err) {
    if (!/TIMEOUT|timeout|ECONN|EAI_AGAIN|SOCKET/.test(err.message)) throw err;
    await new Promise(r => setTimeout(r, 30_000));
    return fn();
  }
};
const parts = await Promise.all(Object.entries(SOURCES).map(async ([key, [name, run]]) => {
  if (process.env.GITHUB_ACTIONS && KOREA_ONLY.has(key)) {
    const keep = stale(key);
    console.log(`${name}: 해외 서버에서 접속되지 않아 건너뛰어요. 지난 결과 ${keep.length}건을 유지해요.`);
    return keep;
  }
  try {
    const got = (await twice(() => run(today, get))).filter(e => { const bad = validate(e); if (bad.length) console.warn(`  제외 ${e.id}: ${bad.join(', ')}`); return !bad.length; });
    console.log(`${name}: ${got.length}건`);
    return got;
  } catch (err) {
    failed++;
    const keep = stale(key);
    console.error(`${name}: 수집 실패 (${err.message}). 지난 결과 ${keep.length}건을 유지해요.`);
    return keep;
  }
}));
await writeFile(file, JSON.stringify([...new Map(parts.flat().map(e => [e.id, e])).values()].sort(byDate), null, 1) + '\n');
// 도서관 누리집이 많아 하루 한두 곳은 늘 끊긴다. 다섯에 하나 넘게 실패했을 때만 실패로 알린다.
console.log(`출처 ${parts.length}곳 중 ${failed}곳 실패`);
if (failed > parts.length / 5) process.exitCode = 1;
