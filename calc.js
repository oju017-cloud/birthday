// 날짜 계산은 이 파일에만 둔다. 날짜는 { y, m, d }, m은 1~12.
export const MIN_YEAR = 1900;
export const MAX_AGE = 120;

const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayNumber = ({ y, m, d }) => Date.UTC(y, m - 1, d) / 86400000;

export const compareDates = (a, b) => dayNumber(a) - dayNumber(b);
export const localDate = (now) => ({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });

export function isValidDate({ y, m, d }) {
  return [y, m, d].every(Number.isInteger) && y >= MIN_YEAR && y <= 9999
    && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export const isValidBirth = (birth, now) =>
  isValidDate(birth) && compareDates(birth, localDate(now)) <= 0;

export const isValidAge = (age) => Number.isInteger(age) && age >= 1 && age <= MAX_AGE;

export function birthdayAt(birth, age) {
  const y = birth.y + age;
  return { y, m: birth.m, d: Math.min(birth.d, daysInMonth(y, birth.m)) };
}

function addMonths({ y, m, d }, n) {
  const i = y * 12 + (m - 1) + n;
  const year = Math.floor(i / 12);
  const month = (i % 12) + 1;
  return { y: year, m: month, d: Math.min(d, daysInMonth(year, month)) };
}

export function monthsBetween(from, to) {
  const n = (to.y - from.y) * 12 + (to.m - from.m);
  return compareDates(addMonths(from, n), to) > 0 ? n - 1 : n;
}

// 목표일 0시는 휴대폰에 설정된 시간대를 따른다.
export function remaining(now, target) {
  const today = localDate(now);
  const days = compareDates(target, today);
  if (days < 0) return { state: 'past' };
  if (days === 0) return { state: 'today' };
  const ms = new Date(target.y, target.m - 1, target.d).getTime() - now.getTime();
  return {
    state: 'before',
    months: monthsBetween(today, target),
    days,
    hours: Math.floor(ms / 3600000),
    seconds: Math.ceil(ms / 1000),
  };
}

// 남은 초를 시간·분·초 칸으로 나눈다. 세 칸을 합치면 늘 전체 초와 같다.
export const splitSeconds = (total) => ({
  h: Math.floor(total / 3600), m: Math.floor(total / 60) % 60, s: total % 60,
});

// 하루에 쓰는 시간. 소수 오차를 피하려고 0.01시간을 1로 세어 더한다.
const DAY_UNITS = 1440;
// 시간은 '시간' 단위로 저장하고, 셀 때는 1분 단위로 맞춘다.
export const minutes = (hours) => Math.round(hours * 60);
export const toMinute = (hours) => minutes(hours) / 60;
export const sumHours = (items) => items.reduce((n, { hours }) => n + minutes(hours), 0) / 60;

// 남은 시간에서 항목을 차례로 뺀다. 누적 합으로 반올림해서 하루 24시간을 다 쓰면 정확히 0이 된다.
export function spend(total, items) {
  let sum = 0;
  let left = total;
  return items.map(({ name, hours }) => {
    sum += minutes(hours);
    const after = total - Math.round((total * sum) / DAY_UNITS);
    const used = left - after;
    left = after;
    return { name, hours, used, left };
  });
}

// 보름달이 되는 순간(UTC, 밀리초). k는 2000년 1월 삭부터 센 달의 번호 + 0.5.
// Jean Meeus, Astronomical Algorithms 49장의 식에서 큰 항만 썼다. 몇 분쯤 어긋날 수 있다.
function fullMoon(k) {
  const T = k / 1236.85;
  const sin = (degrees) => Math.sin((degrees * Math.PI) / 180);
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T;
  const N = 201.5643 + 385.81693528 * k + 0.0107582 * T * T;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T;
  const O = 124.7746 - 1.56375588 * k + 0.0020672 * T * T;
  const day = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T
    - 0.40614 * sin(N) + 0.17302 * E * sin(M) + 0.01614 * sin(2 * N) + 0.01043 * sin(2 * F)
    + 0.00734 * E * sin(N - M) - 0.00515 * E * sin(N + M) + 0.00209 * E * E * sin(2 * M)
    - 0.00111 * sin(N - 2 * F) - 0.00057 * sin(N + 2 * F) + 0.00056 * E * sin(2 * N + M)
    - 0.00042 * sin(3 * N) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
    - 0.00024 * E * sin(2 * N - M) - 0.00017 * sin(O);
  return (day - 2440587.5) * 86400000;
}

// from 다음 날부터 to까지(to 포함) 뜨는 보름달. 날짜는 휴대폰 시간대를 따른다.
export function fullMoons(from, to) {
  const guess = (Date.UTC(from.y, from.m - 1, from.d) - Date.UTC(2000, 0, 6)) / 86400000 / 29.530588861;
  const list = [];
  for (let k = Math.floor(guess) - 1.5; ; k += 1) {
    const time = fullMoon(k);
    const date = localDate(new Date(time));
    if (compareDates(date, to) > 0) return list;
    if (compareDates(date, from) > 0) list.push(time);
  }
}

// 내일부터 목표 생일까지(그날 포함) 맞을 봄(3월 1일), 주말(토요일), 보름달, 생일의 횟수.
export function countdowns(now, birth, age) {
  const today = localDate(now);
  const target = birthdayAt(birth, age);
  const yearly = (dateIn) => {
    let count = 0;
    for (let y = today.y; y <= target.y; y += 1) {
      const date = dateIn(y);
      if (compareDates(date, today) > 0 && compareDates(date, target) <= 0) count += 1;
    }
    return count;
  };
  // 1970년 1월 3일이 토요일이다.
  const saturdays = (date) => Math.floor((dayNumber(date) - 2) / 7);
  return {
    springs: yearly((y) => ({ y, m: 3, d: 1 })),
    weekends: saturdays(target) - saturdays(today),
    moons: fullMoons(today, target).length,
    birthdays: yearly((y) => birthdayAt(birth, y - birth.y)),
  };
}
