import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { status, overlaps, nearby, filterEvents, toICS, validate, esc, safeUrl, todayKST, fmtRange } from '../lib/core.mjs';
import { parseSeoul, parseKyobo } from '../lib/sources.mjs';
import { parseGangnam, parseBandB, parseKinokuniya, parseAoyama, parseTsutaya, parseSanseido } from '../lib/sources-regional.mjs';
import { row, detail } from '../lib/view.mjs';
const at = s => Date.parse(`${s}+09:00`);
const ev = o => ({ id: 'a', type: 'talk', title: '강연', start: '2027-01-12', end: '2027-01-12', country: '대한민국', region: '서울', city: '서울', url: 'https://a.kr', source: 'https://a.kr', sourceKind: 'official', checked: '2026-12-27', ...o });

test('한국 자정 기준으로 날짜를 센다', () => { assert.equal(todayKST(Date.parse('2026-12-31T15:00:00Z')), '2027-01-01'); });
test('신청 상태', () => {
  const g = ev({ booking: { method: '추첨', state: 'open', closes: '2026-12-28T18:00' } });
  assert.deepEqual([status(g, at('2026-12-27T12:00:00')).key, status(g, at('2026-12-27T12:00:00')).days], ['open', 1]);
  assert.equal(status(g, at('2026-12-28T17:59:00')).key, 'open');
  assert.equal(status(g, at('2026-12-28T18:01:00')).key, 'closed');
  assert.equal(status(g, at('2027-01-13T00:01:00')).key, 'ended');
  const dayOnly = ev({ booking: { closes: '2026-12-28' } });
  assert.equal(status(dayOnly, at('2026-12-28T23:00:00')).key, 'open');
  assert.equal(status(ev({ booking: { opens: '2027-01-02' } }), at('2026-12-27T12:00:00')).days, 6);
  assert.equal(status(ev({}), at('2026-12-27T12:00:00')).key, 'unknown');
  const t = ev({ start: null, end: null, expect: '2027-01', basis: 'x' });
  assert.equal(status(t, at('2027-01-31T12:00:00')).key, 'tba'); assert.equal(status(t, at('2027-02-01T12:00:00')).key, 'ended');
});
test('겹침: 끝나는 날 포함, 매주 강좌는 여는 날만', () => {
  const fest = ev({ start: '2027-01-10', end: '2027-01-12' });
  assert.ok(overlaps(ev({}), fest));
  assert.ok(!overlaps(ev({ start: '2027-01-13', end: '2027-01-13' }), fest));
  assert.ok(!overlaps(ev({ start: '2027-01-05', end: '2027-01-19', days: ['2027-01-05', '2027-01-19'] }), fest));
  assert.ok(!overlaps(ev({ start: null }), fest));
});
test('묶어 갈 일정은 같은 나라 7일 안', () => {
  const all = [ev({ id: 'x', start: '2027-01-19', end: '2027-01-19' }), ev({ id: 'y', start: '2027-01-20', end: '2027-01-20' }), ev({ id: 'z', country: '일본' })];
  assert.deepEqual(nearby(ev({}), all).map(e => e.id), ['x']);
});
test('검색은 띄어쓰기와 대소문자를 무시한다', () => {
  assert.equal(filterEvents([ev({ title: '김선미 작가', titleEn: 'BIFF' })], { q: '선미작가' }, at('2026-12-27T00:00:00')).length, 1);
  assert.equal(filterEvents([ev({ titleEn: 'BIFF' })], { q: 'biff' }, at('2026-12-27T00:00:00')).length, 1);
});
test('캘린더 파일: UTC 변환, 종일 종료일 +1, 줄 길이, 마감 알림', () => {
  const ics = toICS([ev({ title: '가나다, 라마바;'.repeat(9), time: '14:00–16:00', booking: { closes: '2026-12-28T18:00' } }), ev({ id: 'b', end: '2027-01-14' })], at('2026-12-27T12:00:00'));
  assert.match(ics, /DTSTART:20270112T050000Z\r\nDTEND:20270112T070000Z/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270112\r\nDTEND;VALUE=DATE:20270115/);
  assert.match(ics, /DTSTART:20261228T090000Z/);
  assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 3);
});
test('외부 데이터의 HTML 과 위험한 링크를 막는다', () => {
  const x = ev({ title: '<img src=x onerror=1>', url: 'javascript:alert(1)' });
  assert.equal(safeUrl(x.url), ''); assert.ok(!esc(x.title).includes('<'));
  assert.ok(!row(x).includes('<img') && !detail(x, []).includes('<img') && !detail(x, []).includes('javascript:'));
  assert.ok(validate(x).includes('url/source'));
});
test('서울문화포털: 저자 강연만 고른다', () => {
  const r = (cultcode, title, d = '2027-01-20') => ({ cultcode, title, strtdate: d, endDate: d, facName: '구립도서관', addr: '서울 은평구 연서로13길' });
  const got = parseSeoul([r(1, '[구산동도서관마을] 예소연 저자와의 만남'), r(2, '김성아 바이올린 독주회'), r(3, '서은혜 작가 [아프리카 미술여행]'), r(4, '북토크', '2026-01-01'), r(5, '구로 어린이영화제')], '2026-12-27');
  assert.deepEqual(got.map(e => [e.id, e.type]), [['seoul-1', 'talk'], ['seoul-5', 'film']]);
  assert.equal(got[0].title, '예소연 저자와의 만남'); assert.equal(got[0].city, '은평구');
  assert.ok(got.every(e => !validate(e).length));
});
test('교보문고: 하루짜리 강연만, 구조가 바뀌면 실패를 알린다', () => {
  const it = (id, period) => `{\\"id\\":\\"1-${id}\\",\\"title\\":\\"보라 \\\\u0026 토크\\",\\"subText\\":\\"저자\\",\\"price\\":22000,\\"pdt\\":{\\"id\\":\\"S${id}\\"},\\"period\\":\\"${period}\\",\\"place\\":\\"광화문 대산홀\\"}`;
  const got = parseKyobo([it(1, '2027.01.03 ~ 2027.01.03'), it(2, '2027.01.03 ~ 2027.01.27'), it(3, '$undefined')].join(','), '2026-12-27');
  assert.equal(got.length, 1); assert.equal(got[0].title, '보라 & 토크'); assert.equal(got[0].region, '서울'); assert.deepEqual(validate(got[0]), []);
  assert.throws(() => parseKyobo('<html></html>', '2026-12-27'));
});
test('실제 데이터가 모두 유효하고, 요일이 맞다', () => {
  for (const f of ['events', 'collected']) for (const e of JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url)))) assert.deepEqual(validate(e), [], e.id);
  assert.equal(fmtRange({ start: '2027-06-16', end: '2027-06-20' }), '6월 16일(수) – 6월 20일(일)');
});

const T = '2026-12-27', ok = (list, n) => { assert.equal(list.length, n); list.forEach(e => assert.deepEqual(validate(e), [], e.id)); return list; };
test('강남·성남, 도쿄 바로가기', () => {
  const all = [ev({ id: 'g', city: '강남구' }), ev({ id: 's', region: '경기', city: '성남' }), ev({ id: 'e', city: '은평구' }), ev({ id: 't', country: '일본', region: null, city: '도쿄' })], now = at('2026-12-27T00:00:00');
  assert.deepEqual(filterEvents(all, { place: 'gangnam-seongnam' }, now).map(e => e.id).sort(), ['g', 's']);
  assert.deepEqual(filterEvents(all, { place: 'tokyo' }, now).map(e => e.id), ['t']);
  assert.equal(status(ev({ booking: { state: 'closed' } }), now).key, 'closed');
});
test('강남구 도서관: 작가 강연만, 접수 기간과 상태까지', () => {
  const li = (id, t, st) => `<p class="title"> <i class="lib"><span>논현<br>문화마루</span></i> <a href="#" onclick="javascript:fnDetail('${id}'); return false;">${t}</a></p><ul><li><span>대상 : 성인</span> <span>접수기간 : 2027.01.02(토) ~ 2027.01.10(일) </span><br/> <span>행사기간 : 2027-01-16(토) (14:00~16:00) </span></li><li class="status x"> <b class="tblBtn">${st}</b></li></ul>`;
  const [a, b] = ok(parseGangnam(li(1, '양선 작가와의 만남 &lt;성&gt;', '접수예정') + li(2, '저자 특강', '대기신청') + li(3, '[동아리] 인문학 회원 모집', '접수하기') + li(4, '두배로데이', '접수중'), T), 2);
  assert.equal(a.title, '양선 작가와의 만남 <성>'); assert.equal(a.venue, '강남구립 논현문화마루도서관'); assert.equal(a.time, '14:00–16:00'); assert.equal(a.audience, '성인');
  assert.equal(status(a, at('2026-12-27T12:00:00')).key, 'soon'); assert.equal(status(b, at('2027-01-03T12:00:00')).key, 'closed');
});
test('도쿄 서점 수집기', () => {
  const [b] = ok(parseBandB('class="article-archive-detail"><a href="https://bookandbeer.com/event/2027_ab/"><span class="detail-span span-strong">2027/01/08 Fri</span><span class="detail-span">中前<br>「日々」</span><p>時間：19:30-21:30</p>リアルタイム配信', T), 1);
  assert.equal(b.time, '19:30–21:30'); assert.equal(b.title, '中前 「日々」');
  const k = (id, t, shop) => `<div class="event-list-item full" data-eventGroup="店舗イベント|StoreEvent" data-eventId="${id}"><p class="title"><a>${t}</a></p><span class="name">${shop}</span><time data-datetime="2027年2月9日"></time><time data-datetime="9:00"></time></div>`;
  const [n] = ok(parseKinokuniya(k(1, '※満席になりました※【9階イベントスペース】芦沢央さんトーク', '新宿本店') + k(2, 'トーク会', '鹿児島店') + k(3, 'カレンダー発売記念トーク', '新宿本店'), T), 1);
  assert.equal(n.title, '芦沢央さんトーク'); assert.equal(n.booking.state, 'closed'); assert.equal(n.time, '09:00');
  const [a] = ok(parseAoyama({ products: [{ id: 5, handle: '2027-1-12', title: '【1/12 (火)】 竹田さん<br>トーク', body_html: '日程 2027年1月12日 (火) 時間 19:00〜20:30 開場', variants: [{ available: false, price: '1650' }] }] }, T), 1);
  assert.equal(a.title, '竹田さん トーク'); assert.equal(a.booking.state, 'closed'); assert.equal(a.price, '1,650엔');
  const t = (d, x) => `<a href="/roppongi/event/shop/58445-105.html"><div class="date"> ${d}</div><div class="title">${x}</div></a>`;
  assert.equal(ok(parseTsutaya(t('2027. 01.17(日)', '【イベント】記念トーク') + t('2027.01.02(土) - 01.20(水)', 'トークフェア'), T, '六本木'), 1)[0].title, '記念トーク');
  assert.equal(ok(parseSanseido('class="news_txt"><div class="date"> 開催日： 2027年01月23日</div><a href="https://jinbocho.books-sanseido.co.jp/events/10829">1/23(土)林家たい平トークイベント</a>[<a rel="tag">神保町本店</a>]', T), 1)[0].title, '林家たい平トークイベント');
  for (const f of [parseBandB, parseKinokuniya, parseTsutaya, parseSanseido]) assert.throws(() => f('<html></html>', T));
});
