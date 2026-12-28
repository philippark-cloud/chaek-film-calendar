import { EVENTS, BUILT } from './data.js';
import { TYPES, AREAS, esc, safeUrl, filterEvents, status, monthOf, isDomestic, overlaps, byDate, toICS, todayKST, addDays, fmtDay, sortKey } from './lib/core.mjs';
import { row } from './lib/view.mjs';
import { state, has, toggle, addCustom, download } from './store.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const VIEWS = { list: '목록', cal: '달력', year: '한 해' };
const p = new URLSearchParams(location.search);
const pick = (k, ok) => (ok.includes(p.get(k)) ? p.get(k) : '');
const f = { type: pick('type', Object.keys(TYPES)), scope: pick('scope', ['kr', 'jp']), place: p.get('place') || '', quick: pick('quick', ['open', 'closing', 'near']), q: p.get('q') || '', view: pick('view', Object.keys(VIEWS)) || 'list' };
let calMonth = todayKST().slice(0, 7);

const seg = (el, items, cur, key) => { el.innerHTML = items.map(([v, l]) => `<button type="button" data-set="${key}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join(''); };
const monthLabel = m => `${+m.slice(0, 4)}년 ${+m.slice(5)}월`;
const shift = (m, n) => { const d = new Date(`${m}-01`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const placeKey = e => (isDomestic(e) ? e.region : e.country);

function listView(ev) {
  const g = Map.groupBy ? Map.groupBy(ev, monthOf) : ev.reduce((m, e) => m.set(monthOf(e), [...(m.get(monthOf(e)) || []), e]), new Map());
  return [...g].map(([m, es]) => `<section class="month"><h2>${monthLabel(m)} <span>${es.length}</span></h2><ul class="rows">${es.map(e => row(e, { on: has(e.id) })).join('')}</ul></section>`).join('');
}
function calView(ev) {
  const first = `${calMonth}-01`, start = addDays(first, -new Date(first).getUTCDay()), today = todayKST();
  const weeks = Math.ceil((new Date(first).getUTCDay() + new Date(Date.UTC(+calMonth.slice(0, 4), +calMonth.slice(5), 0)).getUTCDate()) / 7);
  const on = d => ev.filter(e => e.start && (e.days ? e.days.includes(d) : e.start <= d && d <= (e.end || e.start)));
  const tba = ev.filter(e => !e.start && e.expect === calMonth);
  return `<div class="calbar"><button class="btn" type="button" data-cal="-1" aria-label="이전 달">‹</button><h2>${monthLabel(calMonth)}</h2><button class="btn" type="button" data-cal="1" aria-label="다음 달">›</button></div>
<div class="calwrap"><div class="cal">${[...'일월화수목금토'].map(w => `<b>${w}</b>`).join('')}${Array.from({ length: weeks * 7 }, (_, i) => {
    const d = addDays(start, i), es = on(d);
    return `<div class="day${d.startsWith(calMonth) ? '' : ' out'}${d === today ? ' today' : ''}"><span>${+d.slice(8)}</span>${es.map(e => `<a class="${e.type}" href="e/${esc(e.id)}/" title="${esc(e.title)}">${esc(e.title)}</a>`).join('')}</div>`;
  }).join('')}</div></div>${tba.length ? `<h3>${+calMonth.slice(5)}월 예상, 날짜 미발표</h3><ul class="rows">${tba.map(e => row(e, { on: has(e.id) })).join('')}</ul>` : ''}`;
}
function yearView(ev) {
  const from = todayKST().slice(0, 7), months = Array.from({ length: 13 }, (_, i) => shift(from, i));
  const t0 = Date.parse(`${from}-01`), span = Date.parse(`${shift(from, 13)}-01`) - t0, W = 1820;
  const x = d => (Date.parse(d) - t0) / span * W;
  const lane = (label, cls, es) => {
    const ends = [];
    const bars = es.map(e => {
      const s = e.start || `${e.expect}-01`, en = e.start ? addDays(e.end || e.start, 1) : `${shift(e.expect, 1)}-01`;
      const a = Math.max(0, x(s)), b = Math.min(W, x(en)); if (a >= W || b <= 0) return '';
      const text = e.title.replace(/^제\d+회 /, ''), w = Math.max(5, b - a), right = a + w + 8 + text.length * 12.5;
      const flip = right > W; const l = flip ? a - 8 - text.length * 12.5 : a, r = flip ? a + w + 12 : right + 12;
      let k = ends.findIndex(v => v <= l); if (k < 0) k = ends.length; ends[k] = r;
      return `<a class="bar ${cls}${e.start ? '' : ' tba'}${flip ? ' flip' : ''}" style="left:${a.toFixed(1)}px;top:${k * 26}px;--w:${w.toFixed(1)}px" href="e/${esc(e.id)}/"><i></i>${esc(text)}</a>`;
    }).join('');
    return es.length ? `<h3>${label}</h3><div class="lane" style="height:${ends.length * 26 + 6}px">${bars}</div>` : '';
  };
  return `<p class="sub">옆으로 밀어서 보세요. 빗금은 날짜가 발표되지 않은 예상 시기예요.</p><div class="yearwrap" tabindex="0" aria-label="한 해 일정"><div class="year" style="width:${W}px"><div class="months">${months.map((m, i) => `<span style="left:${x(`${m}-01`).toFixed(1)}px">${i === 0 || m.endsWith('-01') ? monthLabel(m) : `${+m.slice(5)}월`}</span>`).join('')}</div>${lane('영화제·기획전', 'film', ev.filter(e => e.type === 'film'))}${lane('강연·북토크', 'talk', ev.filter(e => e.type === 'talk'))}${lane('도서전·문학축제', 'book', ev.filter(e => e.type === 'book'))}</div></div>`;
}

function render() {
  const ev = filterEvents(EVENTS, f);
  seg($('#types'), [['', '전체'], ...Object.entries(TYPES)], f.type, 'type');
  seg($('#scopes'), [['', '전체'], ['kr', '한국'], ['jp', '일본']], f.scope, 'scope');
  seg($('#views'), Object.entries(VIEWS), f.view, 'view');
  $$('[data-quick]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.quick === f.quick); b.querySelector('b').textContent = filterEvents(EVENTS, { ...f, quick: b.dataset.quick }).length; });
  const cnt = new Map(); filterEvents(EVENTS, { ...f, place: '' }).forEach(e => { const k = placeKey(e); if (k && !Object.hasOwn(AREAS, k)) cnt.set(k, (cnt.get(k) || 0) + 1); });
  if (f.place && !Object.hasOwn(AREAS, f.place) && !cnt.has(f.place)) cnt.set(f.place, 0);
  $('#places').innerHTML = Object.entries(AREAS).filter(([k]) => k === f.place || !f.scope || (f.scope === 'jp') === (k === 'tokyo')).map(([k, [l]]) => `<button type="button" class="area" data-set="place" data-v="${k}" aria-pressed="${k === f.place}">${l} <b>${filterEvents(EVENTS, { ...f, place: k }).length}</b></button>`).join('') + [...cnt].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).map(([k, n]) => `<button type="button" data-set="place" data-v="${esc(k)}" aria-pressed="${k === f.place}">${esc(k)} <b>${n}</b></button>`).join('');
  $('#count').textContent = `${ev.length}개 일정`;
  $('#shopHint').hidden = f.place !== 'bookshop';
  $('#out').innerHTML = !ev.length ? `<div class="empty"><p>조건에 맞는 일정이 없어요.</p><button class="btn" type="button" id="reset">조건 모두 지우기</button></div>` : { list: listView, cal: calView, year: yearView }[f.view](ev);
  const u = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === 'view' && v === 'list')));
  history.replaceState(null, '', `${location.pathname}${u.size ? `?${u}` : ''}${location.hash}`);
}

const mine = () => [...EVENTS.filter(e => state.stars.includes(e.id)), ...state.custom].sort(byDate);
function renderMine() {
  const all = mine(), now = all.filter(e => status(e).key !== 'ended'), past = all.filter(e => status(e).key === 'ended');
  $('#mineN').textContent = now.length;
  $('#icsBtn').disabled = !now.some(e => e.start);
  const out = e => {
    const clash = now.filter(o => o.id !== e.id && overlaps(e, o));
    const dl = e.custom && e.booking?.closes ? `<p>신청 마감 ${fmtDay(e.booking.closes)}</p>` : '';
    return row(e, { on: true, extra: `${dl}${e.custom && safeUrl(e.url) ? `<p><a href="${esc(e.url)}" target="_blank" rel="noopener">안내 보기</a></p>` : ''}${clash.length ? `<p class="clash">날짜가 겹쳐요: ${clash.map(o => esc(o.title)).join(', ')}</p>` : ''}` });
  };
  $('#mineOut').innerHTML = (now.length ? `<ul class="rows">${now.map(out).join('')}</ul>` : `<div class="empty"><p>아직 담은 일정이 없어요.<br>목록에서 책갈피를 누르거나, SNS에서 본 북토크를 직접 추가해 보세요.</p><a class="btn" href="#all">일정 둘러보기</a></div>`)
    + (past.length ? `<h2>다녀온 때</h2><ul class="rows past">${past.map(e => row(e, { on: true })).join('')}</ul>` : '');
}
function route() {
  const m = location.hash === '#mine';
  $('#viewAll').hidden = m; $('#viewMine').hidden = !m;
  $$('[data-nav]').forEach(a => a.toggleAttribute('aria-current', (a.dataset.nav === 'mine') === m));
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.star) return toggle(b.dataset.star);
  if (b.dataset.quick) f.quick = f.quick === b.dataset.quick ? '' : b.dataset.quick;
  else if (b.dataset.set) {
    const { set: k, v } = b.dataset;
    f[k] = k === 'place' && f.place === v ? '' : v;
    if (k === 'scope') f.place = '';
  } else if (b.dataset.cal) calMonth = shift(calMonth, +b.dataset.cal);
  else if (b.id === 'reset') { Object.assign(f, { type: '', scope: '', place: '', quick: '', q: '' }); $('#q').value = ''; }
  else return;
  const sel = ['quick', 'cal'].filter(k => b.dataset[k]).map(k => `[data-${k}="${b.dataset[k]}"]`)[0] || (b.dataset.set && `[data-set="${b.dataset.set}"][data-v="${CSS.escape(b.dataset.v)}"]`);
  render(); if (sel) $(sel)?.focus({ preventScroll: true });
});
$('#q').value = f.q;
$('#q').addEventListener('input', e => { f.q = e.target.value; render(); });

const dlg = $('#dlg'), form = $('#form');
form.type.innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${k === 'talk' ? ' selected' : ''}>${v}</option>`).join('');
$('#addBtn').onclick = () => { $('#formErr').textContent = ''; dlg.showModal(); };
$('#cancel').onclick = () => dlg.close();
form.addEventListener('submit', ev => {
  ev.preventDefault();
  const v = Object.fromEntries([...new FormData(form)].map(([k, x]) => [k, x.trim()])), fail = m => { $('#formErr').textContent = m; };
  if (!v.title) return fail('행사 이름을 적어 주세요.');
  if (v.end && v.end < v.start) return fail('종료일이 시작일보다 빨라요.');
  if (v.url && !safeUrl(v.url)) return fail('링크는 http:// 또는 https://로 시작해야 해요.');
  const ok = addCustom({ id: `my-${Date.now().toString(36)}`, custom: true, type: v.type, title: v.title, start: v.start, end: v.end || v.start, time: v.time || undefined, country: '', venue: v.venue || undefined, url: v.url || undefined, booking: v.closes ? { closes: v.closes } : undefined });
  if (ok) { form.reset(); dlg.close(); }
});
$('#icsBtn').onclick = () => download('내-책과영화-일정.ics', toICS(mine().filter(e => status(e).key !== 'ended')));

const refresh = () => {
  const y = scrollY, a = document.activeElement?.dataset?.star;
  render(); renderMine(); scrollTo(0, y);
  if (a) $(`section:not([hidden]) [data-star="${CSS.escape(a)}"]`)?.focus({ preventScroll: true });
};
addEventListener('mychange', refresh); addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
const live = filterEvents(EVENTS, {}), n = t => live.filter(e => e.type === t).length;
$('#summary').textContent = `영화제·기획전 ${n('film')}개, 강연·북토크 ${n('talk')}개, 도서전·문학축제 ${n('book')}개를 날짜순으로 모았어요.`;
$('#built').textContent = `${fmtDay(BUILT, true)} 갱신`;
render(); renderMine(); route();
