// 새 화면이 올라오면 받아서 스스로 바꾸고, 지금 버전과 인터넷 연결 여부를 설정 맨 위에 보여 준다.
export const VERSION = 'v31'; // sw.js의 VERSION과 같아야 한다(시험에서 확인)
const EVERY = 60000;
const $ = (id) => document.getElementById(id);

let registration = null;
let controlled = Boolean(navigator.serviceWorker?.controller);
let ready = false; // 새 화면을 다 받아, 다시 열기만 하면 된다
let looked = -EVERY;

// 적거나 고치던 중에는 바꾸지 않는다. 시계 칸으로 돌아오거나 앱을 내리면 그때 바꾼다.
const idle = () => !$('clock').hidden && !document.querySelector('dialog[open]') && $('edit').hidden
  && (document.hidden || (document.querySelector('#tabs [aria-current]')?.dataset.go === '0' && $('home-undo').hidden));

export function useNew() { if (ready && idle()) location.reload(); }

function say(text) {
  if ($('version').textContent !== text) $('version').textContent = text;
  $('use-new').hidden = !ready;
}

async function look() {
  looked = performance.now();
  if (!ready) say(`지금 화면은 ${VERSION}이에요. 새 화면이 있는지 보고 있어요`);
  let latest;
  try {
    const answer = await fetch('./sw.js', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    latest = answer.ok && (await answer.text()).match(/VERSION = '(v\d+)'/)?.[1];
  } catch { /* 아래에서 알림 */ }
  if (ready) return;
  if (!latest) say(`지금 화면은 ${VERSION}이에요. 인터넷에 연결되지 않아 새 화면이 있는지 확인하지 못했어요. 시계와 기록은 그대로 쓸 수 있어요`);
  else if (latest === VERSION) say(`지금 화면 ${VERSION}이 가장 새 화면이에요`);
  else {
    say(`새 화면 ${latest}을 받는 중이에요 (지금 ${VERSION})`);
    registration?.update().catch(() => {});
  }
}

const visit = () => {
  if (document.hidden) useNew();
  else if (performance.now() - looked > EVERY) look();
};

export function startUpdates() {
  $('use-new').addEventListener('click', () => location.reload());
  $('open-settings').addEventListener('click', look);
  document.addEventListener('visibilitychange', visit);
  look();
  navigator.storage?.persist?.().catch(() => {}); // 저장한 기록을 브라우저가 스스로 지우지 않게 부탁한다
  const workers = navigator.serviceWorker;
  if (!workers) return;
  workers.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return; } // 처음 설치한 때
    ready = true;
    say('새 화면을 받았어요');
    useNew();
  });
  workers.register('./sw.js', { updateViaCache: 'none' }).then((r) => { registration = r; return r.update(); }).catch(() => {});
}
