import {
  birthdayAt, compareDates, isValidAge, isValidBirth, localDate, remaining, splitSeconds, sumHours,
} from './calc.js';
import { drawExtras } from './extras.js';
import { aboutLog, addLog, clearLog, drawLog, loadLog, openSend, restoreLog, say, takeFromWidget } from './log.js';
import { goBackToPage, onLeave, openPage } from './pages.js';
import { readHad, readLog, todayKey } from './records.js';
import { startUpdates, useNew } from './update.js';
import { addFun, createEditor, cut, readList, readTime, setTime, step, timeParts, timeText, upgradeItems } from './items.js';

const KEY = 'birthday-clock:v1';
const DEFAULT_AGE = 75;
const LABEL_MAX = 30;
const VERSION = 3; // 저장 형식. 1에는 재미 항목이 없었고, 2에는 항목의 구분과 줄인 시간이 없었다.
const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('ko-KR');

const defaultLabel = (age) => `${age}세 생일까지 남은 시간`;
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function longDate({ y, m, d }, weekday = false) {
  const text = `${y}년 ${m}월 ${d}일`;
  if (!weekday) return text;
  const day = new Intl.DateTimeFormat('ko-KR', { weekday: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
  return `${text} ${day}`;
}

/* ---------- 저장 ---------- */
function loadItems({ version, items, pick }) {
  const list = readList('items', items);
  if (version === VERSION) return list;
  return upgradeItems(version === 2 ? list : addFun(list), pick);
}

function parse(text) {
  try {
    const s = JSON.parse(text);
    if (!s || !isValidBirth(s.birth, new Date()) || !isValidAge(s.age)) return null;
    return {
      birth: s.birth,
      age: s.age,
      label: typeof s.label === 'string' && s.label.trim() ? cut(s.label, LABEL_MAX) : null,
      seconds: s.seconds !== false,
      items: loadItems(s),
      fills: readList('fills', s.fills),
      likes: readList('likes', s.likes),
      version: VERSION,
    };
  } catch { return null; }
}

function load() {
  try { return parse(localStorage.getItem(KEY)); } catch { return null; }
}

function save(s) {
  try {
    const text = JSON.stringify(s);
    localStorage.setItem(KEY, text);
    return localStorage.getItem(KEY) === text;
  } catch { return false; }
}

let settings = load();

/* ---------- 시계 ---------- */
let timer = 0;

function unit(id, value, name) {
  setText($(id), value > 0 ? number.format(value) : '1');
  setText($(`${id}-unit`), value > 0 ? name : `${name} 미만`);
}

// 세 칸이 한 줄에 들어가도록, 글자 수로 숫자 크기를 정한다. 단위는 글자 크기의 배수.
function cards(total, withSeconds) {
  const { h, m, s } = splitSeconds(total);
  const hours = number.format(h);
  const two = (n) => String(n).padStart(2, '0');
  setText($('hours'), hours);
  setText($('mins'), two(m));
  setText($('secs'), two(s));
  $('secs-cell').hidden = !withSeconds;
  const digits = String(h).length + (withSeconds ? 4 : 2);
  const commas = hours.length - String(h).length;
  const count = withSeconds ? 3 : 2;
  $('clock').style.setProperty('--fit', (digits * 0.62 + commas * 0.3 + count * 0.24 + (count - 1) * 0.36).toFixed(2));
}

function render() {
  if (!settings || $('clock').hidden) return;
  const target = birthdayAt(settings.birth, settings.age);
  const left = remaining(new Date(), target);
  $('numbers').hidden = left.state !== 'before';
  $('again').hidden = left.state !== 'past';
  $('clock').classList.toggle('single', left.state !== 'before'); // 생일이 되면 시계만 남긴다
  setText($('target'), longDate(target, true));
  if (left.state === 'today') setText($('label'), `오늘은 ${settings.age}세 생일이에요`);
  else if (left.state === 'past') setText($('label'), '다음 생일을 정해 보세요');
  else {
    setText($('label'), settings.label ?? defaultLabel(settings.age));
    unit('months', left.months, '개월');
    unit('days', left.days, '일');
    cards(left.seconds, settings.seconds);
    drawLog(new Date(), settings);
    drawExtras(splitSeconds(left.seconds).h, settings, new Date(), { onStep: stepItem, onType: askTime });
    unit('seconds', left.seconds, '초');
    $('seconds-cell').hidden = !settings.seconds;
  }
}

function tick() {
  clearTimeout(timer);
  if (document.hidden || $('clock').hidden) return;
  render();
  useNew();
  timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
}

/* ---------- 설정 ---------- */
let customLabel = false;

const readInt = (id) => (/^\d+$/.test($(id).value.trim()) ? Number($(id).value.trim()) : NaN);
const readBirth = () => ({ y: readInt('birth-y'), m: readInt('birth-m'), d: readInt('birth-d') });

function showError(id, message, fields) {
  $(id).textContent = message;
  for (const f of fields) $(f).setAttribute('aria-invalid', message ? 'true' : 'false');
}
const birthError = (m) => showError('birth-error', m, ['birth-y', 'birth-m', 'birth-d']);
const ageError = (m) => showError('age-error', m, ['age']);

const editors = {
  fills: createEditor('fills', (items) => (items.length ? `모두 하루 ${timeText(sumHours(items))}이에요` : '항목이 없으면 시계 화면에 나오지 않아요')),
  likes: createEditor('likes', (items) => (items.length ? '' : '항목이 없으면 시계 화면에 나오지 않아요')),
};

function preview() {
  const birth = readBirth();
  const age = readInt('age');
  let text = '';
  if (isValidBirth(birth, new Date()) && isValidAge(age)) {
    const target = birthdayAt(birth, age);
    text = `${age}세 생일 · ${longDate(target)}`;
    if (target.d !== birth.d) text += '. 그해에는 2월 29일이 없어 2월 28일로 셉니다.';
  }
  setText($('preview'), text);
}

function fillForm() {
  const s = settings;
  $('birth-y').value = s ? s.birth.y : '';
  $('birth-m').value = s ? s.birth.m : '';
  $('birth-d').value = s ? s.birth.d : '';
  $('age').value = s ? s.age : DEFAULT_AGE;
  customLabel = Boolean(s?.label);
  $('label-input').value = s?.label ?? defaultLabel(s?.age ?? DEFAULT_AGE);
  $('label-reset').hidden = !customLabel;
  $('label-note').textContent = '';
  $('show-seconds').checked = s ? s.seconds : true;
  for (const [kind, editor] of Object.entries(editors)) editor.fill(s?.[kind] ?? readList(kind));
  $('close').hidden = !s;
  $('clear').hidden = !s;
  $('backup').hidden = !s;
  $('restore-undo').hidden = !hasBefore();
  $('backup-note').textContent = '';
  $('save-error').textContent = '';
  birthError('');
  ageError('');
  preview();
}

function onAgeInput() {
  ageError('');
  const age = readInt('age');
  if (isValidAge(age)) {
    if (!customLabel) $('label-input').value = defaultLabel(age);
    else $('label-note').textContent = age !== settings?.age ? '나이를 바꿨어요. 문구도 확인해 주세요' : '';
  }
  preview();
}

function onLabelInput() {
  const text = $('label-input').value.trim();
  const age = readInt('age');
  customLabel = text !== '' && text !== defaultLabel(age);
  $('label-reset').hidden = !customLabel;
  $('label-note').textContent = '';
}

function resetLabel() {
  customLabel = false;
  const age = readInt('age');
  $('label-input').value = defaultLabel(isValidAge(age) ? age : settings?.age ?? DEFAULT_AGE);
  $('label-reset').hidden = true;
  $('label-note').textContent = '';
}

function submit(event) {
  event.preventDefault();
  const now = new Date();
  const birth = readBirth();
  const age = readInt('age');
  const birthOk = isValidBirth(birth, now);
  let ageMessage = '';
  if (!isValidAge(age)) ageMessage = '나이는 1부터 120까지 숫자로 입력해 주세요';
  else if (birthOk && compareDates(birthdayAt(birth, age), localDate(now)) < 0) {
    ageMessage = '이 생일은 지났어요. 오늘 이후의 생일을 선택해 주세요';
  }
  birthError(birthOk ? '' : '생년월일을 다시 확인해 주세요');
  ageError(ageMessage);
  if (!birthOk) { $('birth-y').focus(); return; }
  if (ageMessage) { $('age').focus(); return; }
  const lists = {};
  for (const [kind, editor] of Object.entries(editors)) {
    const { items, field, message } = editor.read();
    editor.showError(message ?? '', field);
    if (!items) { $(`${kind}-field`).open = true; field.focus(); return; }
    lists[kind] = items;
  }

  const label = customLabel ? cut($('label-input').value, LABEL_MAX) || null : null;
  const next = {
    birth, age, label, seconds: $('show-seconds').checked, ...lists,
    items: settings?.items ?? readList('items'), version: VERSION,
  };
  if (!save(next)) {
    $('save-error').textContent = '이 휴대폰에 저장하지 못했어요';
    return;
  }
  settings = next;
  closeSettings();
}

/* ---------- 다른 주소에서 옮겨 오기 ---------- */
// 저장은 주소마다 따로라서 옮겨 올 때 합친다.
// # 뒤의 글자는 서버로 보내지지 않는다.
const MOVE = '#move=';
// 위젯이 여는 주소: #log=기록들 은 위젯에서 적은 날짜별 기록, #widget 은 위젯으로 보내기를 바로 연다.
// 둘 다 b생년월일.목표나이, u하루평소값, h날.분(웹앱에서 받아 간 기록)이 붙을 수 있다. 빈 브라우저에서 열려도 처음 설정으로 돌아가지 않게 한다.
const FROM_WIDGET = /^#(log|widget)(?:=(.*))?$/;
let moved = null;

// 새 주소와 백업 파일에는 설정과 날짜별 기록을 함께 담는다.
const pack = () => JSON.stringify({ ...settings, log: loadLog() });
function unpack(text) {
  const s = parse(text);
  return s && { settings: s, log: readLog(JSON.parse(text).log) };
}

// 불러오기 전의 저장값을 통째로 남겨 두어 되돌릴 수 있게 한다.
const KEPT = [KEY, 'birthday-clock:log:v1', 'birthday-clock:widget:v1'];
const BEFORE = 'birthday-clock:before-restore';
const hasBefore = () => { try { return Boolean(localStorage.getItem(BEFORE)); } catch { return false; } };
function keepBefore() {
  try { localStorage.setItem(BEFORE, JSON.stringify(KEPT.map((key) => localStorage.getItem(key)))); return true; } catch { return false; }
}
function goBefore() {
  const old = JSON.parse(localStorage.getItem(BEFORE));
  KEPT.forEach((key, i) => { if (old[i] === null) localStorage.removeItem(key); else localStorage.setItem(key, old[i]); });
  localStorage.removeItem(BEFORE);
  location.replace(location.pathname);
}

function useMoved(swap) {
  if ((settings && !keepBefore()) || !save(moved.settings) || !restoreLog(moved.log, swap)) {
    $('backup-note').textContent = '이 휴대폰에 저장하지 못했어요';
    return;
  }
  const canGoBack = Boolean(settings);
  settings = moved.settings;
  editItems(false);
  if (location.hash === '#settings') closeSettings();
  else show();
  say(`백업을 불러왔어요: ${aboutLog(moved.log)}.${canGoBack ? ' 설정에서 되돌릴 수 있어요' : ''}`);
}
function offer(next) {
  if (!next) return;
  moved = next;
  if (!settings) { useMoved(true); return; }
  const has = Object.keys(moved.log?.days ?? {}).length > 0;
  $('move-file').textContent = `백업 파일: ${longDate(moved.settings.birth)}생, ${aboutLog(moved.log)}`;
  $('move-now').textContent = `지금 화면: ${longDate(settings.birth)}생, ${aboutLog(loadLog())}`;
  $('move-hint').textContent = has
    ? '바꾸면 지금 기록 대신 백업의 기록만 남아요. 합치면 둘 다 남고, 같은 날은 백업의 것을 써요. 나중에 설정에서 되돌릴 수 있어요.'
    : '이 파일에는 날짜별 기록이 없어요. 바꾸면 생년월일과 항목만 바뀌고, 지금 기록은 그대로 남아요.';
  $('move-mix').hidden = !has;
  $('move-confirm').showModal();
}
// 여기에 저장한 것이 없을 때만 위젯의 생년월일로 시작한다. 이미 있으면 건드리지 않는다.
function startFromWidget(value) {
  const parts = value.split(',');
  const [, y, m, d, age] = parts.join(',').match(/(?:^|,)b(\d{4})(\d{2})(\d{2})\.(\d{1,3})(?:,|$)/) ?? [];
  if (settings || !y) return;
  const next = parse(JSON.stringify({ birth: { y: +y, m: +m, d: +d }, age: +age, version: VERSION }));
  if (!next) return;
  save(next);
  settings = next;
  const u = Number(parts.find((p) => /^u\d{1,4}$/.test(p))?.slice(1) ?? 0);
  addLog(readHad(parts, u, todayKey(new Date())));
}
let sending = false;
function receive() {
  const [, kind, value = ''] = location.hash.match(FROM_WIDGET) ?? [];
  if (kind) {
    startFromWidget(value);
    if (kind === 'log') takeFromWidget(value);
    else sending = true;
    history.replaceState(null, '', location.pathname);
    show();
    return;
  }
  if (!location.hash.startsWith(MOVE)) return;
  let text = '';
  try { text = decodeURIComponent(location.hash.slice(MOVE.length)); } catch { /* 깨진 주소 */ }
  history.replaceState(null, '', location.pathname);
  offer(unpack(text));
}

/* ---------- 화면 전환 ---------- */
function show() {
  const setup = !settings || location.hash === '#settings';
  const wasSetup = !$('setup').hidden;
  $('clock').hidden = setup;
  $('setup').hidden = !setup;
  if (!setup) goBackToPage();
  if (setup && !wasSetup) { fillForm(); for (const list of document.querySelectorAll('.list')) list.open = false; window.scrollTo(0, 0); }
  tick();
  if (!setup && sending) { sending = false; openPage(1); if (!$('send').open) openSend(); }
}

// 휴대폰의 뒤로 가기로도 설정이 닫히게 한다.
function openSettings() {
  history.pushState({ opened: true }, '', '#settings');
  show();
}
function closeSettings() {
  if (history.state?.opened) history.back();
  else { history.replaceState(null, '', location.pathname); show(); }
}

function clearAll() {
  try { localStorage.removeItem(KEY); } catch { /* 아래에서 확인 */ }
  clearLog();
  try { localStorage.removeItem(BEFORE); } catch { /* 아래에서 확인 */ }
  if (load() || loadLog()) { $('save-error').textContent = '정보를 지우지 못했어요'; return; }
  settings = null;
  fillForm();
  closeSettings();
}

$('open-settings').addEventListener('click', openSettings);
for (const button of document.querySelectorAll('[data-edit]')) {
  button.addEventListener('click', () => { openSettings(); const list = $(`${button.dataset.edit}-field`); list.open = true; list.scrollIntoView(); });
}
// 하나를 펼치면 다른 칸이 접히므로, 누른 제목이 화면 위로 밀려나면 다시 보이게 한다.
for (const box of document.querySelectorAll('details')) {
  box.addEventListener('toggle', () => {
    if (box.open && box.getBoundingClientRect().top < 0) box.scrollIntoView();
  });
}

/* ---------- 내 시간 늘리기 · 줄이기 ---------- */
function setItems(items) {
  settings = { ...settings, items };
  save(settings);
  render();
}
function stepItem(index, direction) {
  const room = 24 - sumHours(settings.items);
  setItems(settings.items.map((item, i) => (i === index ? step(item, direction, room) : item)));
}

// 가운데 시간을 누르면 시간과 분을 직접 넣는다.
let asked = -1;
function askTime(index) {
  asked = index;
  const item = settings.items[index];
  const [h, m] = timeParts(item.hours - item.cut);
  $('time-name').textContent = item.name;
  $('time-h').value = h;
  $('time-m').value = m;
  timeError('');
  $('time').showModal();
  $('time-m').select();
}
const timeError = (m) => showError('time-error', m, ['time-h', 'time-m']);
function submitTime(event) {
  event.preventDefault();
  const item = settings.items[asked];
  const next = readTime($('time-h').value, $('time-m').value);
  const room = 24 - sumHours(settings.items);
  if (!(next <= 24)) { timeError('시간과 분을 숫자로 넣어 주세요. 분은 0부터 59까지예요'); return; }
  if (next > item.hours + room + 1e-9) {
    timeError(`하루는 24시간이라 여기에는 ${timeText(item.hours + room)}까지 넣을 수 있어요`);
    return;
  }
  setItems(settings.items.map((one, i) => (i === asked ? setTime(one, next, room) : one)));
  $('time').close();
}
$('time-form').addEventListener('submit', submitTime);
$('time-cancel').addEventListener('click', () => $('time').close());
for (const id of ['time-h', 'time-m']) {
  $(id).addEventListener('input', () => timeError(''));
  $(id).addEventListener('focus', () => $(id).select());
}

function change(kind, on) {
  const button = document.querySelector(`[data-change=${kind}]`);
  $(`${kind}-steps`).classList.toggle('changing', on);
  button.textContent = on ? '완료' : '변경';
  button.setAttribute('aria-label', `${kind === 'waste' ? '의미 없이 쓰는 시간' : '꼭 쓰는 시간'} ${button.textContent}`);
}
for (const button of document.querySelectorAll('[data-change]')) {
  const kind = button.dataset.change;
  button.addEventListener('click', () => change(kind, !$(`${kind}-steps`).classList.contains('changing')));
}

const itemEditors = { waste: createEditor('waste'), need: createEditor('need') };
function editItems(on) {
  $('steps').hidden = on;
  $('edit').hidden = !on;
  if (!on) return;
  itemEditors.waste.fill(settings.items.filter((i) => i.waste));
  itemEditors.need.fill(settings.items.filter((i) => !i.waste));
  $('tune').scrollIntoView();
}
$('edit-items').addEventListener('click', () => editItems(true));
$('edit-cancel').addEventListener('click', () => editItems(false));
// 다른 칸으로 넘어가면 '변경'은 끝낸다. 항목을 고치던 중이면 쓰던 글이 사라지지 않게 그대로 둔다.
onLeave(2, () => { change('waste', false); change('need', false); });
// 글자를 아주 크게 쓰는 휴대폰에서는 숫자 칸이 화면을 가리므로 붙이지 않는다.
new ResizeObserver(() => $('mytime').classList.toggle('pinned', $('board').offsetHeight < window.innerHeight * 0.4)).observe($('board'));
$('edit-done').addEventListener('click', () => {
  const all = [];
  for (const [kind, editor] of Object.entries(itemEditors)) {
    const { items, field, message } = editor.read();
    editor.showError(message ?? '', field);
    if (!items) { field.focus(); return; }
    all.push(...items.map((i) => ({ ...i, waste: kind === 'waste', cut: Math.min(i.cut ?? 0, i.hours) })));
  }
  const over = sumHours(all) - 24;
  if (over > 0) {
    itemEditors.need.showError(`하루는 24시간인데 합치면 ${timeText(24 + over)}이에요. ${timeText(over)}을 줄여 주세요`);
    $('need-error').scrollIntoView({ block: 'center' });
    return;
  }
  setItems(all);
  editItems(false);
  $('tune').scrollIntoView({ block: 'nearest' });
});

$('again').addEventListener('click', openSettings);
$('close').addEventListener('click', closeSettings);
$('form').addEventListener('submit', submit);
$('age').addEventListener('input', onAgeInput);
$('label-input').addEventListener('input', onLabelInput);
$('label-reset').addEventListener('click', resetLabel);
for (const id of ['birth-y', 'birth-m', 'birth-d']) {
  $(id).addEventListener('input', () => { birthError(''); preview(); });
}
$('calendar').addEventListener('click', () => {
  const picker = $('birth-picker');
  const { y, m, d } = readBirth();
  if (isValidBirth({ y, m, d }, new Date())) {
    picker.value = [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
  }
  try { picker.showPicker(); } catch { $('birth-y').focus(); }
});
$('birth-picker').addEventListener('change', (e) => {
  if (!e.target.value) return;
  const [y, m, d] = e.target.value.split('-').map(Number);
  $('birth-y').value = y; $('birth-m').value = m; $('birth-d').value = d;
  birthError('');
  preview();
});
$('clear').addEventListener('click', () => $('confirm').showModal());
$('confirm').addEventListener('close', () => {
  if ($('confirm').returnValue === 'yes') clearAll();
  $('confirm').returnValue = '';
});

/* ---------- 백업 ---------- */
$('backup').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([pack()], { type: 'application/json' }));
  link.download = `생일시계-백업-${todayKey(new Date())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  $('backup-note').textContent = '휴대폰의 다운로드 폴더에 저장했어요';
});
$('restore-undo').addEventListener('click', goBefore);
$('restore').addEventListener('click', () => $('restore-file').click());
$('restore-file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  let next = null;
  try { next = unpack(await file.text()); } catch { /* 아래에서 알림 */ }
  $('backup-note').textContent = next ? '' : '생일시계 백업 파일이 아니에요';
  offer(next);
});
$('move-confirm').addEventListener('close', () => {
  const choice = $('move-confirm').returnValue;
  if (choice === 'swap' || choice === 'mix') useMoved(choice === 'swap');
  $('move-confirm').returnValue = '';
});
window.addEventListener('hashchange', receive);

window.addEventListener('popstate', show);
document.addEventListener('visibilitychange', tick);
window.addEventListener('pageshow', tick);
window.addEventListener('focus', tick);

// 이 창에 저장이 남는지 알아볼 수 있게, 몇 번째 여는지 적어 둔다.
try {
  const [n, first] = JSON.parse(localStorage.getItem('birthday-clock:opened')) ?? [0, todayKey(new Date())];
  localStorage.setItem('birthday-clock:opened', JSON.stringify([n + 1, first]));
  $('opened').textContent = `이 브라우저에서 ${number.format(n + 1)}번째 열었어요 (처음 연 날 ${first})`;
} catch { $('opened').textContent = '이 브라우저에는 저장이 되지 않아요'; }

receive();
fillForm();
show();
startUpdates();
