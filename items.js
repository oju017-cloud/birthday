// 고칠 수 있는 목록: 꼭 쓰는 시간, 의미 없이 쓰는 시간, 채우는 시간, 좋아하는 일. 규칙과 설정 화면의 입력 줄을 함께 둔다.
import { minutes, sumHours, toMinute } from './calc.js';

const NAME_MAX = 16;
const UNIT_MAX = 3;
export const cut = (text, max) => [...text.trim()].slice(0, max).join('');
const comma = new Intl.NumberFormat('ko-KR');
// 하루 시간을 '1시간 20분'처럼 적는다.
export function timeText(hours) {
  const all = minutes(hours);
  const h = Math.floor(all / 60);
  const m = all % 60;
  if (!h) return `${m}분`;
  return `${comma.format(h)}시간${m ? ` ${m}분` : ''}`;
}
export const element = (tag, text = '', className = '') => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
};

// limit이 있으면 모두 합쳐 그 시간을 넘지 못한다. unit이 있으면 '편', '번'처럼 세는 말을 함께 적는다.
export const RULES = {
  items: { max: 24, limit: 24, most: 24 }, // 저장할 때는 need와 waste를 한 목록으로 둔다
  need: { max: 12, limit: 24, most: 24, sample: '예: 출퇴근' },
  waste: { max: 12, limit: 24, most: 24, sample: '예: 멍하니 있기' },
  fills: { max: 6, limit: 24, most: 24, sample: '예: 가족과' },
  likes: { max: 6, unit: true, positive: true, most: 99, sample: '예: 등산' },
};

const BASIC = [
  { name: '자는 시간', hours: 8 },
  { name: '식사', hours: 2 },
  { name: '씻기와 준비', hours: 1 },
];
const FUN = [
  { name: '휴대폰 보는 시간', hours: 2, waste: true, cut: 1 },
  { name: '뭐 먹을지 고민하는 시간', hours: 0.5, waste: true },
  { name: '5분만 더 누워 있기', hours: 0.5, waste: true },
  { name: 'TV 채널 돌리기', hours: 1, waste: true },
  { name: '걱정하는 시간', hours: 0.5, waste: true },
];
export const DEFAULTS = {
  items: [...BASIC, ...FUN],
  fills: [{ name: '가족과', hours: 1 }, { name: '취미', hours: 1 }],
  likes: [
    { name: '영화', hours: 2, unit: '편' },
    { name: '산책', hours: 1, unit: '번' },
    { name: '책', hours: 6, unit: '권' },
  ],
};

const hoursOk = (h, rule) => Number.isFinite(h) && h <= rule.most && (rule.positive ? h > 0 : h >= 0);

// 저장값이 없거나 깨졌으면 기본 목록을 쓴다.
export function readList(kind, list) {
  const rule = RULES[kind];
  const ok = Array.isArray(list) && list.length <= rule.max
    && list.every((i) => typeof i?.name === 'string' && i.name.trim() && hoursOk(i.hours, rule))
    && !(sumHours(list) > (rule.limit ?? Infinity));
  return (ok ? list : DEFAULTS[kind]).map((i) => ({
    name: cut(i.name, NAME_MAX),
    // 꼭 쓰는 시간은 줄이는 대상이 아니다. 예전에 줄여 둔 값은 그대로 하루 시간으로 삼는다.
    hours: kind === 'items' && i.waste !== true && i.cut > 0 ? Math.max(0, toMinute(i.hours - i.cut)) : i.hours,
    ...(rule.unit && { unit: cut(String(i.unit ?? ''), UNIT_MAX) || '번' }),
    ...(kind === 'items' && { waste: i.waste === true, cut: i.waste === true && i.cut > 0 ? Math.min(i.cut, i.hours) : 0 }),
  }));
}

// 형식 3부터 항목마다 '의미 없이 쓰는 시간'인지와 줄인 시간을 함께 저장한다. 예전 저장값은 이름으로 나눈다.
export function upgradeItems(items, pick) {
  const target = typeof pick?.name === 'string' && pick.cut > 0 ? pick : { name: FUN[0].name, cut: FUN[0].cut };
  return items.map((i) => {
    const waste = FUN.some((one) => one.name === i.name);
    return { ...i, waste, cut: waste && i.name === target.name ? Math.min(target.cut, i.hours) : 0 };
  });
}

// 지금 하루 시간을 next로 맞춘다. 처음 시간보다 줄인 만큼이 되찾는 시간(cut)이고, 처음 시간을 넘기면 처음 시간 자체가 늘어난다.
// 꼭 쓰는 시간은 줄여도 되찾은 시간으로 세지 않고, 하루 시간 자체를 바꾼다.
export function setTime(item, next, room) {
  const now = toMinute(Math.min(Math.max(0, next), item.hours + room));
  if (item.waste && minutes(now) <= minutes(item.hours)) return { ...item, cut: toMinute(item.hours - now) };
  return { ...item, hours: now, cut: 0 };
}

// 한 번에 5분씩, 5분 눈금에 맞춰 늘리고 줄인다.
export const STEP = 5;
export function step(item, direction, room) {
  const now = minutes(item.hours - item.cut) / STEP;
  return setTime(item, ((direction > 0 ? Math.floor(now) + 1 : Math.ceil(now) - 1) * STEP) / 60, room);
}

// 예전에 저장한 항목 뒤에 재미 항목을 한 번만 더한다. 저장한 이름과 시간은 바꾸지 않고, 하루 24시간을 넘으면 더하지 않는다.
export function addFun(items) {
  const all = [...items];
  for (const one of FUN) {
    const known = all.some((i) => i.name === one.name);
    if (!known && all.length < RULES.items.max && sumHours([...all, one]) <= 24) all.push(one);
  }
  return all;
}

// 시간 칸과 분 칸을 합친다. 한 칸은 비워도 되고, 시간 칸에는 1.5처럼 넣어도 된다.
export function readTime(hourText, minuteText) {
  const h = hourText.trim();
  const m = minuteText.trim();
  if (!h && !m) return NaN;
  if (!/^(\d{1,2}([.,]\d{1,2})?)?$/.test(h) || !/^(\d|[0-5]\d)?$/.test(m)) return NaN;
  return toMinute(Number(h.replace(',', '.')) + Number(m) / 60);
}
export function timeParts(hours) {
  if (hours === '') return ['', ''];
  const all = minutes(hours);
  return [all >= 60 || all === 0 ? String(Math.floor(all / 60)) : '', all % 60 ? String(all % 60) : ''];
}

function input(className, value, label, maxLength, errorId) {
  const el = element('input', '', className);
  el.maxLength = maxLength;
  el.value = value;
  el.setAttribute('aria-label', label);
  el.setAttribute('aria-describedby', errorId);
  return el;
}

// 설정 화면의 목록 하나. 화면에는 #kind, #kind-add, #kind-error가 있어야 하고, #kind-sum과 #kind-count는 있으면 쓴다.
export function createEditor(kind, summary) {
  const rule = RULES[kind];
  const list = document.getElementById(kind);
  const [add, sum, error, count] = ['add', 'sum', 'error', 'count'].map((part) => document.getElementById(`${kind}-${part}`));

  function showError(message, field) {
    error.textContent = message;
    for (const el of list.querySelectorAll('input')) el.setAttribute('aria-invalid', String(el === field));
  }

  function read() {
    const rows = [...list.children]
      .map((li) => ({ li, name: li.querySelector('.item-name'), hours: li.querySelector('.item-hours'), mins: li.querySelector('.item-mins'), unit: li.querySelector('.item-unit') }))
      .filter((r) => r.name.value.trim() || r.hours.value.trim() || r.mins.value.trim()); // 빈 줄은 없는 것으로 본다
    for (const { name, hours, mins } of rows) {
      if (!name.value.trim()) return { field: name, message: '항목 이름을 넣어 주세요' };
      if (!hoursOk(readTime(hours.value, mins.value), rule)) {
        const range = rule.positive ? `1분부터 ${rule.most}시간까지` : `0분부터 ${rule.most}시간까지`;
        return { field: /^\d?\d?$/.test(hours.value.trim()) && mins.value.trim() ? mins : hours, message: `'${name.value.trim()}'의 시간은 ${range} 넣을 수 있어요. 분은 0부터 59까지예요` };
      }
    }
    const items = rows.map(({ li, name, hours, mins, unit }) => ({
      name: cut(name.value, NAME_MAX), hours: readTime(hours.value, mins.value), ...(li.dataset.cut && { cut: Number(li.dataset.cut) }), ...(unit && { unit: cut(unit.value, UNIT_MAX) || '번' }),
    }));
    const total = sumHours(items);
    if (total > (rule.limit ?? Infinity)) {
      return {
        field: rows.at(-1).hours,
        message: `하루는 24시간인데 합치면 ${timeText(total)}이에요. ${timeText(total - 24)}을 줄여 주세요`,
      };
    }
    return { items };
  }

  function changed() {
    showError('');
    const { items } = read();
    const text = items && summary ? summary(items) : '';
    if (sum && sum.textContent !== text) sum.textContent = text;
    if (count) count.textContent = `${list.children.length}개`;
    add.hidden = list.children.length >= rule.max;
  }

  function addRow({ name, hours, unit = '', cut: less }) {
    const li = element('li');
    if (less) li.dataset.cut = less; // 이름이나 시간을 고쳐도 줄인 시간을 잊지 않는다
    const nameInput = input('item-name', name, '항목 이름', NAME_MAX, error.id);
    nameInput.placeholder = rule.sample;
    const hoursInput = input('item-hours', timeParts(hours)[0], rule.unit ? '한 번에 걸리는 시간' : '하루 시간', 5, error.id);
    hoursInput.inputMode = 'decimal';
    const minsInput = input('item-mins', timeParts(hours)[1], rule.unit ? '한 번에 걸리는 분' : '하루 분', 2, error.id);
    minsInput.inputMode = 'numeric';
    const wrap = element('span', '', 'hours');
    wrap.append(hoursInput, element('span', '시간'), minsInput, element('span', '분'));
    li.append(nameInput, wrap);
    if (rule.unit) {
      const unitInput = input('item-unit', unit, '세는 말', UNIT_MAX, error.id);
      unitInput.placeholder = '번';
      li.append(unitInput);
    }
    const remove = element('button', '✕', 'text-button danger');
    remove.type = 'button';
    const label = () => remove.setAttribute('aria-label', `${nameInput.value.trim() || '빈 항목'} 지우기`);
    label();
    nameInput.addEventListener('input', label);
    li.addEventListener('input', changed);
    remove.addEventListener('click', () => { li.remove(); changed(); add.focus(); });
    li.append(remove);
    list.append(li);
    return nameInput;
  }

  add.addEventListener('click', () => { addRow({ name: '', hours: '' }).focus(); changed(); });
  return {
    read,
    showError,
    fill(items) { list.replaceChildren(); items.forEach(addRow); changed(); },
  };
}
