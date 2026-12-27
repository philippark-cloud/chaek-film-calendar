// 브라우저와 Node(빌드·수집·테스트)가 함께 쓰는 순수 함수 모음. 날짜 기준은 한국 시간.
export const TYPES = { film: '영화제·기획전', talk: '강연·북토크', book: '도서전·문학축제' };
export const SOURCE_KINDS = { official: '공식 안내', press: '언론 보도', list: '일정 모음 사이트' };
export const COUNTRIES = ['대한민국', '일본']; // 이 달력이 다루는 나라
const DAY = 864e5, KST = 9 * 36e5;
const WD = '일월화수목금토';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '');
export const todayKST = (now = Date.now()) => new Date(now + KST).toISOString().slice(0, 10);
export const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
// 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:MM'(한국 시간) → epoch. 날짜만 있는 마감은 그날 끝까지로 본다.
export const instant = (s, endOfDay) => Date.parse(s.length > 10 ? `${s}:00+09:00` : `${s}T${endOfDay ? '23:59:59' : '00:00:00'}+09:00`);
export const monthOf = e => (e.start || e.expect).slice(0, 7);
export const sortKey = e => e.start || `${e.expect}-99`;
export const byDate = (a, b) => sortKey(a).localeCompare(sortKey(b)) || a.title.localeCompare(b.title, 'ko');
export const isDomestic = e => e.country === '대한민국';
export const placeOf = e => (isDomestic(e) ? [e.region, e.city !== e.region && e.city] : [e.country, e.city !== e.country && e.city]).filter(Boolean).join(' ');

export function fmtDay(d, year = false) {
  const x = new Date(d);
  return `${year ? `${x.getUTCFullYear()}년 ` : ''}${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일(${WD[x.getUTCDay()]})`;
}
export function fmtRange(e, year = false) {
  if (!e.start) { const [y, m] = e.expect.split('-'); return `${year ? `${y}년 ` : ''}${+m}월 예상`; }
  return e.end && e.end !== e.start
    ? `${fmtDay(e.start, year)} – ${fmtDay(e.end, year && e.end.slice(0, 4) !== e.start.slice(0, 4))}`
    : fmtDay(e.start, year);
}
export const fmtInstant = s => fmtDay(s.slice(0, 10)) + (s.length > 10 ? ` ${s.slice(11)}` : '');

// 신청·예매 상태. 근거가 없으면 추측하지 않고 'unknown'.
export function status(e, now = Date.now()) {
  const today = todayKST(now), b = e.booking || {};
  if (e.start ? (e.end || e.start) < today : e.expect < today.slice(0, 7)) return { key: 'ended', label: '종료' };
  if (b.state === 'closed' || (b.closes && instant(b.closes, true) < now)) return { key: 'closed', label: '신청 마감' };
  if (b.opens && instant(b.opens) > now) return { key: 'soon', label: '신청 예정', days: dayDiff(today, b.opens.slice(0, 10)) };
  if (b.opens || b.closes || b.state === 'open')
    return { key: 'open', label: '신청 가능', days: b.closes ? dayDiff(today, b.closes.slice(0, 10)) : null };
  if (!e.start) return { key: 'tba', label: '날짜 미발표' };
  return { key: 'unknown', label: '신청 정보 없음' };
}
export const isOngoing = (e, now = Date.now()) => { const t = todayKST(now); return !!e.start && e.start <= t && t <= (e.end || e.start); };
export const dday = n => (n === 0 ? '오늘' : n > 0 ? `D-${n}` : `D+${-n}`);

// 정기 강좌는 실제 여는 날끼리만 비교한다.
const daySet = e => e.days || null;
export function overlaps(a, b) {
  if (!a.start || !b.start) return false;
  const ae = a.end || a.start, be = b.end || b.start;
  if (a.start > be || b.start > ae) return false;
  const da = daySet(a), db = daySet(b);
  if (da && db) return da.some(d => db.includes(d));
  if (da) return da.some(d => d >= b.start && d <= be);
  if (db) return db.some(d => d >= a.start && d <= ae);
  return true;
}
// 며칠 안에, 같은 나라에서 열려 한 번에 묶어 갈 만한 일정
export function nearby(e, all, within = 7) {
  if (!e.start) return [];
  const wide = { start: addDays(e.start, -within), end: addDays(e.end || e.start, within) };
  return all.filter(o => o.id !== e.id && o.country === e.country && o.region !== '온라인' && overlaps(wide, o)).sort(byDate);
}

// 자주 찾는 지역 바로가기. 주소창의 place 값으로도 쓴다.
export const AREAS = {
  'gangnam-seongnam': ['강남·성남', e => isDomestic(e) && ['강남구', '성남'].includes(e.city)],
  부산: ['부산', e => isDomestic(e) && e.region === '부산'],
  library: ['도서관', e => isDomestic(e) && e.type === 'talk' && /도서관/.test(`${e.venue || ''} ${e.booking?.method || ''}`)],
  bookshop: ['동네책방', e => isDomestic(e) && /책방|서점|서림|서재|북카페/.test(e.venue || '') && !/교보|영풍|도서관/.test(e.venue)],
  tokyo: ['도쿄', e => e.country === '일본' && e.city === '도쿄'],
};
export const inPlace = (e, place) => (Object.hasOwn(AREAS, place) ? AREAS[place][1](e) : (isDomestic(e) ? e.region : e.country) === place);

export function filterEvents(all, f, now = Date.now()) {
  const q = (f.q || '').toLowerCase().replace(/\s+/g, '');
  return all.filter(e => {
    const s = status(e, now);
    if (s.key === 'ended') return false;
    if (f.type && e.type !== f.type) return false;
    if (f.scope === 'kr' && !isDomestic(e)) return false;
    if (f.scope === 'jp' && isDomestic(e)) return false;
    if (f.place && !inPlace(e, f.place)) return false;
    if (f.quick === 'open' && s.key !== 'open') return false;
    if (f.quick === 'closing' && !(s.key === 'open' && s.days != null && s.days <= 7)) return false;
    if (f.quick === 'near' && !(e.start && e.start <= addDays(todayKST(now), 30))) return false;
    return !q || [e.title, e.titleEn, e.people, e.venue, e.city, e.region, e.country].join(' ').toLowerCase().replace(/\s+/g, '').includes(q);
  }).sort(byDate);
}

// 같은 행사가 여러 출처에 올라오면 하나만 남긴다. 같은 날, 같은 지역이고 제목이 닮았거나 같은 작가 이름이 있으면 같은 행사로 본다.
const letters = s => s.replace(/작가와의 만남|북\s?토크|북\s?콘서트|참여자 모집|강연/g, '').replace(/[^가-힣a-z0-9]/gi, '');
const names = s => [...s.matchAll(/([가-힣]{2,4}) ?(?:작가|시인|소설가|교수|저자|박사)/g)].map(m => m[1].slice(-3));
const pairs = s => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
export function sameEvent(a, b) {
  if (!a.start || a.start !== b.start || a.type !== b.type || a.country !== b.country || a.region !== b.region) return false;
  if (a.city && b.city && a.city !== b.city && ![a.region, b.region].includes(a.city) && ![a.region, b.region].includes(b.city)) return false;
  if (a.time && b.time && a.time.slice(0, 5) !== b.time.slice(0, 5)) return false;
  if (names(a.title).some(n => names(b.title).includes(n))) return true;
  const x = pairs(letters(a.title)), y = pairs(letters(b.title)), hit = [...x].filter(p => y.has(p)).length;
  return hit >= 3 && hit / Math.min(x.size, y.size) >= 0.6;
}
// 앞에 있는 것을 남긴다.
export function dedupe(list) { const out = []; for (const e of list) if (!out.some(o => o.via !== e.via && sameEvent(o, e))) out.push(e); return out; }

/* ---------- iCalendar ---------- */
const icsEsc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
const compact = d => d.replace(/-/g, '');
const utc = ms => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
function fold(line) { // RFC 5545: 한 줄 75바이트 제한
  const enc = new TextEncoder(); let out = '', n = 0;
  for (const ch of line) { const w = enc.encode(ch).length; if (n + w > 74) { out += '\r\n '; n = 1; } out += ch; n += w; }
  return out;
}
const alarm = (trigger, text) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:${trigger}`, `DESCRIPTION:${icsEsc(text)}`, 'END:VALARM'];
export function toICS(events, now = Date.now()) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//chaek-film-calendar//KO', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsEsc('책과영화 캘린더')}`];
  const push = (uid, summary, when, e, alarms) => L.push('BEGIN:VEVENT', `UID:${uid}@chaek-film-calendar`, `DTSTAMP:${utc(now)}`, ...when,
    `SUMMARY:${icsEsc(summary)}`, `LOCATION:${icsEsc([e.venue, placeOf(e)].filter(Boolean).join(', '))}`,
    `DESCRIPTION:${icsEsc([e.note, safeUrl(e.url)].filter(Boolean).join('\n'))}`, ...alarms, 'END:VEVENT');
  for (const e of events) {
    if (!e.start) continue;
    const t = /^(\d\d:\d\d)(?:–(\d\d:\d\d))?/.exec(e.time || '');
    // 시간은 한국·일본(+09:00) 일정에서만 적으므로 한국 시간으로 해석한다.
    (e.days || [null]).forEach((d, i) => {
      const s = d || e.start, end = d || e.end || e.start;
      const at = instant(`${s}T${t?.[1]}`), to = t?.[2] ? instant(`${s}T${t[2]}`) : at + 2 * 36e5;
      const when = t && s === end ? [`DTSTART:${utc(at)}`, `DTEND:${utc(to)}`]
        : [`DTSTART;VALUE=DATE:${compact(s)}`, `DTEND;VALUE=DATE:${compact(addDays(end, 1))}`];
      push(e.id + (d ? `-${i}` : ''), e.title, when, e, alarm('-P1D', `내일: ${e.title}`));
    });
    for (const [k, word] of [['opens', '신청 시작'], ['closes', '신청 마감']]) {
      const v = e.booking?.[k];
      if (!v || instant(v, k === 'closes') < now) continue;
      const when = v.length > 10 ? [`DTSTART:${utc(instant(v))}`, `DTEND:${utc(instant(v) + 9e5)}`]
        : [`DTSTART;VALUE=DATE:${compact(v)}`, `DTEND;VALUE=DATE:${compact(addDays(v, 1))}`];
      push(`${e.id}-${k}`, `[${word}] ${e.title}`, when, e, alarm(k === 'opens' ? '-PT10M' : '-PT3H', `${word}: ${e.title}`));
    }
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

/* ---------- 데이터 검증 ---------- */
export function validate(e) {
  const err = [];
  if (!/^[a-zA-Z0-9-]+$/.test(e.id || '')) err.push('id 형식');
  if (!TYPES[e.type]) err.push('type');
  if (!e.title) err.push('title');
  if (e.start ? !isDate(e.start) || (e.end && (!isDate(e.end) || e.end < e.start)) : !/^\d{4}-(0[1-9]|1[0-2])$/.test(e.expect || '')) err.push('날짜');
  if (!e.start && !e.basis) err.push('예상 근거(basis)');
  if (!COUNTRIES.includes(e.country)) err.push('country');
  if (!safeUrl(e.url) || !safeUrl(e.source)) err.push('url/source');
  if (!SOURCE_KINDS[e.sourceKind]) err.push('sourceKind');
  if (!isDate(e.checked)) err.push('checked');
  for (const k of ['opens', 'closes']) if (e.booking?.[k] && isNaN(instant(e.booking[k]))) err.push(`booking.${k}`);
  return err;
}
