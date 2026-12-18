/**
 * Key To Fit — Activity Breakdown Chart Renderer
 *
 * Renders responsive horizontal bars for minutes by activity type over the
 * last 7 days without external charting libraries, preventing text clipping
 * on both 360px phone screens and wide laptop screens.
 */
(function (global) {
  'use strict';

  var ACTIVITY_COLORS = {
    Walking: '#10b981',
    Cycling: '#0ea5e9',
    Sports: '#f59e0b',
    Running: '#ef4444',
    'Strength/Home Workout': '#8b5cf6',
    'Stretching/Mobility': '#14b8a6',
    'Dance/Cardio': '#ec4899',
    'Other Movement': '#64748b'
  };

  /**
   * Escapes plain text before HTML insertion or uses DOM builders.
   * Here we build clean DOM nodes directly to guarantee XSS safety.
   * @param {HTMLElement} container
   * @param {Array<{activity: string, minutes: number}>} breakdown
   * @param {number} weeklyTotalMinutes
   */
  function renderActivityChart(container, breakdown, weeklyTotalMinutes) {
    if (!container) return;
    container.innerHTML = '';

    if (!breakdown || breakdown.length === 0 || weeklyTotalMinutes <= 0) {
      var empty = document.createElement('div');
      empty.className = 'chart-empty';
      empty.textContent =
        'No movement logged in the last 7 days yet. Add an entry or load sample data to view your breakdown.';
      container.appendChild(empty);
      return;
    }

    var maxMinutes = breakdown[0].minutes || 1;
    var list = document.createElement('div');
    list.className = 'chart-bars';
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', 'Minutes by activity type in the last 7 days');

    breakdown.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'chart-bar-row';
      row.setAttribute('role', 'listitem');

      var labelRow = document.createElement('div');
      labelRow.className = 'chart-bar-label-row';

      var nameSpan = document.createElement('span');
      nameSpan.className = 'chart-bar-name';
      nameSpan.textContent = item.activity;

      var sharePct = Math.round((item.minutes / weeklyTotalMinutes) * 100);
      var valSpan = document.createElement('span');
      valSpan.className = 'chart-bar-val';
      valSpan.textContent = item.minutes + ' min (' + sharePct + '%)';

      labelRow.appendChild(nameSpan);
      labelRow.appendChild(valSpan);

      var track = document.createElement('div');
      track.className = 'chart-bar-track';

      var fill = document.createElement('div');
      fill.className = 'chart-bar-fill';
      var widthPct = Math.max(4, Math.round((item.minutes / maxMinutes) * 100));
      fill.style.width = widthPct + '%';
      fill.style.backgroundColor = ACTIVITY_COLORS[item.activity] || '#059669';

      track.appendChild(fill);
      row.appendChild(labelRow);
      row.appendChild(track);
      list.appendChild(row);
    });

    container.appendChild(list);
  }

  global.KeyToFitChart = {
    renderActivityChart: renderActivityChart,
    ACTIVITY_COLORS: ACTIVITY_COLORS
  };
})(window);
