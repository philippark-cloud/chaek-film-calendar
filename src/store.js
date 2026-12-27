// 내 일정: 이 브라우저의 localStorage 에만 저장한다.
const KEY = 'chaekfilm.v1';
function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.stars) && Array.isArray(v.custom)) return v; } catch {}
  return { stars: [], custom: [] };
}
export let state = load();
addEventListener('storage', e => { if (e.key === KEY) { state = load(); dispatchEvent(new Event('mychange')); } });
function save(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { alert('브라우저 저장 공간을 쓸 수 없어 저장하지 못했어요.'); return false; }
  state = next; dispatchEvent(new Event('mychange')); return true;
}
export const has = id => state.stars.includes(id) || state.custom.some(e => e.id === id);
export function toggle(id) {
  if (state.custom.some(e => e.id === id)) {
    if (confirm('직접 추가한 일정이에요. 지우면 되돌릴 수 없어요. 지울까요?')) save({ ...state, custom: state.custom.filter(e => e.id !== id) });
    return;
  }
  save({ ...state, stars: has(id) ? state.stars.filter(x => x !== id) : [...state.stars, id] });
}
export const addCustom = e => save({ ...state, custom: [...state.custom, e] });
export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
