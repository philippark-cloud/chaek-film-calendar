// 강남구 도서관과 도쿄 서점 수집기. 목록 페이지의 사실 정보(제목·날짜·장소·링크)만 읽고 그림과 소개글은 가져오지 않는다.
import { isDate } from './core.mjs';
const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&(lt|gt|quot|nbsp|apos|amp);/g, (_, k) => ({ lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'", amp: '&' })[k]);
export const text = h => decode(String(h ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\/?[a-z][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();
const pad = n => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const need = (n, what) => { if (!n) throw new Error(`페이지 구조가 바뀌었어요 (${what} 없음)`); };

/* 강남구통합도서관 */
const GN = 'https://library.gangnam.go.kr/intro/menu/10045/program/30013/lectureList.do';
const GN_TALK = /북\s?토크|북\s?콘서트|저자|(작가|시인|소설가|교수|박사)(님)?\s?(와|과|초청|특강|강연|의)|초청|강연|인문학|특강/;
export function parseGangnam(html, today) {
  const items = html.split(/<p class="title">/).slice(1), out = [];
  if (!items.length && !/lectureIdx/.test(html)) need(0, '행사 목록');
  for (const h of items) {
    const id = /fnDetail\('(\d+)'\)/.exec(h)?.[1], raw = text(/<a[^>]*fnDetail[^>]*>([\s\S]*?)<\/a>/.exec(h)?.[1]), t = text(h);
    const p = /행사기간 : (\d{4}-\d\d-\d\d)\([^)]*\)(?: ~ (\d{4}-\d\d-\d\d)\([^)]*\))?(?: \((\d\d:\d\d)~(\d\d:\d\d)\))?/.exec(t);
    if (!id || !p || (p[2] || p[1]) < today || !GN_TALK.test(raw) || /동아리|기관연계|회원\s?모집/.test(raw)) continue;
    const r = /접수기간 : (\d{4})\.(\d\d)\.(\d\d)\([^)]*\) ~ (\d{4})\.(\d\d)\.(\d\d)/.exec(t);
    const st = /class="status[^"]*">\s*<b[^>]*>([^<]*)/.exec(h)?.[1]?.trim() || '';
    const lib = text(/<i class="lib[^"]*">([\s\S]*?)<\/i>/.exec(h)?.[1]).replace(/\s/g, '');
    const url = `https://library.gangnam.go.kr/intro/menu/10045/program/30013/lectureDetail.do?lectureIdx=${id}`;
    out.push({ id: `gangnam-${id}`, type: 'talk', title: raw, start: p[1], end: p[2] || p[1], time: p[3] ? `${p[3]}–${p[4]}` : undefined,
      country: '대한민국', region: '서울', city: '강남구', venue: `강남구립 ${lib}도서관`.replace('도서관도서관', '도서관'),
      audience: /대상 : (.*?) 접수기간/.exec(t)?.[1],
      booking: { method: '도서관 누리집 신청', state: /마감|종료|대기/.test(st) ? 'closed' : undefined, opens: r ? ymd(r[1], r[2], r[3]) : undefined, closes: r ? ymd(r[4], r[5], r[6]) : undefined },
      url, source: url, sourceKind: 'official', checked: today, via: 'gangnam' });
  }
  return out;
}
export async function collectGangnam(today, get) {
  const all = new Map();
  for (const w of ['작가', '저자', '북토크', '강연', '특강', '인문학']) for (let page = 1; page <= 2; page++) {
    const html = await get(`${GN}?${new URLSearchParams({ currentPageNo: page, manageCd: 'ALL', searchCondition: 'title', searchKeyword: w })}`);
    parseGangnam(html, today).forEach(e => all.set(e.id, e));
    if (html.split('<p class="title">').length < 11) break;
  }
  return [...all.values()];
}

/* 도쿄 서점 */
const JA_TALK = /トーク|講演|対談|鼎談|読書会|朗読会|セミナー|講座|講義/, JA_SKIP = /カレンダー|写真集|アーカイブ|ワークショップ/;
const jaTitle = s => s.replace(/^※[^※]*※\s*/, '').replace(/^【(イベント|販売終了|[^】]*イベントスペース)】\s*/g, '').replace(/^【?\d{1,2}\/\d{1,2}\s*[（(][^)）]*[)）]】?\s*/, '').trim();
const tokyo = (via, id, o, today) => ({ id: `${via}-${id}`, type: 'talk', country: '일본', region: null, city: '도쿄', sourceKind: 'official', checked: today, via, lang: 'ja', source: o.url, end: o.start, ...o });

export function parseBandB(html, today) {
  const items = html.split('class="article-archive-detail"').slice(1); need(items.length, '행사 목록');
  return items.flatMap(h => {
    const url = /href="(https:\/\/bookandbeer\.com\/event\/([\w-]+)\/)"/.exec(h), d = /span-strong">\s*(\d{4})\/(\d\d)\/(\d\d)/.exec(h);
    const title = text(/<span class="detail-span">([\s\S]*?)<\/span>/.exec(h)?.[1]), t = /時間：\s*(\d{1,2}:\d\d)\s*[-–〜~]\s*(\d{1,2}:\d\d)/.exec(text(h));
    if (!url || !d || !title || ymd(d[1], d[2], d[3]) < today) return [];
    return [tokyo('bandb', url[2].replaceAll('_', '-'), { title, start: ymd(d[1], d[2], d[3]), time: t ? `${t[1].padStart(5, '0')}–${t[2].padStart(5, '0')}` : undefined, venue: '本屋B&B (시모키타자와)', url: url[1],
      note: /リアルタイム配信/.test(h) ? '현장 참가와 온라인 생중계 중 고를 수 있어요.' : undefined }, today)];
  });
}
const KINO_TOKYO = /新宿本店|大手町ビル店|国分寺店|玉川高島屋店|小田急町田店|西武渋谷店|吉祥寺|笹塚店|北千住|西武東戸塚|イトーヨーカドー木場店/;
export function parseKinokuniya(html, today) {
  const items = html.split('<div class="event-list-item full"').slice(1); need(items.length, '행사 목록');
  return items.flatMap(h => {
    const id = /data-eventId="(\d+)"/.exec(h)?.[1], raw = text(/class="title">([\s\S]*?)<\/p>/.exec(h)?.[1]), shop = text(/class="name">([^<]*)/.exec(h)?.[1]);
    const dates = [...h.matchAll(/data-datetime="(\d{4})年(\d{1,2})月(\d{1,2})日"/g)], time = /data-datetime="(\d{1,2}:\d\d)"/.exec(h)?.[1];
    if (!id || !/StoreEvent/.test(h.slice(0, 200)) || !KINO_TOKYO.test(shop) || dates.length !== 1 || !JA_TALK.test(raw) || JA_SKIP.test(raw)) return [];
    const start = ymd(...dates[0].slice(1)); if (start < today) return [];
    const state = /販売終了|受付終了|満席/.test(raw) ? 'closed' : /予約受付中/.test(h) ? 'open' : undefined;
    return [tokyo('kinokuniya', id, { title: jaTitle(raw), start, time: time?.padStart(5, '0'), venue: `紀伊國屋書店 ${shop}`, url: `https://store.kinokuniya.co.jp/event/${id}/`, booking: { method: '서점 예약', state } }, today)];
  });
}
export function parseAoyama(json, today) {
  need(Array.isArray(json.products), 'products');
  return json.products.flatMap(p => {
    const b = text(p.body_html), d = /日程\s*(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(b), t = /時間\s*(\d{1,2}:\d\d)\s*[〜~～-]\s*(\d{1,2}:\d\d)/.exec(b);
    const title = jaTitle(text(p.title)), start = d && ymd(d[1], d[2], d[3]), v = p.variants || [];
    if (!d || start < today || !JA_TALK.test(title) || !/^[\w%-]+$/.test(p.handle)) return [];
    return [tokyo('aoyama', p.id, { title, start, time: t ? `${t[1].padStart(5, '0')}–${t[2].padStart(5, '0')}` : undefined, venue: '青山ブックセンター本店 (오모테산도)', url: `https://aoyamabc.jp/collections/event/products/${p.handle}`,
      price: +v[0]?.price ? `${(+v[0].price).toLocaleString('ko-KR')}엔` : undefined, booking: { method: '온라인 예매', state: v.some(x => x.available) ? 'open' : 'closed' } }, today)];
  });
}
export function parseTsutaya(html, today, shop) {
  const items = html.split(/<a href="(?=\/\w+\/event\/[\w-]+\/\d)/).slice(1); need(items.length, '행사 목록');
  return items.flatMap(h => {
    const path = /^(\/\w+\/event\/[\w-]+\/(\d+-\d+)\.html)/.exec(h), date = text(/class="date">([\s\S]*?)<\/div>/.exec(h)?.[1]), raw = text(/class="title">([\s\S]*?)<\/div>/.exec(h)?.[1]);
    const d = /^(\d{4})\.\s*(\d\d)\.(\d\d)\([^)]*\)$/.exec(date);
    if (!path || !d || !JA_TALK.test(raw) || JA_SKIP.test(raw) || ymd(d[1], d[2], d[3]) < today) return [];
    return [tokyo('tsutaya', path[2], { title: jaTitle(raw), start: ymd(d[1], d[2], d[3]), venue: shop, url: `https://store.tsite.jp${path[1]}` }, today)];
  });
}
export function parseSanseido(html, today) {
  const items = html.split('class="news_txt"').slice(1); need(items.length, '행사 목록');
  return items.flatMap(h => {
    const d = /開催日：\s*(\d{4})年(\d\d)月(\d\d)日\s*</.exec(h), a = /<a href="(https:\/\/[\w.-]*books-sanseido\.co\.jp\/events\/(\d+))"[^>]*>([\s\S]*?)<\/a>/.exec(h), shop = text(/rel="tag">([^<]*)/.exec(h)?.[1]), raw = text(a?.[3]);
    if (!d || !a || !/神保町|池袋|有楽町|成城|経堂|下北沢/.test(shop) || !JA_TALK.test(raw) || JA_SKIP.test(raw) || ymd(d[1], d[2], d[3]) < today) return [];
    return [tokyo('sanseido', a[2], { title: jaTitle(raw), start: ymd(d[1], d[2], d[3]), venue: `三省堂書店 ${shop}`, url: a[1] }, today)];
  });
}
export const REGIONAL = {
  gangnam: ['강남구통합도서관', collectGangnam],
  bandb: ['도쿄 本屋B&B', async (d, get) => parseBandB(await get('https://bookandbeer.com/event/'), d)],
  kinokuniya: ['도쿄 紀伊國屋書店', async (d, get) => (await Promise.all(['', 'page/2/'].map(p => get(`https://store.kinokuniya.co.jp/event/${p}`)))).flatMap(h => parseKinokuniya(h, d))],
  aoyama: ['도쿄 青山ブックセンター', async (d, get) => parseAoyama(JSON.parse(await get('https://aoyamabc.jp/collections/event/products.json?limit=50')), d)],
  tsutaya: ['도쿄 蔦屋書店', async (d, get) => (await Promise.all([['daikanyama', '代官山 蔦屋書店'], ['roppongi', '六本木 蔦屋書店']].map(async ([k, n]) => parseTsutaya(await get(`https://store.tsite.jp/${k}/event/`), d, n)))).flat()],
  sanseido: ['도쿄 三省堂書店', async (d, get) => parseSanseido(await get('https://www.books-sanseido.co.jp/events'), d)],
};
