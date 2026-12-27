// 목록 줄과 상세 화면. 빌드(미리 그리기)와 브라우저가 같은 함수를 쓴다.
import { TYPES, SOURCE_KINDS, esc, safeUrl, status, isOngoing, dday, fmtRange, fmtInstant, fmtDay, placeOf, nearby, dayDiff, todayKST } from './core.mjs';

export function badge(e, now) {
  const s = status(e, now);
  const extra = s.key === 'open' && s.days != null ? (s.days === 0 ? ' · 오늘 마감' : ` · 마감 ${dday(s.days)}`) : s.key === 'soon' ? ` · ${dday(s.days)}` : '';
  const urgent = s.key === 'open' && s.days != null && s.days <= 7;
  return `<span class="badge ${s.key}${urgent ? ' urgent' : ''}">${s.label}${extra}</span>`;
}
export const starBtn = (e, on) => `<button class="star" type="button" data-star="${esc(e.id)}" aria-pressed="${!!on}" aria-label="${esc(e.title)} 내 일정에 담기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg></button>`;

export function row(e, { base = '', on = false, now, extra = '' } = {}) {
  const [, m, d] = (e.start || '').split('-');
  const live = isOngoing(e, now) && e.end && e.end !== e.start;
  const count = live ? '진행 중' : e.start ? dday(dayDiff(todayKST(now), e.start)) : '예상';
  const lang = e.lang ? ` lang="${esc(e.lang)}"` : '';
  const title = e.custom ? `<span class="t">${esc(e.title)}</span>` : `<a class="t"${lang} href="${base}e/${esc(e.id)}/">${esc(e.title)}</a>`;
  return `<li class="row ${e.type}">
<div class="date">${e.start ? `<b>${+m}.${+d}</b>` : `<b class="tbd">${+e.expect.slice(5)}월</b>`}<span class="${live ? 'live' : ''}">${count}</span></div>
<div class="what">${title}<p>${e.start ? `${fmtRange(e)}${e.time ? ` ${esc(e.time)}` : ''}` : '날짜 미발표'}</p><p>${esc([placeOf(e), e.venue].filter(Boolean).join(' · ') || (e.custom ? '장소 미정' : '장소는 안내 페이지에서 확인'))}</p>${e.audience ? `<p class="aud">대상 ${esc(e.audience)}</p>` : ''}${extra}</div>
<div class="side"><span class="kind">${TYPES[e.type]}</span>${e.custom ? '' : badge(e, now)}</div>${starBtn(e, on)}</li>`;
}

export function detail(e, all, { base = '../../', on = false, now } = {}) {
  const b = e.booking || {}, near = nearby(e, all).filter(o => status(o, now).key !== 'ended').slice(0, 6);
  const f = [
    ['날짜', e.start ? `${fmtRange(e, true)}${e.time ? ` ${esc(e.time)}` : ''}` : `${fmtRange(e, true)}<small>${esc(e.basis)}</small>`],
    e.days && ['여는 날', e.days.map(d => fmtDay(d)).join(', ')],
    ['장소', esc([placeOf(e), e.venue].filter(Boolean).join(' · ') || '안내 페이지에서 확인')],
    e.people && ['함께하는 사람', esc(e.people)],
    e.audience && ['대상', esc(e.audience)],
    ['신청·예매', b.method ? `${esc(b.method)}${b.opens ? `<small>시작 ${fmtInstant(b.opens)}</small>` : ''}${b.closes ? `<small>마감 ${fmtInstant(b.closes)}</small>` : ''}` : '확인된 정보가 없어요. 안내 페이지에서 확인하세요.'],
    e.price && ['가격', esc(e.price)],
  ].filter(Boolean);
  return `<article class="detail ${e.type}">
<p class="kind">${TYPES[e.type]}</p><h1${e.lang ? ` lang="${esc(e.lang)}"` : ''}>${esc(e.title)}</h1>${e.titleEn ? `<p class="en" lang="en">${esc(e.titleEn)}</p>` : ''}
<p class="lead">${fmtRange(e, true)} ${badge(e, now)}</p>
<div class="acts"><a class="btn main" href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener">${e.sourceKind === 'press' && e.url === e.source ? '안내 기사 보기' : '공식 안내 보기'}</a>
<button class="btn" type="button" data-star="${esc(e.id)}" data-text aria-pressed="${!!on}">${on ? '내 일정에서 빼기' : '내 일정에 담기'}</button>${e.start ? `<button class="btn" type="button" data-ics="${esc(e.id)}">캘린더 파일 받기</button>` : ''}</div>
${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}
<dl>${f.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
<p class="src">${fmtDay(e.checked, true)} 확인 · <a href="${esc(safeUrl(e.source))}" target="_blank" rel="noopener">${SOURCE_KINDS[e.sourceKind]}</a>${e.sourceKind === 'official' ? '' : ' 기준이라 떠나기 전에 공식 안내를 다시 확인하세요.'}</p>
${near.length ? `<section><h2>같은 때, 같은 나라에서</h2><p class="sub">앞뒤 7일 안에 ${esc(e.country)}에서 열려요.</p><ul class="rows">${near.map(o => row(o, { base, now })).join('')}</ul></section>` : ''}
</article>`;
}
