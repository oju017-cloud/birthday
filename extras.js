// '내 시간'과 '앞으로' 칸. 남은 시간이나 설정이 바뀔 때만 다시 그린다.
import { countdowns, spend, sumHours, toMinute } from './calc.js';
import { element, STEP, timeText } from './items.js';

const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('ko-KR');
const n = (value) => number.format(value);
const round = toMinute;
const days = (hours) => Math.floor(hours / 24);
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

function row(name, small, soft, strong) {
  const li = element('li');
  const left = element('span', name, 'name');
  left.append(' ', element('small', small));
  const right = element('span', soft, 'result');
  right.append(' ', element('strong', strong));
  li.append(left, ' ', right);
  return li;
}

const usedBy = (total, hours) => Math.round((total * hours) / 24);
const nowHours = (i) => round(i.hours - i.cut);

// 전체 = 내가 소비하는 시간(꼭 쓰는 시간 + 의미 없이 쓰는 시간) + 온전히 내 시간. 되찾는 시간은 내 시간에 이미 들어 있다.
function drawBoard(total, items) {
  const sum = (list, pick) => round(list.reduce((s, i) => s + pick(i), 0));
  const need = sum(items.filter((i) => !i.waste), nowHours);
  const waste = sum(items.filter((i) => i.waste), nowHours);
  const cut = sum(items, (i) => i.cut);
  const busy = usedBy(total, round(need + waste));
  const mine = total - busy;
  const gained = mine - (total - usedBy(total, round(need + waste + cut)));
  setText('spent-hours', `${n(busy)}시간`);
  setText('spent-day', `하루 ${timeText(need + waste)}`);
  setText('spent-parts', `꼭 ${timeText(need)} + ${`의미 없이 ${timeText(waste)}`.replaceAll(' ', '\u00a0')}`);
  setText('gain-hours', `+${n(gained)}시간`);
  setText('gain-day', cut > 0 ? `하루 ${timeText(cut)} 줄여서 ${n(days(gained))}일` : '시간을 줄이면 늘어나요');
  setText('mine-hours', `${n(mine)}시간`);
  setText('mine-day', `하루 ${timeText(24 - need - waste)}`);
  setText('home-mine', $('mine-hours').textContent);
  setText('home-mine-day', $('mine-day').textContent);
  const parts = { need, waste, gain: cut, mine: round(24 - need - waste - cut) };
  for (const [name, hours] of Object.entries(parts)) $('bar').querySelector(`.${name}`).style.flexGrow = Math.max(0, hours);
  return mine;
}

// 항목 줄은 이름이 바뀔 때만 새로 만든다. 그래야 단추를 이어서 눌러도 초점이 남는다.
let rowsKey = '';
let rows = [];
// 누르고 있으면 이어서 바뀐다. 짧게 누르면 한 번만 바뀐다.
function hold(el, run) {
  let timer = 0;
  let repeated = false;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const again = () => {
    if (el.disabled || document.hidden) { stop(); return; }
    repeated = true;
    run();
    timer = setTimeout(again, 110);
  };
  el.addEventListener('pointerdown', (e) => { if (e.button) return; stop(); repeated = false; timer = setTimeout(again, 450); });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(name, stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', () => { stop(); if (!repeated) run(); repeated = false; });
}

function drawSteps(total, age, items, { onStep, onType }) {
  const key = JSON.stringify(items.map((i) => [i.name, i.waste]));
  if (key !== rowsKey) {
    rowsKey = key;
    rows = items.map((i, index) => {
      const li = element('li');
      const button = (text, label, direction) => {
        const el = element('button', text);
        el.type = 'button';
        el.setAttribute('aria-label', `${i.name} ${STEP}분 ${label}`);
        hold(el, () => onStep(index, direction));
        return el;
      };
      const less = button('−', '줄이기', -1);
      const more = button('+', '늘리기', 1);
      const hours = element('span', '', 'shown');
      const now = element('b');
      const type = element('button', '', 'type'); // 가운데 시간을 누르면 분까지 직접 넣는다
      type.type = 'button';
      type.addEventListener('click', () => onType(index));
      const typed = element('span');
      type.append(typed);
      now.append(element('span', '하루 ', 'per'), hours, type);
      const stepper = element('span', '', 'stepper'); // −와 +는 묶음의 '변경'을 눌렀을 때만 보인다
      stepper.append(less, now, more);
      const span = element('small');
      const gain = element('small', '', 'gain');
      const name = element('span', i.name, 'name');
      name.append(span);
      const right = element('span', '', 'time');
      right.append(stepper, gain);
      li.append(name, right);
      return { li, less, more, hours, type, typed, span, gain };
    });
    $('waste-list').replaceChildren(...rows.filter((_, k) => items[k].waste).map((r) => r.li));
    $('need-list').replaceChildren(...rows.filter((_, k) => !items[k].waste).map((r) => r.li));
  }
  const full = sumHours(items) >= 24;
  items.forEach((i, k) => {
    const r = rows[k];
    const now = nowHours(i);
    r.hours.textContent = timeText(now);
    r.typed.textContent = timeText(now);
    r.type.setAttribute('aria-label', `${i.name} 하루 ${timeText(now)}, 직접 넣기`);
    r.span.textContent = `${age}세까지 ${n(usedBy(total, now))}시간`;
    r.gain.textContent = i.cut > 0 ? `${timeText(i.cut)} 줄임` : '';
    r.less.disabled = now <= 0;
    r.more.disabled = i.cut === 0 && full;
  });
}

function drawLikes(mine, likes) {
  $('swap').hidden = likes.length === 0;
  if (!likes.length) return;
  const counted = likes.map((i) => ({ ...i, count: Math.floor(mine / i.hours + 1e-9) }));
  $('swap-list').replaceChildren(...counted.map((i) => row(i.name, `한 ${i.unit}에 ${timeText(i.hours)}`, '', `${n(i.count)}${i.unit}`)));
  setText('swap-from', `온전히 내 시간 ${n(mine)}시간을 한 가지에만 쓴다면`);
}

function drawCounts(now, birth, age) {
  const c = countdowns(now, birth, age);
  setText('counts-from', `내일부터 ${age}세 생일까지`);
  $('counts-list').replaceChildren(
    row('봄', '3월 1일 기준', '', `${n(c.springs)}번`),
    row('주말', '토요일 기준', '', `${n(c.weekends)}번`),
    row('보름달', '', '', `${n(c.moons)}번`),
    row('생일', `${age}세 생일 포함`, '', `${n(c.birthdays)}번`),
  );
}

function drawFills(total, fills, items) {
  const used = fills.filter((i) => i.hours > 0);
  $('fill').hidden = used.length === 0;
  if (!used.length) return;
  const steps = spend(total, used);
  const sum = sumHours(used);
  const free = round(24 - items.reduce((s, i) => s + nowHours(i), 0));
  $('fill-list').replaceChildren(...steps.map((s) => row(s.name, `하루 ${timeText(s.hours)}`, days(s.used) > 0 ? `이어 붙이면 ${n(days(s.used))}일` : '', `${n(s.used)}시간`)));
  setText('fill-note', sum > free
    ? `채우는 시간이 온전히 내 시간보다 하루 ${timeText(sum - free)} 많아요`
    : `빼지 않고 따로 셌어요. 온전히 내 시간 하루 ${timeText(free)} 가운데 ${timeText(sum)}이에요`);
}

let drawn = '';
export function drawExtras(total, settings, now, actions) {
  const key = JSON.stringify([total, now.toDateString(), settings]);
  if (key === drawn) return;
  drawn = key;
  const { items } = settings;
  const mine = drawBoard(total, items);
  drawSteps(total, settings.age, items, actions);
  drawLikes(mine, settings.likes);
  drawCounts(now, settings.birth, settings.age);
  drawFills(total, settings.fills, items);
  $('use').hidden = $('swap').hidden && $('fill').hidden;
}
