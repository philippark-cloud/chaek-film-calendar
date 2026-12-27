// 부산과 그 밖의 국내 지역 수집기. 사실 정보(제목·날짜·장소·링크)만 읽는다.
import { text, ymd, need } from './sources-regional.mjs';
import { isDate, addDays } from './core.mjs';
const TALK = /북\s?토크|북\s?콘서트|북\s?테라피|저자|(작가|시인|소설가|교수|박사|평론가)(님)?\s?(와의|과의|와 |과 |초청|특강|강연|의 )|(작가|저자|시인)\s?만남|초청\s?(강연|특강|북)|강연/;
const SKIP = /독서회|동아리|동화구연|공개모집|글쓰기|떠나는|체험단|합창단|강연극/;
export const isTalk = s => TALK.test(s) && !SKIP.test(s);
const kr = (via, id, o, today) => ({ id: `${via}-${id}`, type: 'talk', country: '대한민국', source: o.url, sourceKind: 'official', checked: today, via, ...o });
const time = s => { const m = /(\d{1,2}:\d\d)\s*[~〜–-]\s*(\d{1,2}:\d\d)/.exec(s); return m ? `${m[1].padStart(5, '0')}–${m[2].padStart(5, '0')}` : undefined; };
const tidy = s => s.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/^\s*\[?(마감|독서의 달|도서관 주간)\]\s*/, '').trim();
// 출처에 적힌 접수 기간이 앞뒤가 맞지 않으면 그 값은 쓰지 않는다.
const booking = (method, opens, closes, end, state) => ({ method, state, opens, closes: closes && (!opens || closes >= opens) && closes <= end ? closes : undefined });

/* 부산도서관(시립): 행사·강좌 표. 제목에 없으면 상세 설명까지 보고 고른다. */
const BL = 'https://library.busan.go.kr/busanlibrary/module/teach/';
export function parseBusanLib(html, today) {
  need(/name="teach_idx"/.test(html), '행사 표');
  return html.replace(/<!--[\s\S]*?-->/g, '').split(/<tr class="status_/).slice(1).flatMap(h => {
    const k = [1, 2, 3, 4, 5].map(n => new RegExp(`data-keyValue${n}="(\\w+)"`).exec(h)?.[1]), cell = n => text(new RegExp(`data-th="${n}"[^>]*>([\\s\\S]*?)</td>`).exec(h)?.[1]);
    const when = cell('행사기간'), d = when.match(/\d{4}-\d\d-\d\d/g), r = cell('접수기간').match(/\d{4}-\d\d-\d\d/g) || [], st = cell('접수상태');
    if (k.some(x => !x) || !d || (d[1] || d[0]) < today) return [];
    const wait = /대기자신청/.test(st), start = d[0], end = d[1] || d[0];
    const url = `${BL}detail.do?${new URLSearchParams({ menu_idx: 15, homepage_id: k[0], group_idx: k[1], category_idx: k[2], teach_idx: k[3], large_category_idx: k[4] })}`;
    return [{ culture: /독서문화행사/.test(cell('분류')), ...kr('busanlib', k[3], { title: tidy(text(/class="detail-btn"[^>]*>([\s\S]*?)<\/a>/.exec(h)?.[1])), start, end, time: time(when), region: '부산', city: '사상구',
      venue: `부산도서관 ${/장소 : ([^<]*)/.exec(h)?.[1]?.replace(/^부산도서관/, '').trim() || ''}`.trim(), audience: /대상 : ([^<]*)/.exec(h)?.[1]?.trim() || undefined, note: wait ? '정원이 차서 대기 신청만 받아요.' : undefined,
      booking: booking('도서관 누리집 신청', r[0], r[1], end, /마감|종료/.test(st) || wait ? 'closed' : st === '수강신청' ? 'open' : undefined), url }, today) }];
  });
}
export async function collectBusanLib(today, get) {
  const rows = parseBusanLib(await get(`${BL}index.do?${new URLSearchParams({ menu_idx: 15, searchCate1: 0, start_date: today, end_date: addDays(today, 365) })}`), today);
  const picked = await Promise.all(rows.map(async ({ culture, ...e }) => {
    if (isTalk(e.title)) return e;
    if (!culture || SKIP.test(e.title)) return null;
    const t = text(await get(e.url)), about = /강의 설명 (.*?) 강의장소/.exec(t)?.[1] || '', who = /강사명 (.*?) 준비물/.exec(t)?.[1];
    return /(작가|저자|시인)(님)?(와의)? ?만남|북\s?토크|북\s?콘서트/.test(about) ? { ...e, people: who || undefined, note: ['작가와의 만남으로 여는 행사예요.', e.note].filter(Boolean).join(' ') } : null;
  }));
  return picked.filter(Boolean);
}

/* 영화의전당: 기획전만. 넉 달이 넘는 상시 상영과 월별 정기 프로그램은 뺀다. */
const DU = 'https://www.dureraum.org/bcc/mcontents/';
export function parseDureraum(html, today) {
  need(/list_prm/.test(html), '프로그램 목록');
  return html.replace(/<!--[\s\S]*?-->/g, '').split('<li class="poster">').slice(1).flatMap(h => {
    const m = /<li class="title">\s*<a href="[^"]*?rbsIdx=(\d+)&(?:amp;)?progCode=(\d+)"[^>]*>([\s\S]*?)<\/a>/.exec(h), li = [...h.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(x => text(x[1]));
    const d = /^(\d{4}-\d\d-\d\d) ~ (\d{4}-\d\d-\d\d)$/.exec(li[0] || '');
    if (!m || !d || d[2] < today || d[2] > addDays(d[1], 120) || /^\d+월 .*프로그램$/.test(text(m[3]))) return [];
    return [kr('dureraum', m[2], { type: 'film', title: text(m[3]).replace(/^\[시네마테크\]\s*/, ''), start: d[1], end: d[2], region: '부산', city: '해운대구', venue: '영화의전당', price: li[1]?.split(' / ')[0] || undefined, url: `${DU}progView.do?rbsIdx=${m[1]}&progCode=${m[2]}` }, today)];
  });
}

/* 부산 해운대구·동구 도서관: 이달의 행사 달력 */
const CAL = {
  haeundae: ['해운대구', 'https://www.haeundae.go.kr/board/', 'do', 'BBS_0000488', 'DOM_000001002001000000'],
  donggu: ['동구', 'https://www.bsdonggu.go.kr/board/', 'donggu', 'BBS_0000078', 'DOM_000000804001000000'],
};
export function parseCalendar(html, today, key) {
  const [gu, base, ext, board, menu] = CAL[key];
  need(/function initText/.test(html), '행사 달력');
  return [...html.matchAll(/initText\('\w+','(\d{4}-\d\d-\d\d)','(\d{4}-\d\d-\d\d)','([^']*)','(\d+)'([^)]*)\)/g)].flatMap(([, start, end, desc, id, rest]) => {
    const title = text([...rest.matchAll(/'([^']*)'/g)].pop()?.[1]), info = text(desc);
    if (end < today || !isTalk(title)) return [];
    return [kr('busangu', `${key}-${id}`, { title, start, end, time: time(info), region: '부산', city: gu, venue: /장소\s*:\s*([^/]+)/.exec(info)?.[1]?.trim() || `${gu} 구립도서관`, url: `${base}view.${ext}?boardId=${board}&menuCd=${menu}&dataSid=${id}` }, today)];
  });
}
async function collectBusanGu(today, get) {
  const [y, m] = today.split('-').map(Number), all = new Map();
  await Promise.all(Object.entries(CAL).map(async ([key, [, base, ext, board, menu]]) => {
    for (const i of [0, 1, 2]) {
      const month = (m - 1 + i) % 12 + 1, year = y + Math.floor((m - 1 + i) / 12);
      parseCalendar(await get(`${base}list.${ext}?boardId=${board}&menuCd=${menu}&year=${year}&month=${month}`), today, key).forEach(e => all.set(e.id, e));
    }
  }));
  return [...all.values()];
}

/* 울산: 도서관포털 첫 화면에 모이는 시립·북구 도서관 행사 */
export function parseUlsanLinks(html, today) {
  const seen = new Map();
  need(/lecture\/view\.do|edusat2\/view\.do/.test(html), '행사 링크');
  for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const id = /^\/lib\/\w+\/unit\/lecture\/view\.do\?mId=\d+&(?:amp;)?lecId=LEC_0*(\d+)$/.exec(m[1])?.[1], bk = /^https:\/\/usbl\.bukgu\.ulsan\.kr\/main\/edusat2\/view\.do\?edu_idx=(\d+)$/.exec(m[1])?.[1], t = text(m[2]);
    const close = /~ (\d{4}-\d\d-\d\d)/.exec(t)?.[1];
    if (!(id || bk) || !isTalk(t.split('신청기간')[0]) || (close && close < addDays(today, -45))) continue;
    seen.set(id ? `s${id}` : `b${bk}`, id ? `https://library.ulsan.go.kr${m[1].replaceAll('&amp;', '&')}` : m[1]);
  }
  return [...seen];
}
export function parseUlsanDetail(html, today, id, url) {
  const t = text(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '')), city = id[0] === 'b';
  const m = city ? /행사신청 ((?:(?!행사신청).)*?) (?:접수\S*|기간종료|마감\S*|신청\S*) 운영기간 (\d{4}-\d\d-\d\d) ~ (\d{4}-\d\d-\d\d)/.exec(t) : /(?:접수\S+|마감) \[([^\]]+)\] ?(.*?) 일시 (\d{4}-\d\d-\d\d) ~ (\d{4}-\d\d-\d\d)/.exec(t);
  need(m, '행사 날짜');
  const [title, start, end] = m.slice(-3), r = /(?:신청|접수)기간 (\d{4}-\d\d-\d\d)[ \d:]*~ (\d{4}-\d\d-\d\d)/.exec(t), place = /(?:행사장소|장소) (.*?) (?:대상|참가비)/.exec(t)?.[1];
  if (end < today) return [];
  return [kr('ulsan', id, { title: title.trim(), start, end, time: time(/운영(?:시간|일시) ?:?(.{0,60})/.exec(t)?.[1] || ''), region: '울산', city: city ? '북구' : '남구', venue: [city ? '울산 북구 구립도서관' : m[1], place].filter(Boolean).join(' '),
    booking: booking('도서관 누리집 신청', r?.[1], r?.[2], end), url }, today)];
}

/* 전주시립도서관: 하루짜리 성인 강연 */
const JJ = 'https://lib.jeonju.go.kr/index.jeonju?menuCd=';
export function parseJeonju(html, today) {
  need(/lib_program_list/.test(html), '프로그램 표');
  return html.replace(/<!--[\s\S]*?-->/g, '').split(/<td class="title">\s*<span>\s*<img/).slice(1).flatMap(h => {
    const td = [...h.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => text(x[1])), id = /reUniqId=(\w+)/.exec(h)?.[1], raw = td[0] || '', d = td[1]?.match(/\d{4}-\d\d-\d\d/g), r = td[4]?.match(/\d{4}-\d\d-\d\d/g) || [];
    if (!id || !d || d[0] !== d[1] || d[0] < today || !(isTalk(raw) || /지식플랫폼|인문학 강좌/.test(raw)) || /어린이|초등|유아|청소년/.test(raw + td[2])) return [];
    const p = /^\[([^\]:/]+)[^\]]*\]\s*/.exec(raw), lib = p?.[1].trim();
    const title = raw.slice(p?.[0].length || 0).replace(/^전주시 도서관 지식플랫폼[^:]*:\s*/, '').replace(/\(\d+\.\d+\.[^)]*\)$/, '').trim();
    return [kr('jeonju', id, { title, start: d[0], end: d[0], region: '전북', city: '전주', venue: /^[가-힣]{2,4}$/.test(lib || '') ? `전주시립 ${lib}도서관` : '전주시립도서관', audience: td[2] || undefined, note: isTalk(raw) ? undefined : '도서관이 여는 인문 강연이에요. 강사는 신청 화면에서 확인하세요.',
      booking: booking('도서관 누리집 신청', r[0], r[1] > d[0] ? d[0] : r[1], d[0], /^접수중/.test(td[5]) ? 'open' : /마감/.test(td[5]) ? 'closed' : undefined), url: `${JJ}DOM_000000102002001000&reUniqId=${id}` }, today)];
  });
}
async function collectJeonju(today, get) {
  const all = new Map();
  for (let p = 1; p <= 8; p++) {
    const html = await get(`${JJ}DOM_000000102002000000&orderField=RE_SDATE&orderSort=desc&startPage=${p}`);
    parseJeonju(html, today).forEach(e => all.set(e.id, e));
    const dates = html.slice(html.indexOf('lib_program_list')).match(/<td>\d{4}-\d\d-\d\d/g) || [];
    if (!dates.some(x => x.slice(4) >= today)) break; // 시작일 내림차순이라 지난 행사만 남으면 멈춘다
  }
  return [...all.values()];
}

/* 독서IN(한국출판문화산업진흥원): 전국 독서문화 일정. 서울은 서울문화포털이 맡는다. */
const RI = 'https://www.readin.or.kr/home/calendar/';
const REGIONS = ['부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
export function parseReadin(html, today) {
  need(/calendarIdx/.test(html), '일정 목록');
  return html.split(/<td class="subject">/).slice(1).flatMap(h => {
    const id = /fnDetail\('(\d+)'\)/.exec(h)?.[1], raw = text(/<\/span>([\s\S]*?)<\/a>/.exec(h)?.[1]), m = /^\[([가-힣]+)\]\s*(.+)$/.exec(raw), venue = text(/<\/td>\s*<td>([\s\S]*?)<\/td>/.exec(h)?.[1]);
    const d = /(\d\d)\.(\d\d)\.(\d\d)~(\d\d)\.(\d\d)\.(\d\d)/.exec(h);
    if (!id || !m || !d || !REGIONS.includes(m[1]) || !isTalk(m[2])) return [];
    const start = ymd(`20${d[1]}`, d[2], d[3]), end = ymd(`20${d[4]}`, d[5], d[6]);
    if (!isDate(start) || !isDate(end) || end < today) return [];
    return [kr('readin', id, { title: m[2], start, end, region: m[1], city: m[1], venue: venue || undefined, url: `${RI}calendarDetail.do?calendarIdx=${id}` }, today)];
  });
}
async function collectReadin(today, get) {
  const all = new Map(), seen = new Set();
  for (let p = 1; p <= 10; p++) {
    const html = await get(`${RI}calendarList.do?${new URLSearchParams({ searchStartDay: today, searchEndDay: addDays(today, 365), searchGroup: 'ALL', searchSubject: 'ALL', currentPageNo: p })}`);
    parseReadin(html, today).forEach(e => all.set(e.id, e));
    const n = seen.size; [...html.matchAll(/fnDetail\('(\d+)'\)/g)].forEach(m => seen.add(m[1]));
    if (seen.size === n) break;
  }
  return [...all.values()];
}

export const KOREA = {
  busanlib: ['부산도서관', collectBusanLib],
  dureraum: ['부산 영화의전당', async (d, get) => (await Promise.all([60, 61].map(i => get(`${DU}progList.do?rbsIdx=${i}`)))).flatMap(h => parseDureraum(h, d))],
  busangu: ['부산 해운대구·동구 도서관', collectBusanGu],
  ulsan: ['울산 도서관포털', async (d, get) => (await Promise.all(parseUlsanLinks(await get('https://library.ulsan.go.kr/lib/portal/main.do'), d).slice(0, 12).map(async ([id, url]) => parseUlsanDetail(await get(url), d, id, url)))).flat()],
  jeonju: ['전주시립도서관', collectJeonju],
  readin: ['독서IN 전국 일정', collectReadin],
};
