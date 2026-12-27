// 자동 수집 출처. 모두 robots.txt 가 허용하는 경로만 읽는다.
import { isDate } from './core.mjs';
import { REGIONAL } from './sources-regional.mjs';
import { KOREA } from './sources-korea.mjs';
import { LIBRARIES } from './sources-libraries.mjs';
import { BOOKSHOPS } from './sources-bookshops.mjs';
import { UA } from './agent.mjs';
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();

/* 서울문화포털: 구립도서관·서점의 저자 강연과 영화제 */
const SEOUL = 'https://culture.seoul.go.kr/culture/culture/cultureEvent/';
const WORDS = ['북토크', '작가와의', '저자', '북콘서트', '작가 초청', '강연', '영화제'];
const TALK = /북\s?토크|북\s?콘서트|(작가|저자|시인|소설가)(님)?(와의|과의|와 함께|과 함께|\s?초청)|저자|초청\s?강연|강연회|인문학 강연/;
const NOT_TALK = /강연극|신진작가전|기획전시|개인전|독주회/;

export function parseSeoul(rows, today) {
  const out = [];
  for (const r of rows) {
    const raw = clean(r.title);
    const type = /영화제/.test(raw) ? 'film' : TALK.test(raw) && !NOT_TALK.test(raw) ? 'talk' : null;
    if (!type || !isDate(r.strtdate) || !isDate(r.endDate) || r.endDate < today || !/^\d+$/.test(String(r.cultcode))) continue;
    const url = `${SEOUL}view.do?cultcode=${r.cultcode}&menuNo=200110`;
    const gu = /([가-힣]+구)(?=\s|$)/.exec(r.addr || '')?.[1];
    out.push({ id: `seoul-${r.cultcode}`, type, title: raw.replace(/^\[[^\]]*(도서관|문화재단|박물관|구청)[^\]]*\]\s*/, '') || raw,
      start: r.strtdate, end: r.endDate, country: '대한민국', region: '서울', city: gu || '서울', venue: clean(r.facName) || undefined,
      url, source: url, sourceKind: 'official', checked: today, via: 'seoul' });
  }
  return out;
}
async function collectSeoul(today) {
  const rows = new Map(), edate = `${+today.slice(0, 4) + 1}-12-31`;
  await Promise.all(WORDS.map(async w => {
    for (let page = 1; page <= 5; page++) {
      const res = await fetch(`${SEOUL}jsonList.json`, { method: 'POST', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000),
        body: new URLSearchParams({ searchStr: w, pageIndex: page, menuNo: '200110', searchCate: '', sdate: today, edate }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = (await res.json()).resultList;
      if (!Array.isArray(list)) throw new Error('응답 구조가 바뀌었어요 (resultList 없음)');
      const before = rows.size;
      list.forEach(r => rows.set(r.cultcode, r));
      if (list.length < 10 || (page > 1 && rows.size === before)) break;
    }
  }));
  return parseSeoul([...rows.values()], today);
}

/* 교보문고 강연라운지: 목록에 날짜가 적힌 하루짜리 강연만 */
const KYOBO = 'https://store.kyobobook.co.kr/lecture-lounge';
const VENUES = [[/월드타워|세종대|광화문/, '서울']];
export function parseKyobo(html, today) {
  const t = html.replaceAll('\\"', '"').replaceAll('\\\\', '\\');
  const out = new Map(); let seen = 0;
  for (const chunk of t.split(/(?=\{"id":"[^"]*","title":")/)) {
    const g = k => { const m = new RegExp(`"${k}":"((?:[^"\\\\]|\\\\.)*)"`).exec(chunk); return m && m[1] !== '$undefined' ? clean(m[1].replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))) : ''; };
    const pid = /"pdt":\{"id":"(\w+)"/.exec(chunk)?.[1];
    if (!pid) continue;
    seen++;
    const p = /^(\d{4})\.(\d\d)\.(\d\d) ~ (\d{4})\.(\d\d)\.(\d\d)$/.exec(g('period'));
    if (!p) continue;
    const start = `${p[1]}-${p[2]}-${p[3]}`, end = `${p[4]}-${p[5]}-${p[6]}`;
    if (start !== end || end < today) continue;
    const venue = g('place'), price = +(/"price":(\d+)/.exec(chunk)?.[1] || 0);
    out.set(pid, { id: `kyobo-${pid}`, type: 'talk', title: g('title'), start, end, country: '대한민국',
      region: VENUES.find(([re]) => re.test(venue))?.[1] || null, city: null, venue: venue || undefined, people: g('subText') || undefined,
      price: price ? `${price.toLocaleString('ko-KR')}원` : undefined, booking: { method: '교보문고 예매', state: 'open' },
      url: `https://product.kyobobook.co.kr/detail/${pid}`, source: KYOBO, sourceKind: 'official', checked: today, via: 'kyobo' });
  }
  if (!seen) throw new Error('페이지 구조가 바뀌었어요 (강연 목록 없음)');
  return [...out.values()];
}
async function collectKyobo(today) {
  const res = await fetch(KYOBO, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseKyobo(await res.text(), today);
}
// 일시적인 연결 오류는 한 번만 다시 시도하고, 429 는 10초 안에 풀릴 때만 기다린다. 더 길면 다음 수집 때 받는다.
async function get(url, retry = true) {
  const again = async s => { await new Promise(r => setTimeout(r, s * 1000)); return get(url, false); };
  let res;
  try { res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) }); }
  catch (e) { if (retry) return again(3); throw new Error(e.cause?.code || e.message); }
  const wait = +res.headers.get('retry-after') || 60;
  if (res.status === 429 && retry && wait <= 10) return again(wait + 1);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
export const SOURCES = { seoul: ['서울문화포털', collectSeoul], kyobo: ['교보문고 강연라운지', collectKyobo], ...REGIONAL, ...KOREA, ...LIBRARIES, ...BOOKSHOPS };
export { get, UA };
