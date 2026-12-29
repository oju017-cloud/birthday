// 헛되이 보낸 시간을 하루 한 번 눌러 적고, 어제·오늘·누적을 보여 주는 칸.
import { compareDates, minutes, MIN_YEAR } from './calc.js';
import { element, readTime, timeParts, timeText } from './items.js';
import {
  addDays, dateOf, daysBetween, fromWidget, markSeen, mergeLogs, readLog, readSeen, stampsOf, summary, todayKey, toWidget, usual,
} from './records.js';

const KEY = 'birthday-clock:log:v1';
const PAGE = 14;
const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('ko-KR');
const text = (m) => timeText(m / 60);
const setText = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };

const weekday = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' });
const shortDate = (key) => { const { m, d } = dateOf(key); return `${m}월 ${d}일`; };
const withDay = (key) => `${shortDate(key)} ${weekday.format(new Date(`${key}T00:00:00Z`))}`;
const fullDate = (key, today) => (key.slice(0, 4) === today.slice(0, 4) ? shortDate(key) : `${dateOf(key).y}년 ${shortDate(key)}`);

/* ---------- 저장 ---------- */
export function loadLog() {
  try { return readLog(JSON.parse(localStorage.getItem(KEY))); } catch { return null; }
}
function store(log) {
  try {
    const value = JSON.stringify(log);
    localStorage.setItem(KEY, value);
    return localStorage.getItem(KEY) === value;
  } catch { return false; }
}
export function clearLog() {
  try { localStorage.removeItem(KEY); } catch { /* 부르는 쪽에서 확인 */ }
  // 위젯에서 받은 적이 있으면 지운 때만 남겨, 위젯의 옛 기록이 되살아나지 않게 한다.
  if (Math.max(...stampsOf(loadSeen())) > 0) storeSeen({ after: Math.floor(Date.now() / 1000), days: {} });
  reset();
}
export function addLog(coming) {
  if (!coming) return true;
  reset();
  return store(mergeLogs(loadLog(), coming));
}
// 백업을 불러온다. 위젯에 남아 있는 예전 값이 백업 내용을 다시 덮지 않도록, 지금보다 나중에 위젯에서 적은 것만 받는다.
export function restoreLog(coming, swap) {
  if (!coming || !Object.keys(coming.days).length) return true;
  reset();
  if (!store(swap ? coming : mergeLogs(loadLog(), coming))) return false;
  storeSeen({ after: Math.floor(Date.now() / 1000), days: {} });
  return true;
}
// 백업과 지금 기록을 견주어 볼 수 있게 짧게 적는다.
export function aboutLog(log) {
  const keys = Object.keys(log?.days ?? {}).sort();
  if (!keys.length) return '날짜별 기록 없음';
  const last = keys.at(-1);
  return `기록 ${number.format(keys.length)}일 (${shortDate(keys[0])}${last === keys[0] ? '' : `부터 ${shortDate(last)}까지`}), 마지막 날 ${text(log.days[last].m)}`;
}
export const say = (message) => status(message);

/* ---------- 위젯과 주고받기 ---------- */
// 위젯은 이 저장소를 읽지 못한다. PC나 인터넷을 거치지 않고, 두 앱이 글자를 직접 건넨다.
// 위젯 → 웹앱: 위젯을 누르면 열리는 주소의 # 뒤(서버로 가지 않음). 웹앱 → 위젯: 복사해서 붙여 넣기(휴대폰에 따라 공유도 됨).
const SEEN = 'birthday-clock:widget:v1'; // 어디까지 받았는지. 같은 것을 두 번 넣지 않게 한다.
const loadSeen = () => { try { return readSeen(JSON.parse(localStorage.getItem(SEEN))); } catch { return readSeen(null); } };
const storeSeen = (seen) => { try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch { /* 다음에 다시 받는다 */ } };
let coming = null; // 받았지만 아직 넣지 않은 것. 첫 설정을 마치면 넣는다.
export function takeFromWidget(value) { coming = value; }
function applyWidget() {
  const seen = loadSeen();
  const found = fromWidget(coming, seen, today);
  coming = null;
  if (!found.length) return;
  const { usual: u } = usual(settings.items);
  const done = change((log) => {
    for (const { key, m } of found) { log.days[key] = { m, u }; if (key < log.start) log.start = key; }
    return log;
  }, `위젯에서 적은 ${number.format(found.length)}일을 넣었어요`);
  if (done) storeSeen(markSeen(seen, found));
}
export function openSend() {
  $('send-note').textContent = '';
  $('send-share').hidden = !navigator.share;
  $('send').showModal();
}
const message = () => toWidget(loadLog(), usual(settings.items).usual, loadSeen(), today);
$('send-share').addEventListener('click', async () => {
  try { await navigator.share({ text: message() }); $('send').close(); } catch (e) {
    if (e.name !== 'AbortError') $('send-note').textContent = '공유를 열지 못했어요. 복사하기를 써 주세요';
  }
});
$('send-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(message());
    $('send-note').textContent = '복사했어요. 위젯의 연필을 누르고 붙여 넣은 뒤 보내 주세요';
  } catch { $('send-note').textContent = '복사하지 못했어요'; }
});
$('send-close').addEventListener('click', () => $('send').close());
$('log-send').addEventListener('click', openSend);

/* ---------- 화면 ---------- */
let settings = null;
let today = '';
let chosen = null; // 누른 날. 없으면 빠뜨린 어제, 그다음 오늘을 묻는다.
let undo = null; // 바로 앞의 기록 전체
let shown = PAGE;
let drawn = '';

function reset() { chosen = null; undo = null; shown = PAGE; drawn = ''; }

// 앱이 두 곳에 열려 있어도 서로 덮어쓰지 않도록, 적기 직전에 저장된 것을 다시 읽는다.
function change(edit, message) {
  const before = loadLog() ?? { start: today, days: {} };
  const after = edit(structuredClone(before));
  if (!store(after)) { status('이 휴대폰에 저장하지 못했어요'); return false; }
  undo = before;
  chosen = null;
  status(message, true);
  drawn = '';
  draw();
  navigator.storage?.persist?.().catch(() => {}); // 휴대폰이 기록을 함부로 비우지 않게 부탁한다
  return true;
}
function status(message, canUndo = false) {
  // 첫 화면과 기록 칸에 같은 안내를 둔다.
  for (const place of ['log', 'home']) {
    $(`${place}-status`).textContent = message;
    $(`${place}-undo`).hidden = !canUndo;
  }
}
function record(key, m, more = {}) {
  const { usual: u } = usual(settings.items);
  // 기준일보다 앞선 날(예: 처음 쓰는 날의 어제)을 적으면 기준일을 그날로 당긴다.
  return change((log) => { log.days[key] = { m, u, ...more }; if (key < log.start) log.start = key; return log; }, `${nameOf(key)} ${text(m)}으로 적었어요`);
}
const nameOf = (key) => (key === today ? '오늘을' : key === addDays(today, -1) ? '어제를' : `${shortDate(key)}을`);
const askOf = (key) => (key === today ? '오늘은' : key === addDays(today, -1) ? '어제는' : `${withDay(key)}요일은`);

function pick(key) {
  chosen = key;
  status('');
  drawn = '';
  draw();
  $('log-ask').scrollIntoView({ block: 'nearest' });
}

function drawCell(id, key, log) {
  const one = log.days[key];
  setText(`${id}-value`, one ? text(one.m) : key === today ? '아직 안 적음' : '안 적음');
  const less = one && one.u - one.m;
  setText(`${id}-note`, !one ? '' : one.f ? '평소값으로 채움' : less > 0 ? `${text(less)} 되찾음` : less < 0 ? `${text(-less)} 더 씀` : '평소만큼');
  $(id).classList.toggle('filled', Boolean(one?.f));
  $(id).classList.toggle('empty', !one);
}

function chips(kind, plan) {
  const all = [];
  const add = (label, m) => { if (m >= 0 && m <= 1440 && !all.some((c) => c.m === m)) all.push({ label, m }); };
  if (kind === 'less') {
    if (plan.goal < plan.usual) add('줄이기로 한 만큼', plan.goal);
    for (const n of [30, 60, 120]) if (n < plan.usual) add(`${text(n)} 덜`, plan.usual - n);
    add('하나도 안 썼어요', 0);
  } else for (const n of [30, 60, 120, 180]) add(`${text(n)} 더`, plan.usual + n);
  return all;
}

let asked = null; // 고르지 않아도 먼저 묻는 날
let open = ''; // 펼친 고르기: less, more
function drawAsk(log, plan) {
  const yesterday = addDays(today, -1);
  const missed = yesterday >= log.start && !log.days[yesterday];
  asked = missed ? yesterday : log.days[today] ? null : today;
  const key = chosen ?? asked;
  $('home-ask').hidden = !asked || !plan.items.length;
  if (asked) setText('home-question', `${askOf(asked)} 어땠나요?`);
  setText('home-usual-time', text(plan.usual));
  $('log-ask').hidden = !key || !plan.items.length;
  $('log-none').hidden = plan.items.length > 0;
  if (!key) return;
  const one = log.days[key];
  setText('log-question', `${askOf(key)} 어땠나요?`);
  setText('log-usual-time', text(plan.usual));
  const now = !one ? '' : one.m === one.u ? 'usual' : one.m < one.u ? 'less' : 'more';
  for (const kind of ['usual', 'less', 'more']) $(`log-${kind}`).setAttribute('aria-pressed', String(open ? open === kind : now === kind));
  for (const kind of ['less', 'more']) $(`log-${kind}`).setAttribute('aria-expanded', String(open === kind));
  $('log-amounts').hidden = !open;
  if (open) {
    $('log-amounts').replaceChildren(...chips(open, plan).map(({ label, m }) => {
      const el = element('button', label);
      el.type = 'button';
      el.append(' ', element('small', text(m)));
      el.addEventListener('click', () => { open = ''; record(key, m); });
      return el;
    }));
  }
  $('log-remove').hidden = !one;
  $('log-ask').dataset.day = key;
}

function drawDays(log) {
  const total = daysBetween(log.start, today) + 1;
  const keys = Array.from({ length: Math.min(total, shown) }, (_, i) => addDays(today, -i));
  const most = Math.max(60, ...keys.map((k) => Math.max(log.days[k]?.m ?? 0, log.days[k]?.u ?? 0)));
  $('log-list').replaceChildren(...keys.map((key) => {
    const one = log.days[key];
    const li = element('li');
    const el = element('button', '', one?.f ? 'filled' : one ? '' : 'empty');
    el.type = 'button';
    const bar = element('i');
    bar.style.width = `${((one?.m ?? 0) / most) * 100}%`;
    const track = element('span', '', 'track');
    track.setAttribute('aria-hidden', 'true');
    track.append(bar);
    el.append(element('span', withDay(key), 'day'), track, element('b', one ? text(one.m) : '안 적음'));
    if (one?.f) el.append(element('span', ' 평소값으로 채움', 'hear'));
    el.addEventListener('click', () => pick(key));
    li.append(el);
    return li;
  }));
  $('log-older').hidden = total <= shown;
  $('log-start').max = today;
  $('log-start').value = log.start;
}

function draw() {
  let log = loadLog();
  if (!log) { log = { start: today, days: {} }; store(log); }
  const plan = usual(settings.items);
  const like = settings.likes[0];
  const key = JSON.stringify([log, plan, like, today, chosen, open, shown]);
  if (key === drawn) return;
  drawn = key;
  const s = summary(log, today);
  setText('log-since', `${fullDate(log.start, today)}부터 ${number.format(daysBetween(log.start, today) + 1)}일째`);
  drawCell('log-yesterday', addDays(today, -1), log);
  drawCell('log-today', today, log);
  setText('log-sum', text(s.wasted));
  setText('home-sum', text(s.wasted));
  setText('home-since', $('log-since').textContent);
  const times = like ? Math.floor(s.wasted / minutes(like.hours)) : 0;
  setText('log-sum-note', [
    `${number.format(s.recorded)}일 기록${s.filled ? `(채운 ${number.format(s.filled)}일 포함)` : ''}`,
    times > 0 ? `${like.name} ${number.format(times)}${like.unit}만큼` : '',
  ].filter(Boolean).join(' · '));
  setText('log-saved-name', s.saved < 0 ? '평소보다 더 쓴 시간' : '되찾은 시간');
  setText('log-saved', `${s.saved > 0 ? '+' : ''}${text(Math.abs(s.saved))}`);
  $('log-saved-row').className = s.saved < 0 ? 'spent' : 'gain';
  drawAsk(log, plan);
  // 어제 하루만 빠졌으면 위의 물음으로 충분하다.
  $('log-fill').hidden = s.missing.length < 2 || !plan.items.length;
  setText('log-fill', `빠뜨린 ${number.format(s.missing.length)}일을 평소만큼으로 채우기`);
  drawDays(log);
}

export function drawLog(now, next) {
  const key = todayKey(now);
  if (key !== today) { today = key; reset(); open = ''; status(''); }
  settings = next;
  if (coming !== null) applyWidget();
  draw();
}

/* ---------- 항목별로 적기 ---------- */
let sheetDay = '';
function openSheet() {
  sheetDay = $('log-ask').dataset.day;
  const parts = loadLog()?.days[sheetDay]?.p;
  setText('sheet-title', `${withDay(sheetDay)}요일`);
  $('sheet-list').replaceChildren(...usual(settings.items).items.map((i) => {
    const li = element('li', '');
    const [h, m] = timeParts(parts ? (parts[i.name] ?? 0) / 60 : i.hours);
    const field = (value, unit, className) => {
      const label = element('label');
      const el = element('input', '', className);
      el.value = value;
      el.inputMode = 'numeric';
      el.maxLength = 2;
      el.setAttribute('aria-label', `${i.name} ${unit}`);
      el.setAttribute('aria-describedby', 'sheet-error');
      el.addEventListener('focus', () => el.select());
      label.append(el, element('span', unit));
      return label;
    };
    li.dataset.name = i.name;
    const row = element('span', '', 'hours');
    row.append(field(h, '시간', 'sheet-h'), field(m, '분', 'sheet-m'));
    li.append(element('span', i.name, 'name'), row);
    return li;
  }));
  sheetTotal();
  $('sheet').showModal();
}
function readSheet() {
  const p = {};
  let sum = 0;
  for (const li of $('sheet-list').children) {
    const [h, m] = [li.querySelector('.sheet-h'), li.querySelector('.sheet-m')];
    const value = h.value.trim() || m.value.trim() ? readTime(h.value, m.value) : 0; // 비우면 0분
    if (!(value <= 24)) return { field: m, message: `'${li.dataset.name}'의 시간을 숫자로 넣어 주세요. 분은 0부터 59까지예요` };
    p[li.dataset.name] = (p[li.dataset.name] ?? 0) + minutes(value);
    sum += minutes(value);
  }
  return sum > 1440 ? { message: `하루는 24시간인데 합치면 ${text(sum)}이에요` } : { p, sum };
}
function sheetTotal() {
  const { sum, message } = readSheet();
  setText('sheet-total', message ? '' : `모두 ${text(sum)}`);
  $('sheet-error').textContent = '';
}

$('log-usual').addEventListener('click', () => { open = ''; record($('log-ask').dataset.day, usual(settings.items).usual); });
$('home-usual').addEventListener('click', () => { open = ''; record(asked, usual(settings.items).usual); });
$('home-other').addEventListener('click', () => { chosen = null; open = ''; draw(); });
for (const kind of ['less', 'more']) $(`log-${kind}`).addEventListener('click', () => { open = open === kind ? '' : kind; draw(); });
for (const [id, n] of [['log-yesterday', -1], ['log-today', 0]]) $(id).addEventListener('click', () => { open = ''; pick(addDays(today, n)); });
$('log-items').addEventListener('click', openSheet);
$('log-remove').addEventListener('click', () => {
  const key = $('log-ask').dataset.day;
  open = '';
  change((log) => { delete log.days[key]; return log; }, `${key === today ? '오늘' : shortDate(key)} 기록을 지웠어요`);
});
for (const id of ['log-undo', 'home-undo']) $(id).addEventListener('click', () => {
  if (!undo || !store(undo)) return;
  reset();
  status('되돌렸어요');
  draw();
});
$('log-fill').addEventListener('click', () => {
  const { usual: u } = usual(settings.items);
  const { missing } = summary(loadLog(), today);
  change((log) => { for (const key of missing) log.days[key] = { m: u, u, f: 1 }; return log; }, `${number.format(missing.length)}일을 평소만큼으로 채웠어요`);
});
$('log-older').addEventListener('click', () => { shown += 28; draw(); });
$('log-start').addEventListener('change', (e) => {
  const start = readLog({ start: e.target.value, days: {} })?.start;
  if (!start || start > today || compareDates(dateOf(start), settings.birth) < 0 || start < `${MIN_YEAR}`) { e.target.value = loadLog().start; status('기준일은 태어난 날부터 오늘 사이로 골라 주세요'); return; }
  change((log) => ({ ...log, start }), `${fullDate(start, today)}부터 셀게요. 그 전 기록은 지우지 않아요`);
});
$('sheet-list').addEventListener('input', sheetTotal);
$('sheet-cancel').addEventListener('click', () => $('sheet').close());
$('sheet-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const { p, sum, field, message } = readSheet();
  if (message) { $('sheet-error').textContent = message; field?.focus(); return; }
  open = '';
  if (record(sheetDay, sum, { p })) $('sheet').close();
  else $('sheet-error').textContent = '이 휴대폰에 저장하지 못했어요';
});
