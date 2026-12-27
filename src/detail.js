import { EVENTS } from './data.js';
import { toICS } from './lib/core.mjs';
import { detail } from './lib/view.mjs';
import { has, toggle, download } from './store.js';
const main = document.querySelector('main'), ev = EVENTS.find(e => e.id === main.dataset.id);
// 상태(D-day, 마감)는 날마다 바뀌므로 미리 그린 화면을 오늘 기준으로 다시 그린다.
function draw() {
  main.innerHTML = detail(ev, EVENTS, { on: has(ev.id) });
  main.querySelectorAll('.star').forEach(b => b.setAttribute('aria-pressed', has(b.dataset.star)));
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.star) { toggle(b.dataset.star); main.querySelector(`[data-star="${CSS.escape(b.dataset.star)}"]`)?.focus({ preventScroll: true }); }
  if (b.dataset.ics) download(`${ev.id}.ics`, toICS([ev]));
});
addEventListener('mychange', draw); draw();
