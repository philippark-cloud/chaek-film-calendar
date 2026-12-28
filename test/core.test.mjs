import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { status, overlaps, nearby, filterEvents, toICS, validate, inPlace, esc, safeUrl, todayKST, fmtRange, dedupe, sameEvent } from '../lib/core.mjs';
import { parseSeoul, parseKyobo } from '../lib/sources.mjs';
import { parseGangnam, parseBandB, parseKinokuniya, parseAoyama, parseTsutaya, parseSanseido } from '../lib/sources-regional.mjs';
import { parseBusanLib, parseDureraum, parseCalendar, parseUlsanLinks, parseUlsanDetail, parseJeonju, parseReadin, isTalk } from '../lib/sources-korea.mjs';
import { parseList, parseDetail, isLecture, SITES } from '../lib/sources-libraries.mjs';
import { parseInabooks, parseJinbu, parseEventus, parseRuntreeDetail } from '../lib/sources-bookshops.mjs';
import { SOURCES } from '../lib/sources.mjs';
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
test('부산 바로가기는 부산 일정만 모은다', () => {
  assert.deepEqual(filterEvents([ev({ id: 'b', region: '부산', city: '해운대구' }), ev({ id: 's' })], { place: '부산' }, at('2026-12-27T00:00:00')).map(e => e.id), ['b']);
});
test('부산도서관·영화의전당·구립 달력', () => {
  const tr = (id, t, st, d = '2027-01-09') => `<tr class="status_0"><td data-th="분류"><span>독서문화행사</span></td><td data-th="제목"><a class="detail-btn" data-keyValue1="h31" data-keyValue2="11" data-keyValue3="1" data-keyValue4="${id}" data-keyValue5="16">${t}</a><dd class="con">장소 : 모들락극장</dd><dd class="con">대상 : 시민</dd></td><td data-th="행사기간">${d} <span>( 토 ) 14:00 ~ 16:00</span></td><td data-th="접수기간">2026-12-28&nbsp;10:00 ~ 2027-01-05</td><td data-th="접수상태"><span>${st}</span></td></tr>`;
  const [a, b] = parseBusanLib('<input name="teach_idx"/>' + tr(1, '✨[마감]김애란 작가 북콘서트 <집 나간 독서력>', '신청대기') + tr(2, '정보라 북토크', '대기자신청') + tr(3, '지난 북토크', '수강종료', '2026-12-01'), T);
  assert.equal(a.title, '김애란 작가 북콘서트 <집 나간 독서력>'); assert.equal(a.time, '14:00–16:00'); assert.equal(a.venue, '부산도서관 모들락극장'); assert.deepEqual(validate(a), []);
  assert.equal(status(a, at('2026-12-27T12:00:00')).key, 'soon'); assert.equal(status(b, at('2026-12-29T12:00:00')).key, 'closed');
  assert.throws(() => parseBusanLib('<html>점검 중</html>', T));
  const li = (c, t, d) => `<li class="poster"></li><li class="title"><a href="progMovList.do?rbsIdx=61&progCode=${c}" title="">${t}</a><ul><li>${d}</li><li>일반 7,000원 / 우대 4,000원</li></ul></li>`;
  const [f] = ok(parseDureraum('<div class="list_prm">' + li(9, '[시네마테크] 영국식 로맨스', '2026-12-29&nbsp;~&nbsp;2027-01-24') + li(8, '2027 인디스데이', '2027-01-01&nbsp;~&nbsp;2027-12-31'), T), 1);
  assert.equal(f.title, '영국식 로맨스'); assert.equal(f.type, 'film'); assert.equal(f.price, '일반 7,000원');
  const cal = "function initText(){} <a href=\"javascript:initText('BBS_1','2027-01-10','2027-01-10','시간: 10:30~12:00/장소 : 강당','77','','','[재송] 신민재 작가와의 만남');\"> <a href=\"javascript:initText('BBS_1','2027-01-11','2027-01-11','x','78','','','글놀이터 독서회');\">";
  const [c] = ok(parseCalendar(cal, T, 'haeundae'), 1); assert.equal(c.venue, '강당'); assert.equal(c.time, '10:30–12:00'); assert.match(c.url, /dataSid=77$/);
});
test('울산·전주·독서IN', () => {
  const link = id => `<a href="/lib/clib/unit/lecture/view.do?mId=001&lecId=LEC_00${id}">정정화 지역작가 초청 특강 신청기간 2026-12-15 ~ 2026-12-20</a>`;
  const [[id, url]] = parseUlsanLinks(link(730), T); assert.equal(id, 's730');
  const [u] = ok(parseUlsanDetail('<b>접수마감</b> [울산도서관]정정화 특강 <dt>일시</dt> 2027-01-22 ~ 2027-01-22 장소 열람실 대상 성인 접수기간 2026-12-15 10:00 ~ 2026-12-20 18:00', T, id, url), 1);
  assert.equal(u.venue, '울산도서관 열람실'); assert.equal(u.booking.closes, '2026-12-20');
  const tr = (n, t, who, st) => `<tr><td class="title"><span><!-- x --><img alt=""></span></td><td class="title">${t}</td><td>2027-01-08<br>~2027-01-08</td><td>${who}</td><td>(1/30)</td><td>2026-12-23<br>~2027-01-09</td><td><span>${st}</span><a href="?reUniqId=RE${n}">상세</a></td></tr>`;
  const [j] = ok(parseJeonju('<div class="lib_program_list">' + tr(1, '[꽃심] 전주시 도서관 지식플랫폼 정통과 디지털의 융합 : 행복은 왜?', '일반시민', '접수중') + tr(2, '[서신] 작가와의 만남', '초등 3학년', '접수중') + tr(3, '[삼천] 독서토론반', '시민', '접수중'), T), 1);
  assert.equal(j.title, '행복은 왜?'); assert.equal(j.venue, '전주시립 꽃심도서관'); assert.equal(j.booking.closes, '2027-01-08');
  const ri = (n, t) => `<td class="subject"><a onclick="fnDetail('${n}');"><span>기타</span>${t}</a></td> <td><p>남목도서관</p></td><td>27.01.19~27.01.19</td>`;
  const [r] = ok(parseReadin('calendarIdx' + ri(5, '[경남] 저자 북토크') + ri(6, '[서울] 저자 북토크') + ri(7, '[부산] 체스교실'), T), 1);
  assert.equal(r.region, '경남'); assert.equal(isTalk('그림책 작가와 떠나는 여행'), false);
});

test('전국 도서관: 목록에서 작가 행사를 고르고 상세 항목표를 읽는다', () => {
  const site = { key: 'x', name: '양주시 도서관', region: '경기', city: '양주', link: 'lectureDetail.do?lectureIdx={id}' };
  const list = parseList(`<a href="#" onclick="javascript:fnDetail('7'); return false;">희망 [서점에서 만나는 작가] 이한별 작가의 「읽을 마음」</a><a onclick="fnDetail('8')">종이접기 교실</a>`, site, 'https://a.kr/intro/lectureList.do?p=1');
  assert.deepEqual(list.map(x => x.url), ['https://a.kr/intro/lectureDetail.do?lectureIdx=7', 'https://a.kr/intro/lectureDetail.do?lectureIdx=8']);
  const picked = list.filter(x => isLecture(x.title)); assert.equal(picked.length, 1);
  const html = d => `<li><a>행사일정</a></li><li>이달의 책</li><table><tr><th>대 상</th><td>시민 : 20명</td></tr><tr><th><strong>강의기간(*)</strong></th><td><span>${d}(화)</span></td></tr><tr><th>강좌시간</th><td>화 14:00 ~16:00</td></tr><tr><th>장소</th><td>책방소풍</td></tr><tr><th>접수기간</th><td>2026. 12. 21. 09:00 ~ 2027. 1. 24. 18:00</td></tr></table>`;
  const [e] = ok(parseDetail(html('2027.01.26'), site, picked[0], T), 1);
  assert.equal(e.title, '[서점에서 만나는 작가] 이한별 작가의 「읽을 마음」'); assert.equal(e.start, '2027-01-26'); assert.equal(e.time, '14:00–16:00'); assert.equal(e.venue, '책방소풍');
  assert.deepEqual([e.booking.opens, e.booking.closes], ['2026-12-21', '2027-01-24']);
  assert.deepEqual(parseDetail(html('2026.11.26'), site, picked[0], T), []); assert.throws(() => parseDetail('<html>점검 중</html>', site, picked[0], T));
  assert.ok(isLecture('인문학 특강: 조선의 왕')); assert.ok(!isLecture('초등 인문학 특강')); assert.ok(!isLecture('시집 필사 인문학 산책'));
  assert.equal(filterEvents([e], { place: 'bookshop' }, at('2026-12-27T00:00:00')).length, 1);
  assert.equal(new Set(Object.keys(SOURCES)).size, Object.keys(SOURCES).length); assert.ok(SITES.every(s => s.list.startsWith('http') && SOURCES[s.key]?.[0] === SITES.find(x => x.key === s.key).name));
});
test('동네책방: 최인아책방은 해를 넘겨도 날짜가 맞고 지난 행사는 뺀다', () => {
  const a = (id, t) => `<a href="/product/x/${id}/category/24/display/3/"><img src="a.jpg" alt="${t}"></a>`;
  const got = ok(parseInabooks(a(261, '스페셜 북토크_박병철 작가와 함께 | 12월 29일') + a(265, '오십, 살 집을 생각하다 | 1월 6일') + a(260, '피아니스트 | 12월 16일') + a(72, '나민애 저자 | 1월 10일'.replace('1월 10일', '11월 5일')), T), 2);
  assert.deepEqual(got.map(e => [e.start, e.title]), [['2027-01-06', '『오십, 살 집을 생각하다』 북토크'], ['2026-12-29', '스페셜 북토크: 박병철 작가와 함께']]);
  const j = (id, t, k, d) => `<li><a href="/events/${id}">${t}</a> — ${k}, ${d}</li>`;
  assert.equal(ok(parseJinbu(j('event_1', '해외문학 강독회', '진부낭독회', '2027년 1월 14일(목)') + j('b2', '책 모임', '독서모임', '2027년 1월 15일(금)') + j('c3', '북토크', '북토크', '2026년 11월 5일(목)'), T), 1)[0].start, '2027-01-14');
  const x = (o = {}) => Object.fromEntries(Object.entries({ id: 5, subdomain: 'shop', title: '김하나 작가 북토크', start_date: '2027-01-09T10:00:00Z', close_date: '2027-01-09T12:00:00Z', area_detail: '제주특별자치도 제주시', app_title: '소리책방', ...o }).map(([k, raw]) => [k, { raw }]));
  const [e] = ok(parseEventus([x(), x({ id: 6, area_detail: '온라인' }), x({ id: 7, title: '힐링콘서트 무료 강연' }), x({ id: 8, close_date: '2027-03-31T12:00:00Z' })], T), 1);
  assert.deepEqual([e.region, e.city, e.time, e.url], ['제주', '제주', '19:00–21:00', 'https://event-us.kr/shop/event/5']);
});
test('겹치는 행사는 하나로, 다른 행사는 그대로', () => {
  const a = ev({ id: '1', region: '경기', city: '포천', title: '나태주 시인 초청 인문학 특강' }), b = ev({ id: '2', region: '경기', city: '포천', title: '[인문학 특강] 나태주 시인과의 만남 -시가 건네는 위로', via: 'pocheon' });
  assert.deepEqual(dedupe([a, b]).map(e => e.id), ['1']);
  assert.ok(!sameEvent(a, { ...b, start: '2027-01-13' })); assert.ok(!sameEvent(a, { ...b, title: '김하나 작가 북토크' })); assert.ok(!sameEvent(a, { ...b, city: '용인' }));
  assert.ok(!sameEvent(ev({ time: '10:00' }), ev({ time: '14:00' })));
});
test('한국과 일본 일정만 받는다', () => { assert.ok(validate(ev({ country: '프랑스' })).includes('country')); assert.ok(!validate(ev({ country: '일본' })).includes('country')); });

test('런트리: 요일로 연도를 가려 지난 행사는 빼고 앞으로 열릴 것만 남긴다', () => {
  const page = b => `<div id="prdDetail" class="d"><p>${b}</p></div><h3>REVIEW</h3> LIST 1월 9일 (토)`;
  const film = page('월간 영화 4월 2일 (목) &lt;파반느&gt; PM 7:30 - 9:30 (영화 감상) 5월 7일 (목) &lt;애프터 썬&gt; PM 7:30 6월 4일 &lt;존 오브 인터레스트&gt; PM 7:30');
  const got = parseRuntreeDetail(film, 300, '', '2026-05-01');
  assert.deepEqual(got.map(e => [e.type, e.title, e.start, e.time]), [['film', '런트리 월간 영화: 애프터 썬', '2026-05-07', '19:30'], ['film', '런트리 월간 영화: 존 오브 인터레스트', '2026-06-04', '19:30']]);
  got.forEach(e => assert.deepEqual(validate(e), []));
  assert.equal(inPlace(got[0], 'bookshop') && inPlace(got[0], 'gangnam-seongnam'), true);
  assert.equal(parseRuntreeDetail(film, 300, '', '2026-12-28').length, 0);
  assert.equal(parseRuntreeDetail(page('&lt;로봇&gt; 북토크 1월 9일 (토) 오전 11시'), 1, '작가 북토크', '2026-12-28')[0].start, '2027-01-09');
  assert.equal(parseRuntreeDetail(page('북토크 1월 9일 오전 11시'), 1, '작가 북토크', '2026-12-28').length, 0);
});
