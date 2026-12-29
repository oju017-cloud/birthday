// 아래 카테고리 단추와 옆으로 넘기는 네 칸.
const pager = document.getElementById('pager');
const pages = [...pager.children];
const tabs = [...document.querySelectorAll('#tabs button')];
const leaving = {};
let now = 0;

function mark(next) {
  if (next !== now) leaving[now]?.();
  now = next;
  tabs.forEach((tab, k) => (k === now ? tab.setAttribute('aria-current', 'page') : tab.removeAttribute('aria-current')));
  pages.forEach((page, k) => { page.inert = k !== now; }); // 보이지 않는 칸은 화면 읽기와 키보드에서도 뺀다
}

function go(next) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  pages[next].scrollTop = 0;
  pager.scrollTo({ left: next * pager.clientWidth, behavior: calm ? 'instant' : 'smooth' });
}

// 설정을 닫거나 화면을 돌린 뒤에도 보던 칸에 머문다.
export function goBackToPage() { pager.scrollTo({ left: now * pager.clientWidth, behavior: 'instant' }); }
export function openPage(page) { mark(page); goBackToPage(); }
export function onLeave(page, run) { leaving[page] = run; }

for (const el of document.querySelectorAll('[data-go]')) el.addEventListener('click', () => go(Number(el.dataset.go)));
let width = pager.clientWidth;
pager.addEventListener('scroll', () => {
  if (!pager.clientWidth || pager.clientWidth !== width) return; // 숨었거나 화면을 돌리는 중
  const next = Math.min(pages.length - 1, Math.max(0, Math.round(pager.scrollLeft / width)));
  if (next !== now) mark(next);
}, { passive: true });
new ResizeObserver(() => {
  if (!pager.clientWidth || pager.clientWidth === width) return;
  width = pager.clientWidth;
  goBackToPage();
}).observe(pager);
mark(0);
