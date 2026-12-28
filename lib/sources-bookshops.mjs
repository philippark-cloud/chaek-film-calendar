// 동네책방 수집기. 책방 소식은 대부분 인스타그램에만 있어서, 자기 누리집에 날짜를 적는 책방과 신청 플랫폼만 읽는다.
import { text, ymd, need } from './sources-regional.mjs';
import { isDate, addDays } from './core.mjs';
import { isTalk } from './sources-korea.mjs';
import { UA } from './agent.mjs';
const kr = (via, id, o, today) => ({ id: `${via}-${id}`, type: 'talk', country: '대한민국', source: o.url, sourceKind: 'official', checked: today, via, ...o });

/* 최인아책방: 상품명이 '책 제목 | 1월 6일' 꼴이고 연도가 없다. 새로 올린 순서라, 오늘부터 석 달 안의 날짜만 받고 지난 달로 내려가면 멈춘다. */
const INA = 'https://inabooks.com';
export function parseInabooks(html, today) {
  const out = new Map(); let seen = 0;
  const rows = [...html.matchAll(/<a href="\/product\/[^"]*?\/(\d+)\/category[^"]*"><img[^>]*alt="([^"]*)"/g)].map(m => [+m[1], text(m[2])]).sort((a, b) => b[0] - a[0]);
  for (const [id, name] of rows) {
    const m = /^(.*?)\s*\|\s*(\d{1,2})월\s*(\d{1,2})일$/.exec(name);
    if (!m) continue;
    seen++;
    const near = [0, 1].map(n => ymd(+today.slice(0, 4) + n, m[2], m[3])).find(d => isDate(d) && d >= today && d <= addDays(today, 92));
    if (!near) { if (out.size || seen > 6) break; continue; }
    out.set(id, kr('inabooks', id, { title: /토크|저자|작가/.test(m[1]) ? m[1].replace('_', ': ') : `『${m[1]}』 북토크`, start: near, end: near, region: '서울', city: '강남구', venue: '최인아책방', booking: { method: '최인아책방 누리집 예매' }, url: `${INA}/product/x/${id}/` }, today));
  }
  need(seen, '북토크 목록');
  return [...out.values()];
}

/* 진부책방(합정): 행사 목록에 날짜가 그대로 적혀 있다. */
const JB = 'https://www.jinbubooks.com';
export function parseJinbu(html, today) {
  const rows = [...html.matchAll(/<a href="\/events\/(\w+)">([\s\S]*?)<\/a>\s*(?:<[^>]+>\s*)*—\s*([^,<]+),\s*(\d{4})년 (\d{1,2})월 (\d{1,2})일/g)];
  need(rows.length, '행사 목록');
  return rows.flatMap(([, id, t, kind, y, m, d]) => {
    const start = ymd(y, m, d), title = text(t);
    if (start < today || !(/북토크|낭독회/.test(kind) || isTalk(title)) || /독서모임/.test(kind)) return [];
    return [kr('jinbu', id.replace(/[^a-zA-Z0-9]/g, ''), { title: /북토크|낭독회|강독회/.test(title) ? title : `${title} ${kind.trim()}`, start, end: start, region: '서울', city: '마포구', venue: '진부책방', booking: { method: '진부책방 누리집 예약' }, url: `${JB}/events/${id}` }, today)];
  });
}

/* 런트리(판교 백현동): 온라인 상점의 '행사' 분류에 북토크와 영화 모임을 올린다. 날짜는 본문에 '4월 2일 (목) PM 7:30'처럼 연도 없이 적혀서, 요일이 맞는 해를 찾아 정한다. */
const RT = 'https://lrntree.cafe24api.com', DAYS = '일월화수목금토';
const clock = (pm, h, m) => `${String((/오후|PM/i.test(pm || '') && +h < 12 ? 12 : 0) + +h).padStart(2, '0')}:${m || '00'}`;
export function parseRuntreeList(html) {
  const out = new Map();
  for (const m of html.matchAll(/<a href="\/product\/[^"]*?\/(\d+)\/category[^"]*"><img[^>]*alt="([^"]*)"/g)) out.set(+m[1], text(m[2]));
  need(out.size, '행사 목록');
  return [...out].sort((a, b) => b[0] - a[0]);
}
export function parseRuntreeDetail(html, id, name, today) {
  const at = html.indexOf('id="prdDetail"');
  need(at >= 0, '상세 설명');
  const body = text(html.slice(at).split(/REVIEW\s*(?:<[^>]*>\s*)*LIST/)[0]).replace(/^[^>]*>/, '');
  const film = /영화\s*감상|월간 영화|상영회/.test(body), out = new Map();
  const hits = [...body.matchAll(/(\d{1,2})월\s*(\d{1,2})일\s*(?:\(?([일월화수목금토])(?:요일|\)))?/g)];
  let year;
  hits.forEach((m, i) => {
    const near = +today.slice(0, 4), on = y => ymd(y, m[1], m[2]);
    if (m[3]) year = [near, near + 1, near - 1].find(y => isDate(on(y)) && DAYS[new Date(`${on(y)}T00:00Z`).getUTCDay()] === m[3]);
    const start = year && on(year), rest = body.slice(m.index + m[0].length, hits[i + 1]?.index ?? body.length).slice(0, 200);
    if (!start || !isDate(start) || start < today || start > addDays(today, 200) || /^\s*\S{0,6}\s*(까지|마감)/.test(rest)) return;
    const work = /[<『〈《]\s*([^>』〉》]{1,60}?)\s*[>』〉》]/, own = work.exec(rest)?.[1], any = work.exec(body)?.[1];
    const label = name.replace(/^\[\s*(북토크|작가 북토크|앵콜 진행)\s*\]\s*/, '').trim();
    const title = film ? `런트리 월간 영화${own ? `: ${own}` : ''}` : /^(작가\s*)?(님\s*)?북토크$/.test(label) || !label ? `${any ? `『${any}』 ` : '런트리 '}북토크` : /북토크|모임|워크숍|만남/.test(label) ? label : `${label} 북토크`;
    const t = /(오전|오후|AM|PM)?\s*(\d{1,2})(?::(\d{2})|시)/i.exec(rest);
    out.set(start, kr('runtree', `${id}-${start.replace(/-/g, '')}`, { type: film ? 'film' : 'talk', title, start, end: start, time: t ? clock(t[1], t[2], t[3]) : undefined, region: '경기', city: '성남', venue: '런트리 북카페', booking: { method: '런트리 온라인 상점 신청' }, url: `${RT}/product/x/${id}/` }, today));
  });
  return [...out.values()];
}
async function collectRuntree(today, get) {
  const list = parseRuntreeList(await get(`${RT}/category/x/35/`)).filter(([, name]) => !/도서\]/.test(name)).slice(0, 8);
  return (await Promise.all(list.map(async ([id, name]) => parseRuntreeDetail(await get(`${RT}/product/x/${id}/`), id, name, today)))).flat();
}

/* 이벤터스: 전국 책방과 모임이 여는 북토크. 검색 창구는 robots.txt 가 허용한다. '무료 강연'을 내건 판촉 행사가 많아 책이나 작가를 내건 것만 남긴다. */
const EU = 'https://event-us.kr', WORDS = ['북토크', '책방', '서점', '작가와의 만남', '북콘서트', '저자 강연'];
const REGION = { 서울: '서울', 부산: '부산', 대구: '대구', 인천: '인천', 광주: '광주', 대전: '대전', 울산: '울산', 세종: '세종', 경기: '경기', 강원: '강원', 충북: '충북', 충청북: '충북', 충남: '충남', 충청남: '충남', 전북: '전북', 전라북: '전북', 전남: '전남', 전라남: '전남', 경북: '경북', 경상북: '경북', 경남: '경남', 경상남: '경남', 제주: '제주' };
const kst = s => (isNaN(Date.parse(s)) ? '' : new Date(Date.parse(s) + 9 * 36e5).toISOString());
export function parseEventus(rows, today) {
  return rows.flatMap(x => {
    const g = k => x[k]?.raw, title = text(g('title')), s = kst(g('start_date')), e = kst(g('close_date')), start = s.slice(0, 10), end = e.slice(0, 10), area = text(g('area_detail'));
    const region = Object.entries(REGION).find(([k]) => area.startsWith(k))?.[1];
    // 날짜 하나로 말할 수 없는 연속 모임과 온라인·장소 미정은 뺀다.
    if (!start || end < today || end > addDays(start, 7) || !region || !isTalk(title) || !/북\s?토크|북\s?콘서트|작가|저자|시인|출간|책/.test(title) || /설명회|책임/.test(title) || !/^\w+$/.test(String(g('id'))) || !/^[\w-]+$/.test(g('subdomain') || '')) return [];
    return [kr('eventus', g('id'), { title, start, end, time: start === end ? `${s.slice(11, 16)}–${e.slice(11, 16)}` : undefined, region, city: area.split(/\s+/)[1]?.replace(/시$/, '') || region, venue: text(g('app_title')) || undefined, booking: { method: '이벤터스 신청' }, url: `${EU}/${g('subdomain')}/event/${g('id')}` }, today)];
  });
}
async function collectEventus(today) {
  const all = new Map();
  for (const query of WORDS) {
    const res = await fetch(`${EU}/api/search/engine/search`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ query, page: { current: 1, size: 50 }, filters: { all: [{ state: 'Start' }, { disclosure_status: 'open' }, { is_ignore: 'false' }, { close_date: { from: new Date().toISOString() } }] } }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()).results;
    need(Array.isArray(list), '검색 결과');
    list.forEach(x => all.set(x.id?.raw, x));
  }
  return parseEventus([...all.values()], today);
}

export const BOOKSHOPS = {
  inabooks: ['최인아책방', async (d, get) => parseInabooks(await get(`${INA}/category/${encodeURIComponent('북토크')}/24/`), d)],
  jinbu: ['진부책방', async (d, get) => parseJinbu(await get(`${JB}/events`), d)],
  runtree: ['런트리 (판교)', collectRuntree],
  eventus: ['이벤터스 (책방·모임 북토크)', collectEventus],
};
