// 날짜별 기록의 규칙과 계산. 화면은 log.js에 있다.
// 기록 하나: { m: 헛되이 보낸 분, u: 그날의 평소값(분), f: 평소값으로 채운 날이면 1, p: 항목별 분 }
// 평소값을 날마다 함께 적어 두므로, 나중에 항목을 고쳐도 지난 기록은 바뀌지 않는다.
import { isValidDate, localDate, minutes } from './calc.js';

const DAY = 86400000;
const two = (n) => String(n).padStart(2, '0');
export const keyOf = ({ y, m, d }) => `${y}-${two(m)}-${two(d)}`;
export const todayKey = (now) => keyOf(localDate(now));
export function dateOf(key) {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d };
}
const isKey = (key) => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && isValidDate(dateOf(key));
const time = (key) => Date.parse(`${key}T00:00:00Z`);
export const addDays = (key, n) => new Date(time(key) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((time(to) - time(from)) / DAY);

const isMinutes = (m) => Number.isInteger(m) && m >= 0 && m <= 1440;

// 저장값이나 백업에서 읽는다. 깨진 날만 빼고 나머지는 살린다. 기록이 아니면 null.
export function readLog(raw) {
  if (!raw || !isKey(raw.start) || typeof raw.days !== 'object' || !raw.days) return null;
  const days = {};
  for (const [key, one] of Object.entries(raw.days)) {
    if (!isKey(key) || !isMinutes(one?.m) || !isMinutes(one.u)) continue;
    const parts = one.p && typeof one.p === 'object'
      ? Object.entries(one.p).filter(([, m]) => isMinutes(m)).slice(0, 12) : [];
    days[key] = { m: one.m, u: one.u, ...(one.f === 1 && { f: 1 }), ...(parts.length && { p: Object.fromEntries(parts) }) };
  }
  return { start: raw.start, days };
}

// 두 기록을 합친다. 같은 날은 직접 적은 것을 먼저 쓰고, 둘 다 직접 적었으면 새로 들어온 것을 쓴다.
export function mergeLogs(mine, coming) {
  if (!mine || !coming) return coming ?? mine;
  const days = { ...mine.days };
  for (const [key, one] of Object.entries(coming.days)) {
    if (!days[key] || days[key].f || !one.f) days[key] = one;
  }
  return { start: mine.start < coming.start ? mine.start : coming.start, days };
}

// 평소값: 줄이기 전에 적어 둔 하루 시간. 줄이기로 한 만큼을 뺀 것이 목표다.
export function usual(items) {
  const waste = items.filter((i) => i.waste);
  const sum = (pick) => Math.min(1440, waste.reduce((n, i) => n + pick(i), 0));
  return { usual: sum((i) => minutes(i.hours)), goal: sum((i) => minutes(i.hours - i.cut)), items: waste };
}

// 기준일부터 오늘까지. 적지 않은 날은 0으로 세지 않고 따로 센다.
export function summary(log, today) {
  let wasted = 0;
  let saved = 0;
  let recorded = 0;
  let filled = 0;
  const missing = []; // 어제까지 빠뜨린 날
  for (let key = log.start; key <= today; key = addDays(key, 1)) {
    const one = log.days[key];
    if (one) {
      wasted += one.m;
      saved += one.u - one.m;
      recorded += 1;
      if (one.f) filled += 1;
    } else if (key < today) missing.push(key);
  }
  return { wasted, saved, recorded, filled, missing };
}

/* ---------- 위젯과 주고받는 글자 ---------- */
// 날짜는 1970-01-01부터 센 날수, 고친 때(stamp)는 초를 36진수로 적는다.
// 위젯 → 웹앱: "20811.180.t7k2m1,..." (위젯에서 직접 적은 날만)
// 웹앱 → 위젯: "생일시계 기록 u=평소값 t=누적 s=받은 마지막 때 20811=180 ..." (최근 14일)
const SENT_DAYS = 14;
const dayNumber = (key) => time(key) / DAY;
const isStamp = (n) => Number.isSafeInteger(n) && n >= 0;

export function readSeen(raw) {
  const days = Object.entries(raw?.days ?? {}).filter(([key, n]) => isKey(key) && isStamp(n));
  return { after: isStamp(raw?.after) ? raw.after : 0, days: Object.fromEntries(days) };
}
export const stampsOf = (seen) => [seen.after, ...Object.values(seen.days)];
// 이미 받은 것과 깨진 것, 앞날의 것은 뺀다.
export function fromWidget(value, seen, today) {
  return value.split(',').slice(0, 60).flatMap((part) => {
    const [, day, m, at] = part.match(/^(\d{5})\.(\d{1,4})\.([0-9a-z]{6,7})$/) ?? [];
    if (!day || !isMinutes(Number(m))) return [];
    const key = addDays('1970-01-01', Number(day));
    const stamp = parseInt(at, 36);
    return key <= today && stamp > Math.max(seen.after, seen.days[key] ?? 0) ? [{ key, m: Number(m), stamp }] : [];
  });
}
// 웹앱에서 받아 간 기록을 위젯이 돌려준 것. 저장이 빈 브라우저에서만 쓴다.
export function readHad(parts, u, today) {
  const days = parts.slice(0, 120).flatMap((part) => {
    const [, day, m] = part.match(/^h(\d{5})\.(\d{1,4})$/) ?? [];
    const key = day && addDays('1970-01-01', Number(day));
    return key && key <= today && isMinutes(Number(m)) ? [[key, { m: Number(m), u }]] : [];
  });
  return days.length ? readLog({ start: days.map(([key]) => key).sort()[0], days: Object.fromEntries(days) }) : null;
}
export function markSeen(seen, found) {
  return { ...seen, days: { ...seen.days, ...Object.fromEntries(found.map((f) => [f.key, f.stamp])) } };
}
export function toWidget(log, plan, seen, today) {
  const last = Math.max(...stampsOf(seen));
  const days = Array.from({ length: SENT_DAYS }, (_, i) => addDays(today, i - SENT_DAYS + 1)).filter((k) => log.days[k] && k >= log.start);
  return [`생일시계 기록 u=${plan} t=${summary(log, today).wasted} s=${last.toString(36)}`, ...days.map((k) => `${dayNumber(k)}=${log.days[k].m}`)].join(' ');
}
