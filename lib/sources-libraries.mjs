// 전국 공공도서관 수집기. 도서관마다 누리집은 달라도 상세 화면은 '기간·장소·접수' 항목표라서 한 방식으로 읽는다.
// 목록에서 제목으로 작가 행사를 고르고, 고른 것만 상세 화면을 연다. robots.txt 가 막는 곳은 넣지 않았다.
import { text, need } from './sources-regional.mjs';
import { isDate, addDays } from './core.mjs';
import { isTalk } from './sources-korea.mjs';

// 도서관은 저자 이름 없이 '인문학 특강'이라고만 적기도 해서 함께 고른다. 아이들 체험 수업은 뺀다.
const LECTURE = /인문(학)?\s?(특강|강좌|콘서트|산책|아카데미)|야간\s?인문|명사\s?(특강|초청)|초청\s?특강|교양\s?특강|낭독회|북\s?살롱/, KIDS = /어린이|초등|유아|아동|초\d|\d학년|\d세/;
export const isLecture = s => isTalk(s) || (LECTURE.test(s) && !KIDS.test(s) && !/독서회|동아리|필사|강사\s?모집/.test(s));

const pad = n => String(n).padStart(2, '0');
export const dates = s => [...String(s).matchAll(/(20\d\d)\s?[.\-/년]\s?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})/g)].map(m => `${m[1]}-${pad(m[2])}-${pad(m[3])}`).filter(isDate);
const strip = html => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|select)\b[\s\S]*?<\/\1>/gi, '');
const KEY = {
  when: /^(강좌|행사|교육|수강|운영|학습|강의|프로그램|진행|문화행사)(기간|일시|일자|일정|날짜|일)(및시간)?$|^(일시|일자|일정|기간|날짜|방문일)$/,
  apply: /^(온라인|인터넷)?(접수|신청|모집)(기간|일시|일정|시간)$/,
  time: /^(강좌|행사|교육|수강|운영|학습|강의|진행)?(요일\/)?시간$/,
  place: /^(강좌|행사|교육|수강|운영|학습|강의|프로그램|진행)?(장소|강의실)$/,
  lib: /^(도서관|도서관명|운영기관|교육기관|기관명?|주관도서관|해당도서관|운영도서관|소속도서관)$/,
  who: /^(강사|강사명|강사진|초청작가|작가)$/, target: /^(수강|교육|행사|신청|모집|참여|이용|접수)?대상(자)?$/, title: /^(강좌|행사|프로그램|교육|강의)?(명|제목)$/,
  other: /^(정원|모집인원|모집정원|신청현황|접수현황|접수방법|신청방법|접수상태|상태|문의|문의처|문의전화|전화번호|수강료|참가비|재료비|준비물.*|첨부파일|강의계획서.*|비고|내용|분류|구분|요일|교육요일|담당자|대기인원|대기정원|접수현황|조회수?|등록일|작성일|대기자|교재.*|유의사항|신청자격|나이제한|제한사항|분야|계획서|(신청|접수|대기)\/(모집|정원)|수업료|관심강좌)$/,
};
const labelOf = s => { const k = s.replace(/\(\*\)|\s+/g, ''); return k.length <= 12 ? Object.keys(KEY).find(n => KEY[n].test(k)) : null; };
// 상세 화면을 '항목: 값'으로 풀어낸다. 메뉴에도 '행사일정' 같은 말이 있어서, 날짜 항목은 날짜가 든 첫 값을 쓴다.
export function fields(html) {
  const got = [], lines = strip(html).split(/<[^>]+>/).map(text).filter(Boolean);
  let cur = null;
  for (const line of lines) {
    const m = /^[·•\-*○▶■\s]*([가-힣/()* ]{2,14}?)\s*[:：-]\s*(.*)$/.exec(line), key = labelOf(m ? m[1] : line.replace(/[:：]\s*$/, ''));
    if (key) got.push(cur = { key, value: m?.[2] || '' });
    else if (cur && cur.value.length < 90) cur.value = `${cur.value} ${line}`.trim();
    else cur = null;
  }
  const pick = key => got.find(g => g.key === key && g.value && (!['when', 'apply'].includes(key) || dates(g.value).length))?.value;
  return { ...Object.fromEntries(Object.keys(KEY).map(k => [k, pick(k)])), clocks: got.filter(g => g.key === 'time' || g.key === 'when').map(g => g.value) };
}
const clock = s => { const m = /(\d{1,2}):(\d\d)(?::\d\d)?\s*[~〜–-]\s*(\d{1,2}):(\d\d)/.exec((s || '').replace(/20\d\d[.\-/]\s?\d{1,2}[.\-/]\s?\d{1,2}\.?/g, '')); return m && +m[1] > 5 && +m[1] < 24 && +m[3] < 24 && m[4] !== '59' && +m[3] >= +m[1] ? `${pad(m[1])}:${m[2]}–${pad(m[3])}:${m[4]}` : undefined; };
const tidy = s => s.replace(/[\p{Extended_Pictographic}\uFE0F★☆]/gu, ' ').replace(/\s*(접수|행사)기간.*$/, '').replace(/\s+/g, ' ').trim()
  .replace(/^([가-힣]{1,6} )?[[(]?(접수중|접수마감|접수예정|신청마감|마감|종료|모집)[\])]?\s+(?=\S)/, '').replace(/^[가-힣]{1,6}\s+(?=\[)/, '').replace(/^(어린이|유아|성인|특강|기타|글마루)\s+(?=[「『《<])/, '')
  .replace(/^(\[(문화행사|문화프로그램|문화강좌|문화누리 프로그램|기타|[^\]]*강좌,[^\]]*)\]\s*)+/, '').replace(/^\((종료|마감)\)\s*/, '').replace(/^시립도서관 (?=20\d\d년)/, '').trim();
const short = (s, n) => (s && s.length <= n ? s : undefined);

export function parseDetail(html, site, item, today) {
  const f = fields(html), all = dates(f.when || ''), start = all[0], end = all[1] >= start ? all[1] : start;
  need(start, `상세 화면의 행사 날짜 (${item.url})`);
  if (end < today || end > addDays(start, isTalk(item.title) ? 120 : 31)) return []; // 길게 이어지는 인문 강좌는 뺀다
  const [opens, closes] = dates(f.apply || ''), status = text(/<(?:a|button|span|b|td|p|div)\b[^>]*>\s*(접수\s?중|접수\s?마감|신청\s?마감|접수\s?종료|마감)\s*</.exec(strip(html))?.[1] || '');
  const lib = short(f.lib?.replace(/\s*(홈페이지|바로가기).*$/, ''), 24) || (item.tag && `${site.name.replace(/ 도서관$/, '')} ${item.tag}도서관`), place = short(f.place?.replace(/[★☆]/g, ''), 50);
  const city = site.cities?.find(c => `${lib || ''} ${place || ''} ${item.tag || ''} ${item.title}`.includes(c)) || site.city;
  const spot = !place ? lib || site.name : !/^(지하|본관|별관|[B\d])/.test(place) && /도서관|책방|서점|센터|회관|시청|구청|문화원|카페|공원|박물관/.test(place) ? place : `${lib || site.name} ${place}`;
  const venue = /^(중앙|시립|어린이|서부|동부|남부|북부|여성)[가-힣]{0,3}도서관/.test(spot) ? `${site.city} ${spot}` : spot; // 어느 도시의 '중앙도서관'인지 알 수 있게
  return [{ id: `${site.key}-${item.id}`, type: 'talk', title: tidy(item.title), start, end, time: start === end ? f.clocks.map(clock).find(Boolean) : undefined,
    country: '대한민국', region: site.region, city, venue, people: /^[가-힣]{2,4}( (작가|시인|소설가|교수))?$/.test(f.who || '') ? f.who : undefined, audience: /[가-힣]/.test(f.target || '') ? short(f.target.replace(/^[:\s]+/, ''), 40) : undefined,
    booking: opens || status ? { method: '도서관 누리집 신청', state: /마감|종료/.test(status) ? 'closed' : undefined, opens, closes: closes >= opens && closes <= end ? closes : undefined } : undefined,
    url: item.url, source: item.url, sourceKind: 'official', checked: today, via: site.key }];
}

// 목록에서 [고유번호, 제목, 상세 주소]를 뽑는다. site.link 는 상세 주소 틀({id})이거나, 그대로 따라갈 주소의 모양(정규식)이다.
export function parseList(html, site, base) {
  const out = new Map();
  for (const m of strip(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    const attr = m[1].replaceAll('&amp;', '&'), tag = site.teach && [...m.input.slice(Math.max(0, m.index - 500), m.index).matchAll(/class="ca (?:bg-)?\w+">([가-힣]{2,5})<\/span>/g)].filter(x => site.cities?.includes(x[1])).pop()?.[1], full = /title="([^"]{12,})"/.exec(attr)?.[1], body = text(m[2]);
    let id, url;
    if (site.teach) {
      const k = n => new RegExp(`keyValue${n}="(\\w+)"`, 'i').exec(attr)?.[1], home = k('') || (/^h\d+$/.test(k(6) || '') ? k(6) : /^h\d+$/.test(k(1) || '') ? k(1) : ''), v = /^h\d+$/.test(k(1) || '') ? [k(2), k(3), k(4), k(5)] : [k(1), k(2), k(3), k(5) || k(4)];
      if (!v[2]) continue;
      id = [home, v[2]].filter(Boolean).join('-');
      url = new URL(`detail.do?${new URLSearchParams({ menu_idx: site.teach, ...(home && { homepage_id: home }), group_idx: v[0], category_idx: v[1], teach_idx: v[2], ...(v[3] && { large_category_idx: v[3] }) })}`, base).href;
    } else if (typeof site.link === 'string') {
      const v = /(?:fnDetail|fn_view_page|fn_view|go_view)\(\s*'?(\w+)'?(?:,\s*'?(\w+)'?)?/.exec(attr);
      id = v && (site.pair ? v.slice(1, 3).join('-') : v[1]);
      url = id && new URL(site.link.replace('{a}', v[1]).replace('{b}', v[2]).replace('{id}', id), base).href;
    } else {
      const href = /href=["']([^"']+)["']/.exec(attr)?.[1], hit = href && site.link.exec(href);
      if (!hit) continue;
      id = hit[1]; url = new URL(site.to ? site.to.replace('{id}', id) : href, base).href.replace(/;jsessionid=[^?]*/, '');
    }
    if (!id || body.length < 4) continue;
    const title = body.endsWith('...') && full ? text(full) : body, old = out.get(id);
    if (!old || old.title.length < title.length) out.set(id, { id: id.replace(/[^a-zA-Z0-9-]/g, ''), title: title.slice(0, 160), url, tag });
  }
  return [...out.values()];
}

const P = '{p}';
// ECO 계열 누리집: 목록 lectureList.do, 상세 lectureDetail.do
const eco = (key, name, region, city, path, more = {}) => ({ key, name, region, city, list: `${path}List.do?currentPageNo=${P}`, link: `${path.split('/').pop()}Detail.do?lectureIdx={id}`, ...more });
const GG = ['수원', '성남', '의정부', '안양', '부천', '광명', '평택', '안산', '고양', '과천', '구리', '남양주', '오산', '시흥', '군포', '의왕', '하남', '용인', '파주', '이천', '안성', '김포', '화성', '광주', '양주', '포천', '여주', '연천', '가평', '양평'];
const GB = ['포항', '경주', '김천', '안동', '구미', '영주', '영천', '상주', '문경', '경산', '의성', '청송', '영양', '영덕', '청도', '고령', '성주', '칠곡', '예천', '봉화', '울진', '울릉'];
const GW = ['춘천', '원주', '강릉', '동해', '태백', '속초', '삼척', '홍천', '횡성', '영월', '평창', '정선', '철원', '화천', '양구', '인제', '고성', '양양'];
export const SITES = [
  eco('yongin', '용인시 도서관', '경기', '용인', 'https://lib.yongin.go.kr/intro/menu/10070/program/30027/lecture'),
  eco('pyeongtaek', '평택시 도서관', '경기', '평택', 'https://www.ptlib.go.kr/intro/menu/10025/program/30025/lecture'),
  eco('pocheon', '포천시 도서관', '경기', '포천', 'https://lib.pocheon.go.kr/intro/menu/10047/program/30014/lecture'),
  eco('anyang', '안양시 도서관', '경기', '안양', 'https://lib.anyang.go.kr/intro/menu/10030/program/30015/lecture'),
  eco('goyang', '고양시 도서관', '경기', '고양', 'https://www.goyanglib.or.kr/center/menu/10045/program/30013/lecture', { pages: 6 }),
  eco('paju', '파주시 도서관', '경기', '파주', 'https://lib.paju.go.kr/jalib/menu/10071/program/30015/lecture', { pages: 6 }),
  eco('yangju', '양주시 도서관', '경기', '양주', 'https://www.libyj.go.kr/ojlake/menu/10082/program/30021/lecture', { list: `https://www.libyj.go.kr/ojlake/menu/10082/program/30021/lectureList.do?manageCd=ALL&currentPageNo=${P}` }),
  eco('yeoju', '여주시 도서관', '경기', '여주', 'https://www.yjlib.go.kr/web/menu/10071/program/30020/lecture'),
  { key: 'icheon', name: '이천시 도서관', region: '경기', city: '이천', list: `https://www.icheonlib.go.kr/education/list?page=${P}`, link: /\/education\/detail\?lecture_id=(\d+)/ },
  { key: 'bucheon', name: '부천시 도서관', region: '경기', city: '부천', list: `https://www.bcl.go.kr/site/reservation/lecture/lectureList?menuid=019003001001002&submode=lecture&currentpage=${P}`, link: /lectureDetail\?.*lectureid=(\d+)/, to: 'lectureDetail?menuid=019003001001002&submode=lecture&reserveprogramid=L&reservegroupid=17&lectureid={id}' },
  { key: 'dongducheon', name: '동두천시 도서관', region: '경기', city: '동두천', list: `https://lib.ddc.go.kr/ddclib/selectLectureWebList.do?key=953&pageIndex=${P}`, link: /viewLectureWebView\.do\?.*lectureNo=(\d+)/ },
  { key: 'gyeonggiedu', name: '경기도교육청 도서관', region: '경기', city: '경기', cities: GG, list: `https://lib.goe.go.kr/lib/module/teach/indexAll.do?menu_idx=32&search_large_code_list=13,24,15,17,18,20,6,54,55,56,57&viewPage=${P}`, teach: 32 },
  { key: 'gyeonggiedu', name: '경기도교육청 도서관', region: '경기', city: '경기', cities: GG, list: `https://lib.goe.go.kr/lib/module/teach/indexAll.do?menu_idx=29&search_large_code_list=10,11,12,23,14,16,19,21,5,22,1,2,3,4,27,28,25,26,50&viewPage=${P}`, teach: 29 },
  { key: 'uijeongbu', name: '의정부 정보도서관', region: '경기', city: '의정부', list: `https://www.uilib.go.kr/information/module/teach/index.do?menu_idx=24&viewPage=${P}`, link: /module\/teach\/detail\.do\?.*teach_idx=(\d+)/, teach: 24 },
  { key: 'michuhol', name: '인천 미추홀·수봉·영종·율목도서관', region: '인천', city: '인천', list: `https://www.imla.kr/fo/int/bbs.do?bbsId=3&menuNo=160&pageIndex=${P}`, link: /bbsView\.do\?bbsId=3&menuNo=160&postId=(\d+)/ },
  { key: 'michuhol', name: '인천 미추홀·수봉·영종·율목도서관', region: '인천', city: '인천', list: `https://www.imla.kr/fo/int/bbs.do?bbsId=4&menuNo=161&pageIndex=${P}`, link: /bbsView\.do\?bbsId=4&menuNo=161&postId=(\d+)/ },
  { key: 'wonju', name: '원주시 도서관', region: '강원', city: '원주', list: `https://lib.wonju.go.kr/portal/menu/563/lecture-event/list/progress?page=${P}`, link: /\/lecture-event\/(\d+)$/ },
  { key: 'gangwonedu', name: '강원특별자치도교육청 도서관', region: '강원', city: '강원', cities: GW, list: `https://lib.gwe.go.kr/portal/menu/1506/lecture-event/list/all?categoryCode=R&page=${P}`, link: /\/lecture-event\/(\d+)$/ },
  { key: 'sejong', name: '세종시립도서관', region: '세종', city: '세종', list: `https://lib.sejong.go.kr/main/edusat/list.do?sh_ct_idx2=54&page=${P}`, link: /view\.do\?edu_idx=(\d+)/, to: 'view.do?edu_idx={id}' },
  { key: 'chuncheon', name: '춘천시립도서관', region: '강원', city: '춘천', list: `https://library.chuncheon.go.kr/book-event/event-application/list/?pageIndex=${P}`, link: '/book-event/event-application/view/?eventId={id}' },
  eco('yuseong', '대전 유성구 도서관', '대전', '유성구', 'https://lib.yuseong.go.kr/web/menu/10095/program/30010/lecture'),
  { key: 'cheonan', name: '천안시 도서관', region: '충남', city: '천안', list: `https://www.cheonan.go.kr/prog/libLctr/lib/sub02_01/list.do?pageIndex=${P}`, link: /\/prog\/libLctr\/lib\/sub02_01\/view\.do\?.*?(?:No|Sn|Id|Cd|idx)=(\w+)/i },
  { key: 'chungbukedu', name: '충북교육도서관', region: '충북', city: '청주', list: `https://www.cbelib.go.kr/edu/ComtneduprgList.do?menuId=MNU_0000000000001624&pageIndex=${P}`, link: /selectComtneduprg\.do.*?prgId=EDUPRG_0*(\d+)/ },
  eco('gunsan', '군산시 도서관', '전북', '군산', 'https://lib.gunsan.go.kr/web/menu/10042/program/30019/lecture'),
  { key: 'jeongeup', name: '정읍시 도서관', region: '전북', city: '정읍', list: `https://lib.jeongeup.go.kr/main/eduReq.do?PID=0701&page=${P}`, link: /eduReq\.do\?PID=0701&action=View&idx=(\d+)/, to: 'eduReq.do?PID=0701&action=View&idx={id}' },
  { key: 'jeonbukedu', name: '전북교육문화회관', region: '전북', city: '전주', list: `https://lib.jbe.go.kr/jec/module/teach/index.do?menu_idx=60&searchCate1=16&viewPage=${P}`, teach: 60 },
  { key: 'gwangjunam', name: '광주 남구 도서관', region: '광주', city: '남구', list: `https://lib.namgu.gwangju.kr/main/clturReq/${P}`, link: /\/main\/clturReq\/\d+\/read\/(\d+)/ },
  { key: 'yeosu', name: '여수시립도서관', region: '전남', city: '여수', list: `https://yslib.yeosu.go.kr/front/index.php?g_page=culture&m_page=culture01&page=${P}`, link: /act=lecture_view&lgCode=\d+&leCode=(\d+)/, pages: 2 },
  { key: 'andong', name: '안동시립도서관', region: '경북', city: '안동', list: `https://lib.andong.go.kr/andonglibrary/module/teach/index.do?menu_idx=368&searchCate1=23&viewPage=${P}`, teach: 368 },
  { key: 'gyeongbukedu', name: '경상북도교육청 도서관', region: '경북', city: '경북', cities: GB, list: `https://www.gbelib.kr/gbelib/module/teach/index.do?menu_idx=123&searchCate1=18&viewPage=${P}`, teach: 123, pages: 6 },
  { key: 'yeongju', name: '영주시립도서관', region: '경북', city: '영주', list: `https://lib.yeongju.go.kr/?page_id=culture_02&cate=1&page=${P}`, link: /page_id=culture_02&mode=view&code=(\d+)/, to: '/?page_id=culture_02&mode=view&code={id}&cate=1' },
  { key: 'jinju', name: '진주시립도서관', region: '경남', city: '진주', list: `https://lib.jinju.go.kr/front/index.php?g_page=event&m_page=event02&page=${P}`, link: /act=lecture_view&lgCode=\d+&leCode=(\d+)/ },
  { key: 'sacheon', name: '사천시 도서관', region: '경남', city: '사천', list: `https://lib.sacheon.go.kr/intro/program/list.do?idx=103020100&pageIndex=${P}`, link: 'detail.do?idx=103020100&programIdx={id}' },
  { key: 'gimhae', name: '김해시 도서관', region: '경남', city: '김해', list: `https://lib.gimhae.go.kr/00289/00294/00894.web?cpage=${P}`, link: /amode=view.*?cssno=(\d+)/ },
  { key: 'saha', name: '부산 사하구 도서관', region: '부산', city: '사하구', list: `https://www.saha.go.kr/reserve/lectureLib/list.do?mId=0500000000&page=${P}`, link: '/reserve/lectureLib/view.do?mId=0500000000&seq={id}' },
  { key: 'gijang', name: '부산 기장군 도서관', region: '부산', city: '기장군', list: `https://library.gijang.go.kr/portal/edu/portal/lecture.do?mId=1101000000&page=${P}`, link: '/portal/edu/{a}/view.do?mId=1101000000&idx={b}', pair: true },
  // 서울은 서울문화포털에 올라오지 않는 행사까지 보려고 함께 읽는다. 겹치는 것은 collect 에서 하나로 합친다.
  { key: 'seoullib', name: '서울도서관', region: '서울', city: '중구', list: `https://lib.seoul.go.kr/lecture/applyList?page=${P}`, link: /\/lecture\/applyDetail\/(\d+)/, pages: 2 },
  { key: 'gangbuk', name: '강북문화정보도서관', region: '서울', city: '강북구', list: `https://www.gblib.or.kr/gangbuk/event/list.do?pageIndex=${P}`, link: 'view.do?em_idx={id}' },
  { key: 'gangdong', name: '강동구립도서관', region: '서울', city: '강동구', list: 'https://www.gdlibrary.or.kr/portal/menu/18/tmpr/lctr-evnt/itbookin', link: /\/lctr-evnt\/itbookin\/(\d+)/, pages: 1 },
  { key: 'gangdong', name: '강동구립도서관', region: '서울', city: '강동구', list: `https://www.gdlibrary.or.kr/portal/menu/46/tmpr/lctr-evnt/reading?page=${P}`, link: /\/lctr-evnt\/reading\/(\d+)/ },
  eco('yeongdeungpo', '영등포구립도서관', '서울', '영등포구', 'https://www.ydplib.or.kr/intro/menu/10020/program/30012/lecture'),
  eco('eunpyeong', '은평구립도서관', '서울', '은평구', 'https://www.eplib.or.kr/intro/menu/10122/program/30028/eventLecture'),
  eco('gwangjin', '광진정보도서관', '서울', '광진구', 'https://www.gwangjinlib.seoul.kr/gjinfo/menu/10111/program/30026/lecture'),
  eco('seodaemun', '서대문구립도서관', '서울', '서대문구', 'https://lib.sdm.or.kr/sdmlib/menu/10091/program/30025/event', { link: 'eventDetail.do?eventIdx={id}' }),
  eco('songpa', '송파구립도서관', '서울', '송파구', 'https://www.splib.or.kr/intro/menu/10052/program/30014/event', { link: 'eventDetail.do?eventIdx={id}' }),
  { key: 'mapo', name: '마포중앙도서관', region: '서울', city: '마포구', list: `https://mplib.mapo.go.kr/mcl/MENU1069/PGM3021/lectureList.do?currentPageNo=${P}`, link: 'lectureDetail.do?lectureId={id}' },
  { key: 'seongdong', name: '성동구립도서관', region: '서울', city: '성동구', list: `https://www.sdlib.or.kr/main/edusat/list.do?sh_ct_idx=4&page=${P}`, link: /view\.do\?edu_idx=(\d+)/, to: 'view.do?edu_idx={id}' },
];

const rest = () => new Promise(r => setTimeout(r, 250));
export async function collectSite(site, today, get, log = () => {}) {
  const all = new Map(); let seen = 0;
  for (let p = 1; p <= (site.pages || 4); p++) {
    if (p > 1 && !site.list.includes(P)) break;
    if (p > 1) await rest();
    const url = site.list.replace(P, p), rows = parseList(await get(url), site, url), before = all.size;
    if (p === 1) need(rows.length, `${site.name} 목록`);
    seen += rows.length; rows.forEach(r => all.set(r.id, r));
    if (all.size === before) break;
  }
  const picked = [...all.values()].filter(r => isLecture(r.title)).slice(0, 25), out = []; let bad = 0;
  for (const item of picked) { // 한 도서관에는 차례로 하나씩만 요청한다
    await rest();
    try { out.push(...parseDetail(await get(item.url), site, item, today)); } catch (e) { bad++; log(`  ${site.name}: ${e.message}`); }
  }
  if (picked.length && bad === picked.length) throw new Error(`${site.name}: 상세 화면을 읽지 못했어요`);
  log(`  ${site.name}: 목록 ${all.size}, 작가 행사 ${picked.length}, 앞으로 ${out.length}`);
  return out;
}

// 도서관마다 따로 성공과 실패를 센다. 같은 도서관이 목록을 둘로 나눠 두었으면 합친다.
export const LIBRARIES = Object.fromEntries([...new Set(SITES.map(s => s.key))].map(key => {
  const mine = SITES.filter(s => s.key === key);
  return [key, [mine[0].name, async (today, get) => { const out = []; for (const s of mine) out.push(...await collectSite(s, today, get)); return out; }]];
}));
