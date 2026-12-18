/**
 * Key To Fit — Local Storage & Fictional Sample Data Module
 *
 * Persists all activity logs, weekly goal, and recent heart-rate checks
 * strictly inside the browser's localStorage. Zero external servers or accounts.
 */
(function (global) {
  'use strict';

  var STORAGE_KEYS = {
    ENTRIES: 'keyToFit.entries.v1',
    GOAL: 'keyToFit.goal.v1',
    HR_READINGS: 'keyToFit.hrReadings.v1'
  };

  var DEFAULT_GOAL = 150;

  /**
   * Formats a local Date object into YYYY-MM-DD without UTC timezone drift.
   * @param {Date} dateObj
   * @returns {string}
   */
  function formatLocalDateISO(dateObj) {
    var y = dateObj.getFullYear();
    var m = String(dateObj.getMonth() + 1).padStart(2, '0');
    var d = String(dateObj.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  /**
   * Returns a YYYY-MM-DD string offset by `offsetDays` from local today.
   * @param {number} offsetDays
   * @returns {string}
   */
  function getRelativeLocalDateISO(offsetDays) {
    var now = new Date();
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
    return formatLocalDateISO(d);
  }

  /**
   * Generates a unique client-side ID for each activity entry.
   * @returns {string}
   */
  function generateId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'ktf-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }

  function safeGetItem(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function safeSetItem(key, value) {
    try {
      global.localStorage.setItem(key, value);
      return true;
    } catch (err) {
      return false;
    }
  }

  function safeRemoveItem(key) {
    try {
      global.localStorage.removeItem(key);
    } catch (err) {
      // Ignore storage access errors in restricted modes
    }
  }

  /**
   * Loads saved activity entries from localStorage.
   * @returns {Array<Object>}
   */
  function loadEntries() {
    var raw = safeGetItem(STORAGE_KEYS.ENTRIES);
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (item) {
        return (
          item &&
          typeof item.id === 'string' &&
          typeof item.date === 'string' &&
          typeof item.activity === 'string' &&
          typeof item.minutes === 'number' &&
          item.minutes > 0 &&
          typeof item.energy === 'number' &&
          item.energy >= 1 &&
          item.energy <= 5
        );
      });
    } catch (err) {
      return [];
    }
  }

  /**
   * Saves activity entries array to localStorage.
   * @param {Array<Object>} entries
   */
  function saveEntries(entries) {
    safeSetItem(STORAGE_KEYS.ENTRIES, JSON.stringify(entries));
  }

  /**
   * Loads the user's weekly active-minutes goal from localStorage.
   * @returns {number}
   */
  function loadGoal() {
    var raw = safeGetItem(STORAGE_KEYS.GOAL);
    if (!raw) return DEFAULT_GOAL;
    var num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return DEFAULT_GOAL;
    return Math.round(num);
  }

  /**
   * Persists the weekly active-minutes goal.
   * @param {number} goalMinutes
   */
  function saveGoal(goalMinutes) {
    safeSetItem(STORAGE_KEYS.GOAL, String(Math.round(goalMinutes)));
  }

  /**
   * Loads recent local heart-rate checks (informational only).
   * @returns {Array<Object>}
   */
  function loadHrReadings() {
    var raw = safeGetItem(STORAGE_KEYS.HR_READINGS);
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
    } catch (err) {
      return [];
    }
  }

  /**
   * Saves up to 5 recent heart-rate readings locally.
   * @param {Array<Object>} readings
   */
  function saveHrReadings(readings) {
    safeSetItem(STORAGE_KEYS.HR_READINGS, JSON.stringify(readings.slice(0, 5)));
  }

  /**
   * Clears all Key To Fit data from localStorage.
   */
  function clearAllData() {
    safeRemoveItem(STORAGE_KEYS.ENTRIES);
    safeRemoveItem(STORAGE_KEYS.GOAL);
    safeRemoveItem(STORAGE_KEYS.HR_READINGS);
  }

  /**
   * Builds fictional student movement sample entries relative to today's local date.
   * Contains zero real personal data, credentials, or external identifiers.
   * @returns {Array<Object>}
   */
  function createSampleEntries() {
    var now = Date.now();
    return [
      {
        id: generateId(),
        date: getRelativeLocalDateISO(0),
        activity: 'Walking',
        minutes: 20,
        energy: 4,
        note: 'Brisk campus walk between afternoon study sessions',
        createdAt: now - 1000
      },
      {
        id: generateId(),
        date: getRelativeLocalDateISO(-1),
        activity: 'Strength/Home Workout',
        minutes: 30,
        energy: 5,
        note: 'Dorm bodyweight circuit after finishing lab notes',
        createdAt: now - 2000
      },
      {
        id: generateId(),
        date: getRelativeLocalDateISO(-2),
        activity: 'Cycling',
        minutes: 25,
        energy: 4,
        note: 'Evening loop around the library quad',
        createdAt: now - 3000
      },
      {
        id: generateId(),
        date: getRelativeLocalDateISO(-4),
        activity: 'Running',
        minutes: 20,
        energy: 4,
        note: 'Easy pace jog to break up long sitting blocks',
        createdAt: now - 4000
      },
      {
        id: generateId(),
        date: getRelativeLocalDateISO(-5),
        activity: 'Stretching/Mobility',
        minutes: 15,
        energy: 3,
        note: 'Post-lecture shoulder and lower-back stretch',
        createdAt: now - 5000
      },
      {
        id: generateId(),
        date: getRelativeLocalDateISO(-8),
        activity: 'Sports',
        minutes: 35,
        energy: 5,
        note: 'Pickup basketball game at the student rec court',
        createdAt: now - 6000
      }
    ];
  }

  global.KeyToFitStorage = {
    DEFAULT_GOAL: DEFAULT_GOAL,
    formatLocalDateISO: formatLocalDateISO,
    getRelativeLocalDateISO: getRelativeLocalDateISO,
    generateId: generateId,
    loadEntries: loadEntries,
    saveEntries: saveEntries,
    loadGoal: loadGoal,
    saveGoal: saveGoal,
    loadHrReadings: loadHrReadings,
    saveHrReadings: saveHrReadings,
    clearAllData: clearAllData,
    createSampleEntries: createSampleEntries
  };
})(window);
