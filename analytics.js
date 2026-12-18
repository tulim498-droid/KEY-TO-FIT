/**
 * Key To Fit — Analytics, Validation, Streaks, Badges & Smart Alerts
 *
 * Pure business logic with local-calendar-date accuracy.
 * All messages are general movement prompts only (never medical/health advice).
 */
(function (global) {
  'use strict';

  var MS_PER_DAY = 24 * 60 * 60 * 1000;

  var ALLOWED_ACTIVITIES = [
    'Walking',
    'Cycling',
    'Sports',
    'Running',
    'Strength/Home Workout',
    'Stretching/Mobility',
    'Dance/Cardio',
    'Other Movement'
  ];

  /**
   * Parses a YYYY-MM-DD string into a local Date at midnight, or null if invalid.
   * Rejects non-existent calendar dates such as 2026-02-30.
   * @param {string} isoStr
   * @returns {Date|null}
   */
  function parseLocalDateISO(isoStr) {
    if (typeof isoStr !== 'string') return null;
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoStr.trim());
    if (!match) return null;

    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    var dateObj = new Date(year, month - 1, day);
    if (
      dateObj.getFullYear() !== year ||
      dateObj.getMonth() !== month - 1 ||
      dateObj.getDate() !== day
    ) {
      return null;
    }
    return dateObj;
  }

  /**
   * Returns whole-day difference (toISO - fromISO) using local midnights.
   * @param {string} fromISO
   * @param {string} toISO
   * @returns {number}
   */
  function diffCalendarDays(fromISO, toISO) {
    var fromDate = parseLocalDateISO(fromISO);
    var toDate = parseLocalDateISO(toISO);
    if (!fromDate || !toDate) return NaN;
    var utcFrom = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    var utcTo = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
    return Math.round((utcTo - utcFrom) / MS_PER_DAY);
  }

  /**
   * Formats YYYY-MM-DD into a friendly readable string (e.g. "Dec 17, 2026").
   * @param {string} isoStr
   * @returns {string}
   */
  function formatDisplayDate(isoStr) {
    var d = parseLocalDateISO(isoStr);
    if (!d) return isoStr;
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  /**
   * Strictly validates activity entry form fields (F1 & F3).
   * @param {Object} input
   * @param {string} todayISO
   * @returns {{ valid: boolean, errors: Object, cleaned: Object|null }}
   */
  function validateEntryInput(input, todayISO) {
    var errors = {};
    var dateVal = typeof input.date === 'string' ? input.date.trim() : '';
    var activityVal = typeof input.activity === 'string' ? input.activity.trim() : '';
    var minutesRaw = input.minutes;
    var energyRaw = input.energy;
    var noteVal = typeof input.note === 'string' ? input.note.trim() : '';

    // 1. Date validation
    if (!dateVal) {
      errors.date = 'Date is required.';
    } else {
      var parsedDate = parseLocalDateISO(dateVal);
      if (!parsedDate) {
        errors.date = 'Please enter a valid calendar date (YYYY-MM-DD).';
      } else if (todayISO && dateVal > todayISO) {
        errors.date = 'Date cannot be in the future. Choose today or an earlier date.';
      }
    }

    // 2. Activity validation
    if (!activityVal) {
      errors.activity = 'Please choose an activity type.';
    }

    // 3. Minutes validation (must be positive number)
    var minutesStr = String(minutesRaw === undefined || minutesRaw === null ? '' : minutesRaw).trim();
    var minutesNum = Number(minutesStr);
    if (!minutesStr) {
      errors.minutes = 'Minutes are required.';
    } else if (!Number.isFinite(minutesNum) || minutesNum <= 0) {
      errors.minutes = 'Minutes must be a positive number greater than 0.';
    } else if (minutesNum > 1440) {
      errors.minutes = 'Single-session minutes cannot exceed 1440 (24 hours).';
    }

    // 4. Energy validation (integer 1 to 5)
    var energyStr = String(energyRaw === undefined || energyRaw === null ? '' : energyRaw).trim();
    var energyNum = Number(energyStr);
    if (!energyStr) {
      errors.energy = 'Please select an energy rating from 1 to 5.';
    } else if (!Number.isInteger(energyNum) || energyNum < 1 || energyNum > 5) {
      errors.energy = 'Energy after activity must be a whole number from 1 to 5.';
    }

    var valid = Object.keys(errors).length === 0;
    return {
      valid: valid,
      errors: errors,
      cleaned: valid
        ? {
            date: dateVal,
            activity: activityVal,
            minutes: Math.round(minutesNum * 10) / 10,
            energy: energyNum,
            note: noteVal.slice(0, 240)
          }
        : null
    };
  }

  /**
   * Sorts entries newest-first by date, then by createdAt descending.
   * @param {Array<Object>} entries
   * @returns {Array<Object>}
   */
  function sortEntriesNewestFirst(entries) {
    return entries.slice().sort(function (a, b) {
      if (a.date !== b.date) {
        return b.date.localeCompare(a.date);
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  /**
   * Filters entries by activity, from/to dates, and live search text (F4).
   * @param {Array<Object>} entries
   * @param {Object} filters
   * @returns {Array<Object>}
   */
  function filterEntries(entries, filters) {
    var activity = filters.activity || 'ALL';
    var fromDate = filters.fromDate || '';
    var toDate = filters.toDate || '';
    var search = (filters.search || '').trim().toLowerCase();

    return sortEntriesNewestFirst(entries).filter(function (entry) {
      if (activity !== 'ALL' && entry.activity !== activity) {
        return false;
      }
      if (fromDate && entry.date < fromDate) {
        return false;
      }
      if (toDate && entry.date > toDate) {
        return false;
      }
      if (search) {
        var haystack = (entry.activity + ' ' + (entry.note || '') + ' ' + entry.date).toLowerCase();
        if (haystack.indexOf(search) === -1) {
          return false;
        }
      }
      return true;
    });
  }

  /**
   * Returns entries falling in the current 7-day window: today and the prior 6 days.
   * @param {Array<Object>} entries
   * @param {string} todayISO
   * @param {string} windowStartISO
   * @returns {Array<Object>}
   */
  function getWeeklyEntries(entries, todayISO, windowStartISO) {
    return entries.filter(function (entry) {
      return entry.date >= windowStartISO && entry.date <= todayISO;
    });
  }

  /**
   * Computes current consecutive active-day streak and all-time best streak.
   * @param {Array<Object>} entries
   * @param {string} todayISO
   * @param {string} yesterdayISO
   * @returns {{ currentStreak: number, bestStreak: number, loggedToday: boolean }}
   */
  function computeStreaks(entries, todayISO, yesterdayISO) {
    var dateSet = Object.create(null);
    entries.forEach(function (entry) {
      if (entry.date && entry.date <= todayISO) {
        dateSet[entry.date] = true;
      }
    });

    var uniqueDates = Object.keys(dateSet).sort(); // ascending YYYY-MM-DD
    if (uniqueDates.length === 0) {
      return { currentStreak: 0, bestStreak: 0, loggedToday: false };
    }

    // Best streak across all logged dates
    var bestStreak = 1;
    var running = 1;
    for (var i = 1; i < uniqueDates.length; i++) {
      if (diffCalendarDays(uniqueDates[i - 1], uniqueDates[i]) === 1) {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else {
        running = 1;
      }
    }

    // Current streak: anchored at today if logged today, else yesterday if active yesterday
    var loggedToday = Boolean(dateSet[todayISO]);
    var anchorISO = loggedToday ? todayISO : dateSet[yesterdayISO] ? yesterdayISO : null;
    var currentStreak = 0;

    if (anchorISO) {
      var cursorDate = parseLocalDateISO(anchorISO);
      while (cursorDate) {
        var cursorISO = global.KeyToFitStorage.formatLocalDateISO(cursorDate);
        if (!dateSet[cursorISO]) break;
        currentStreak += 1;
        cursorDate = new Date(
          cursorDate.getFullYear(),
          cursorDate.getMonth(),
          cursorDate.getDate() - 1
        );
      }
    }

    return {
      currentStreak: currentStreak,
      bestStreak: bestStreak,
      loggedToday: loggedToday
    };
  }

  /**
   * Evaluates earned movement badges.
   * @param {Object} stats
   * @returns {Array<Object>}
   */
  function computeBadges(stats) {
    return [
      {
        id: 'first_log',
        icon: '🌱',
        title: 'First Log',
        description: 'Log at least 1 movement session',
        earned: stats.totalEntries >= 1
      },
      {
        id: 'streak_3',
        icon: '🔥',
        title: '3-Day Streak',
        description: 'Move 3 consecutive days',
        earned: stats.bestStreak >= 3 || stats.currentStreak >= 3
      },
      {
        id: 'streak_7',
        icon: '⚡',
        title: '7-Day Streak',
        description: 'Move 7 consecutive days',
        earned: stats.bestStreak >= 7 || stats.currentStreak >= 7
      },
      {
        id: 'goal_crusher',
        icon: '🏆',
        title: 'Goal Crusher',
        description: 'Hit your weekly active-minutes target',
        earned: stats.goal > 0 && stats.weeklyMinutes >= stats.goal
      }
    ];
  }

  /**
   * Computes Smart Alerts (F6):
   * 1) 3-day inactivity alert ("No activity logged for 3 days. Time to move!")
   * 2) Dynamic remaining-minutes alert ("You're X minutes short of this week's goal.")
   *
   * @param {Array<Object>} entries
   * @param {number} weeklyMinutes
   * @param {number} goal
   * @param {string} todayISO
   * @returns {Array<Object>}
   */
  function computeSmartAlerts(entries, weeklyMinutes, goal, todayISO) {
    var alerts = [];
    var pastOrTodayEntries = entries.filter(function (e) {
      return e.date <= todayISO;
    });

    // Alert 1: Inactivity check
    if (pastOrTodayEntries.length === 0) {
      alerts.push({
        type: 'info',
        icon: '👟',
        title: 'Ready for your first movement log!',
        message: 'Take a 10-minute break from sitting and log your first session today.'
      });
    } else {
      var sorted = sortEntriesNewestFirst(pastOrTodayEntries);
      var latestDate = sorted[0].date;
      var daysSinceLast = diffCalendarDays(latestDate, todayISO);

      if (daysSinceLast >= 3) {
        alerts.push({
          type: 'warning',
          icon: '⏰',
          title: 'No activity logged for 3 days. Time to move!',
          message:
            'Your last session was ' +
            daysSinceLast +
            ' days ago (' +
            formatDisplayDate(latestDate) +
            '). Even a short 10-minute walk gets momentum back.'
        });
      } else if (daysSinceLast === 0) {
        alerts.push({
          type: 'success',
          icon: '✅',
          title: 'Daily movement logged today!',
          message: 'Nice consistency — you broke up sitting time today.'
        });
      } else {
        alerts.push({
          type: 'info',
          icon: '🚶',
          title: 'Keep your daily streak moving today',
          message:
            'Your last logged activity was ' +
            (daysSinceLast === 1 ? 'yesterday' : daysSinceLast + ' days ago') +
            '. Add a quick session today to stay on track.'
        });
      }
    }

    // Alert 2: Dynamic remaining-minutes alert toward weekly goal
    var roundedWeekly = Math.round(weeklyMinutes * 10) / 10;
    var shortfall = Math.max(0, Math.round((goal - roundedWeekly) * 10) / 10);

    if (shortfall > 0) {
      alerts.push({
        type: 'warning',
        icon: '🎯',
        title: "You're " + shortfall + " minutes short of this week's goal.",
        message:
          'You have logged ' +
          roundedWeekly +
          ' of ' +
          goal +
          ' target minutes in the last 7 days.'
      });
    } else {
      var surplus = Math.round((roundedWeekly - goal) * 10) / 10;
      alerts.push({
        type: 'success',
        icon: '🏆',
        title: 'Weekly goal reached! (' + roundedWeekly + ' / ' + goal + ' min)',
        message:
          surplus > 0
            ? 'You are ' + surplus + ' minutes ahead of your weekly movement target.'
            : 'You hit your exact weekly movement target!'
      });
    }

    return alerts;
  }

  /**
   * Computes full dashboard, weekly recap, chart totals, streaks, badges, and alerts.
   * @param {Array<Object>} entries
   * @param {number} goal
   * @returns {Object}
   */
  function computeDashboardState(entries, goal) {
    var todayISO = global.KeyToFitStorage.getRelativeLocalDateISO(0);
    var yesterdayISO = global.KeyToFitStorage.getRelativeLocalDateISO(-1);
    var windowStartISO = global.KeyToFitStorage.getRelativeLocalDateISO(-6);

    var weeklyEntries = getWeeklyEntries(entries, todayISO, windowStartISO);

    var weeklyMinutes = 0;
    var energySum = 0;
    var activeDaysMap = Object.create(null);
    var byActivityMap = Object.create(null);

    weeklyEntries.forEach(function (entry) {
      weeklyMinutes += entry.minutes;
      energySum += entry.energy;
      activeDaysMap[entry.date] = true;
      byActivityMap[entry.activity] = (byActivityMap[entry.activity] || 0) + entry.minutes;
    });

    weeklyMinutes = Math.round(weeklyMinutes * 10) / 10;
    var activeDaysCount = Object.keys(activeDaysMap).length;
    var completionPercent = goal > 0 ? Math.min(100, Math.round((weeklyMinutes / goal) * 100)) : 0;
    var rawPercent = goal > 0 ? Math.round((weeklyMinutes / goal) * 100) : 0;

    // Sort activity breakdown descending by minutes
    var activityBreakdown = Object.keys(byActivityMap)
      .map(function (name) {
        return {
          activity: name,
          minutes: Math.round(byActivityMap[name] * 10) / 10
        };
      })
      .sort(function (a, b) {
        return b.minutes - a.minutes;
      });

    var topCategory =
      activityBreakdown.length > 0
        ? activityBreakdown[0].activity + ' (' + activityBreakdown[0].minutes + ' min)'
        : '—';

    var avgEnergy =
      weeklyEntries.length > 0
        ? (energySum / weeklyEntries.length).toFixed(1) + ' / 5'
        : '—';

    var remaining = Math.max(0, Math.round((goal - weeklyMinutes) * 10) / 10);
    var goalStanding =
      remaining > 0
        ? rawPercent + '% complete — ' + remaining + ' min remaining to reach ' + goal + ' min'
        : rawPercent + '% complete — Weekly goal reached (+' + Math.round((weeklyMinutes - goal) * 10) / 10 + ' min)';

    var streaks = computeStreaks(entries, todayISO, yesterdayISO);
    var badges = computeBadges({
      totalEntries: entries.length,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak,
      weeklyMinutes: weeklyMinutes,
      goal: goal
    });

    var alerts = computeSmartAlerts(entries, weeklyMinutes, goal, todayISO);

    return {
      todayISO: todayISO,
      windowStartISO: windowStartISO,
      goal: goal,
      weeklyMinutes: weeklyMinutes,
      activeDaysCount: activeDaysCount,
      completionPercent: completionPercent,
      rawPercent: rawPercent,
      activityBreakdown: activityBreakdown,
      streaks: streaks,
      badges: badges,
      alerts: alerts,
      recap: {
        totalMinutes: weeklyMinutes + ' min',
        activeDays: activeDaysCount + ' of 7 days',
        topCategory: topCategory,
        avgEnergy: avgEnergy,
        goalStanding: goalStanding,
        windowRangeLabel: formatDisplayDate(windowStartISO) + ' – ' + formatDisplayDate(todayISO)
      }
    };
  }

  global.KeyToFitAnalytics = {
    ALLOWED_ACTIVITIES: ALLOWED_ACTIVITIES,
    parseLocalDateISO: parseLocalDateISO,
    diffCalendarDays: diffCalendarDays,
    formatDisplayDate: formatDisplayDate,
    validateEntryInput: validateEntryInput,
    sortEntriesNewestFirst: sortEntriesNewestFirst,
    filterEntries: filterEntries,
    computeStreaks: computeStreaks,
    computeBadges: computeBadges,
    computeSmartAlerts: computeSmartAlerts,
    computeDashboardState: computeDashboardState
  };
})(window);
