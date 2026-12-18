/**
 * utils.js
 * Date utilities (strictly local calendar dates to prevent UTC timezone shifts),
 * strict input validation for activity entries, and DOM escaping helpers.
 */

export const ACTIVITY_TYPES = [
  'Walking',
  'Running',
  'Cycling',
  'Sports',
  'Strength / Home Workout',
  'Stretching / Mobility',
  'Yoga',
  'Dancing',
  'Swimming',
  'Other',
];

/**
 * Returns today's local calendar date in YYYY-MM-DD format.
 * @param {Date} [referenceDate=new Date()]
 * @returns {string}
 */
export function getLocalDateISO(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD string into a local Date at midnight, or returns null if invalid.
 * Validates real calendar dates (e.g., rejects 2026-02-30).
 * @param {string} isoString
 * @returns {Date|null}
 */
export function parseLocalDateISO(isoString) {
  if (typeof isoString !== 'string') return null;
  const trimmed = isoString.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Adds a signed number of calendar days to a YYYY-MM-DD string and returns YYYY-MM-DD.
 * @param {string} isoString
 * @param {number} offsetDays
 * @returns {string}
 */
export function addDaysISO(isoString, offsetDays) {
  const date = parseLocalDateISO(isoString);
  if (!date) return isoString;
  date.setDate(date.getDate() + offsetDays);
  return getLocalDateISO(date);
}

/**
 * Computes whole calendar day difference (dateB - dateA) in local calendar days.
 * Positive if dateB is after dateA.
 * @param {string} isoA
 * @param {string} isoB
 * @returns {number}
 */
export function diffCalendarDays(isoA, isoB) {
  const a = parseLocalDateISO(isoA);
  const b = parseLocalDateISO(isoB);
  if (!a || !b) return NaN;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

/**
 * Formats a YYYY-MM-DD string for readable display (e.g., "Thu, Dec 17, 2026").
 * @param {string} isoString
 * @returns {string}
 */
export function formatDisplayDate(isoString) {
  const date = parseLocalDateISO(isoString);
  if (!date) return isoString;
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Returns the inclusive [startISO, endISO] bounds for the "Last 7 days" window
 * defined as today and the prior 6 days.
 * @param {string} [todayISO=getLocalDateISO()]
 * @returns {{ startISO: string, endISO: string, days: string[] }}
 */
export function getLast7DaysWindow(todayISO = getLocalDateISO()) {
  const startISO = addDaysISO(todayISO, -6);
  const days = [];
  for (let i = -6; i <= 0; i++) {
    days.push(addDaysISO(todayISO, i));
  }
  return { startISO, endISO: todayISO, days };
}

/**
 * Strictly validates an activity entry payload.
 * Rejects blank required fields, invalid/future dates, non-positive minutes,
 * and energy ratings outside 1..5.
 * @param {{ date: string, activity: string, minutes: unknown, energy: unknown, note?: string }} input
 * @param {string} [todayISO=getLocalDateISO()]
 * @returns {{ valid: boolean, errors: Record<string, string>, cleaned?: object }}
 */
export function validateActivityEntry(input, todayISO = getLocalDateISO()) {
  const errors = {};

  const dateStr = typeof input.date === 'string' ? input.date.trim() : '';
  const parsedDate = parseLocalDateISO(dateStr);
  if (!dateStr) {
    errors.date = 'Please select an activity date.';
  } else if (!parsedDate) {
    errors.date = 'Please enter a valid calendar date (YYYY-MM-DD).';
  } else if (diffCalendarDays(dateStr, todayISO) < 0) {
    errors.date = 'Date cannot be in the future. Log movement for today or an earlier day.';
  }

  const activityStr = typeof input.activity === 'string' ? input.activity.trim() : '';
  if (!activityStr) {
    errors.activity = 'Please choose an activity type.';
  }

  const rawMinutes = input.minutes;
  const minutesStr = String(rawMinutes ?? '').trim();
  const minutesNum = Number(minutesStr);
  if (!minutesStr) {
    errors.minutes = 'Please enter how many minutes you moved.';
  } else if (!Number.isFinite(minutesNum) || minutesNum <= 0) {
    errors.minutes = 'Minutes must be a positive number greater than 0.';
  } else if (minutesNum > 1440) {
    errors.minutes = 'Minutes cannot exceed 1,440 (24 hours) for a single entry.';
  }

  const rawEnergy = input.energy;
  const energyStr = String(rawEnergy ?? '').trim();
  const energyNum = Number(energyStr);
  if (!energyStr) {
    errors.energy = 'Please select your post-activity energy level (1–5).';
  } else if (!Number.isInteger(energyNum) || energyNum < 1 || energyNum > 5) {
    errors.energy = 'Energy after activity must be a whole number from 1 to 5.';
  }

  const noteStr = typeof input.note === 'string' ? input.note.trim() : '';
  if (noteStr.length > 240) {
    errors.note = 'Note must be 240 characters or fewer.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    cleaned: {
      date: dateStr,
      activity: activityStr,
      minutes: Math.round(minutesNum * 10) / 10,
      energy: energyNum,
      note: noteStr,
    },
  };
}

/**
 * Validates a weekly active-minutes goal.
 * @param {unknown} rawGoal
 * @returns {{ valid: boolean, error?: string, value?: number }}
 */
export function validateWeeklyGoal(rawGoal) {
  const goalStr = String(rawGoal ?? '').trim();
  const goalNum = Number(goalStr);
  if (!goalStr || !Number.isFinite(goalNum) || goalNum <= 0) {
    return { valid: false, error: 'Weekly goal must be a positive number of minutes.' };
  }
  if (goalNum > 10080) {
    return { valid: false, error: 'Weekly goal cannot exceed 10,080 minutes (7 days).' };
  }
  return { valid: true, value: Math.round(goalNum) };
}

/**
 * Generates a unique ID without external dependencies.
 * @returns {string}
 */
export function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ktf_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Escapes HTML special characters for safe rendering.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
