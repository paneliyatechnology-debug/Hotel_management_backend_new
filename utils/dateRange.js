/**
 * Resolve a named dashboard date range to concrete start and end timestamps.
 * Ranges are calendar-based in the server's local time.
 */

const DATE_RANGES = ['today', 'this_week', 'this_month', 'this_year'];

/**
 * @param {Date} value
 * @returns {Date}
 */
const startOfDay = (value) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

/**
 * Exclusive end of the calendar day (start of the next day).
 * @param {Date} value
 * @returns {Date}
 */
const endOfDayExclusive = (value) => {
  const date = startOfDay(value);
  date.setDate(date.getDate() + 1);
  return date;
};

/**
 * @param {string} [dateRange='this_month']
 * @param {Date} [now=new Date()]
 * @returns {{ key: string, from: Date, to: Date, todayFrom: Date, todayTo: Date }}
 */
const resolveDateRange = (dateRange = 'this_month', now = new Date()) => {
  const key = String(dateRange || 'this_month').trim().toLowerCase();
  const rangeKey = DATE_RANGES.includes(key) ? key : 'this_month';
  const todayFrom = startOfDay(now);
  // Exclusive end of today. Using the end of the day (not "now") keeps the whole
  // current day inside this_week / this_month / this_year without clock-skew gaps.
  const todayTo = endOfDayExclusive(now);
  const to = todayTo;

  let from = startOfDay(now);

  if (rangeKey === 'this_week') {
    // Monday as the first day of the week.
    const day = from.getDay();
    const daysFromMonday = day === 0 ? 6 : day - 1;
    from.setDate(from.getDate() - daysFromMonday);
  } else if (rangeKey === 'this_month') {
    from = new Date(from.getFullYear(), from.getMonth(), 1);
  } else if (rangeKey === 'this_year') {
    from = new Date(from.getFullYear(), 0, 1);
  }

  return { key: rangeKey, from, to, todayFrom, todayTo };
};

/**
 * Local calendar date as YYYY-MM-DD.
 * @param {Date} value
 * @returns {string}
 */
const toDateKey = (value) => {
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Normalize MySQL DATE / Date / ISO values to YYYY-MM-DD.
 * Do not use String(date).slice(0, 10) — Date objects become "Wed Dec 0…".
 * @param {Date|string|number|null|undefined} value
 * @returns {string}
 */
const toSqlDate = (value) => {
  if (value == null || value === '') return '';

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match && !trimmed.includes('T') && !trimmed.includes(' ')) {
      return match[1];
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatSqlDate(parsed);
    }
    return match ? match[1] : '';
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatSqlDate(value);
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) return formatSqlDate(parsed);
  return '';
};

/**
 * @param {Date} date
 * @returns {string}
 */
const formatSqlDate = (date) => {
  // Midnight UTC → use UTC calendar day (common mysql2 DATE inflation).
  if (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  ) {
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
  }
  // Offset midnights (e.g. 18:30Z for IST) → local calendar day.
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

/**
 * The seven days of the current calendar week, Monday first, including days still to come.
 * @param {Date} [now=new Date()]
 * @returns {Date[]} Start of each day
 */
const getCurrentWeekDays = (now = new Date()) => {
  const monday = startOfDay(now);
  const daysFromMonday = monday.getDay() === 0 ? 6 : monday.getDay() - 1;
  monday.setDate(monday.getDate() - daysFromMonday);

  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return day;
  });
};

/**
 * Round a money value to 2 decimal places.
 * @param {*} value
 * @returns {number}
 */
const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * Round a percentage to 2 decimal places.
 * @param {*} value
 * @returns {number}
 */
const percent = (value) => Math.round((Number(value) || 0) * 100) / 100;

module.exports = {
  DATE_RANGES,
  resolveDateRange,
  toDateKey,
  toSqlDate,
  getCurrentWeekDays,
  money,
  percent,
};
