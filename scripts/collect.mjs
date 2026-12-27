// 저자 강연 자동 수집 → data/collected.json. 실패한 출처는 지난 결과를 그대로 둔다.
import { readFile, writeFile } from 'node:fs/promises';
import { SOURCES, get } from '../lib/sources.mjs';
import { LIBRARIES } from '../lib/sources-libraries.mjs';
import { todayKST, validate, byDate } from '../lib/core.mjs';
const file = new URL('../data/collected.json', import.meta.url);
const prev = JSON.parse(await readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return '[]'; throw e; }));
const today = todayKST(); let failed = 0;
// GitHub 서버(해외)에서는 연결이 막히는 출처. 국내에서 npm run collect 를 돌릴 때만 갱신된다.
const KOREA_ONLY = new Set(['jeonju']);
// 해외에서 자주 막히는 국내 도서관. GitHub 에서는 되는 곳만 갱신하고, 막힌 것은 실패로 세지 않는다(국내 컴퓨터 수집이 채운다).
const abroad = !!process.env.GITHUB_ACTIONS, FLAKY = new Set([...Object.keys(LIBRARIES), 'busanlib', 'busangu', 'ulsan']);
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
// 느린 출처 하나가 배포를 막지 않게, 출처마다 100초까지만 기다린다.
const limit = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('100초 초과')), 100_000); })]).finally(() => clearTimeout(t)); };
const parts = await Promise.all(Object.entries(SOURCES).map(async ([key, [name, run]]) => {
  if (abroad && KOREA_ONLY.has(key)) {
    const keep = stale(key);
    console.log(`${name}: 해외 서버에서 접속되지 않아 건너뛰어요. 지난 결과 ${keep.length}건을 유지해요.`);
    return keep;
  }
  try {
    const got = (await limit(abroad && FLAKY.has(key) ? run(today, get) : twice(() => run(today, get)))).filter(e => { const bad = validate(e); if (bad.length) console.warn(`  제외 ${e.id}: ${bad.join(', ')}`); return !bad.length; });
    console.log(`${name}: ${got.length}건`);
    return got;
  } catch (err) {
    if (!(abroad && FLAKY.has(key))) failed++;
    const keep = stale(key);
    console.error(`${name}: 수집 실패 (${err.message}). 지난 결과 ${keep.length}건을 유지해요.`);
    return keep;
  }
}));
await writeFile(file, JSON.stringify([...new Map(parts.flat().map(e => [e.id, e])).values()].sort(byDate), null, 1) + '\n');
// 도서관 누리집이 많아 하루 한두 곳은 늘 끊긴다. 다섯에 하나 넘게 실패했을 때만 실패로 알린다.
const counted = parts.length - (abroad ? FLAKY.size : 0);
console.log(`출처 ${counted}곳 중 ${failed}곳 실패`);
process.exit(failed > counted / 5 ? 1 : 0); // 포기한 출처의 남은 요청까지 기다리지 않는다
