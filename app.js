/**
 * Key To Fit — Main Application Controller
 *
 * Connects UI controls, strict form validation, localStorage persistence,
 * live dashboard/charts/recap, smart alerts, workout timer, and heart rate tool.
 */
(function () {
  'use strict';

  var Storage = window.KeyToFitStorage;
  var Analytics = window.KeyToFitAnalytics;
  var Chart = window.KeyToFitChart;
  var HeartRate = window.KeyToFitHeartRate;

  // Application state
  var state = {
    entries: Storage.loadEntries(),
    goal: Storage.loadGoal(),
    hrReadings: Storage.loadHrReadings(),
    filters: {
      search: '',
      activity: 'ALL',
      fromDate: '',
      toDate: ''
    },
    pendingDeleteId: null
  };

  // DOM References
  var dom = {
    smartAlertsContainer: document.getElementById('smartAlertsContainer'),
    loadSampleBtn: document.getElementById('loadSampleBtn'),
    clearAllBtn: document.getElementById('clearAllBtn'),

    // Goal & Dashboard (F5)
    goalForm: document.getElementById('goalForm'),
    weeklyGoalInput: document.getElementById('weeklyGoalInput'),
    goalError: document.getElementById('goalError'),
    goalStatusBadge: document.getElementById('goalStatusBadge'),
    kpiTotalMinutes: document.getElementById('kpiTotalMinutes'),
    kpiGoalSubtext: document.getElementById('kpiGoalSubtext'),
    kpiActiveDays: document.getElementById('kpiActiveDays'),
    progressPercentText: document.getElementById('progressPercentText'),
    goalProgressBar: document.getElementById('goalProgressBar'),
    goalProgressFill: document.getElementById('goalProgressFill'),
    chartTotalLabel: document.getElementById('chartTotalLabel'),
    activityChartContainer: document.getElementById('activityChartContainer'),

    // Streaks & Badges
    bestStreakPill: document.getElementById('bestStreakPill'),
    currentStreakValue: document.getElementById('currentStreakValue'),
    streakSubtext: document.getElementById('streakSubtext'),
    badgesGrid: document.getElementById('badgesGrid'),

    // Weekly Recap
    recapWindowLabel: document.getElementById('recapWindowLabel'),
    recapTotalMinutes: document.getElementById('recapTotalMinutes'),
    recapActiveDays: document.getElementById('recapActiveDays'),
    recapTopCategory: document.getElementById('recapTopCategory'),
    recapAvgEnergy: document.getElementById('recapAvgEnergy'),
    recapGoalStanding: document.getElementById('recapGoalStanding'),

    // Add Entry Form (F1)
    addEntryCard: document.getElementById('addEntryCard'),
    entryForm: document.getElementById('entryForm'),
    entryDate: document.getElementById('entryDate'),
    entryMinutes: document.getElementById('entryMinutes'),
    entryActivity: document.getElementById('entryActivity'),
    entryEnergy: document.getElementById('entryEnergy'),
    entryNote: document.getElementById('entryNote'),
    entryDateError: document.getElementById('entryDateError'),
    entryMinutesError: document.getElementById('entryMinutesError'),
    entryActivityError: document.getElementById('entryActivityError'),
    entryEnergyError: document.getElementById('entryEnergyError'),
    entryFormSuccess: document.getElementById('entryFormSuccess'),
    energyBtns: Array.prototype.slice.call(document.querySelectorAll('.energy-btn')),

    // History & Filters (F2, F3, F4)
    historyCountBadge: document.getElementById('historyCountBadge'),
    filterSearch: document.getElementById('filterSearch'),
    filterActivity: document.getElementById('filterActivity'),
    filterFromDate: document.getElementById('filterFromDate'),
    filterToDate: document.getElementById('filterToDate'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    historyList: document.getElementById('historyList'),

    // Edit Modal (F3)
    editModalBackdrop: document.getElementById('editModalBackdrop'),
    closeEditModalBtn: document.getElementById('closeEditModalBtn'),
    cancelEditBtn: document.getElementById('cancelEditBtn'),
    editForm: document.getElementById('editForm'),
    editEntryId: document.getElementById('editEntryId'),
    editDate: document.getElementById('editDate'),
    editMinutes: document.getElementById('editMinutes'),
    editActivity: document.getElementById('editActivity'),
    editEnergy: document.getElementById('editEnergy'),
    editNote: document.getElementById('editNote'),
    editDateError: document.getElementById('editDateError'),
    editMinutesError: document.getElementById('editMinutesError'),
    editActivityError: document.getElementById('editActivityError'),
    editEnergyError: document.getElementById('editEnergyError'),

    // Clear Confirmation Modal
    confirmModalBackdrop: document.getElementById('confirmModalBackdrop'),
    closeConfirmModalBtn: document.getElementById('closeConfirmModalBtn'),
    cancelConfirmBtn: document.getElementById('cancelConfirmBtn'),
    confirmClearBtn: document.getElementById('confirmClearBtn'),

    // Workout Timer
    timerStatePill: document.getElementById('timerStatePill'),
    timerDisplay: document.getElementById('timerDisplay'),
    timerStartPauseBtn: document.getElementById('timerStartPauseBtn'),
    timerResetBtn: document.getElementById('timerResetBtn'),
    timerSendBtn: document.getElementById('timerSendBtn'),
    timerFeedback: document.getElementById('timerFeedback'),

    // Heart Rate Recent Chips
    hrRecentChips: document.getElementById('hrRecentChips')
  };

  /* ========================================================================
     Rendering Functions
     ======================================================================== */

  function renderSmartAlerts(alerts) {
    dom.smartAlertsContainer.innerHTML = '';
    alerts.forEach(function (alert) {
      var banner = document.createElement('div');
      banner.className = 'alert-banner alert-' + alert.type;

      var icon = document.createElement('span');
      icon.className = 'alert-banner-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = alert.icon;

      var body = document.createElement('div');
      body.className = 'alert-banner-body';

      var title = document.createElement('p');
      title.className = 'alert-banner-title';
      title.textContent = alert.title;

      var desc = document.createElement('p');
      desc.className = 'alert-banner-desc';
      desc.textContent = alert.message;

      body.appendChild(title);
      body.appendChild(desc);
      banner.appendChild(icon);
      banner.appendChild(body);
      dom.smartAlertsContainer.appendChild(banner);
    });
  }

  function renderDashboard(dash) {
    dom.weeklyGoalInput.value = String(dash.goal);
    dom.kpiTotalMinutes.textContent = String(dash.weeklyMinutes);
    dom.kpiGoalSubtext.textContent = 'of ' + dash.goal + ' min target';
    dom.kpiActiveDays.textContent = dash.activeDaysCount + ' / 7';

    dom.progressPercentText.textContent = dash.rawPercent + '%';
    dom.goalStatusBadge.textContent = dash.rawPercent + '%';
    dom.goalStatusBadge.className =
      'pill ' + (dash.rawPercent >= 100 ? 'pill-accent' : 'pill-neutral');

    dom.goalProgressBar.setAttribute('aria-valuenow', String(dash.completionPercent));
    dom.goalProgressFill.style.width = dash.completionPercent + '%';

    dom.chartTotalLabel.textContent = dash.weeklyMinutes + ' min total';
    Chart.renderActivityChart(
      dom.activityChartContainer,
      dash.activityBreakdown,
      dash.weeklyMinutes
    );

    // Streak & Badges
    dom.bestStreakPill.textContent = 'Best: ' + dash.streaks.bestStreak + 'd';
    var streakDays = dash.streaks.currentStreak;
    dom.currentStreakValue.textContent = streakDays + (streakDays === 1 ? ' Day' : ' Days');

    if (streakDays === 0) {
      dom.streakSubtext.textContent = 'Log a movement session today to start your streak.';
    } else if (dash.streaks.loggedToday) {
      dom.streakSubtext.textContent = 'Active today — streak is locked in!';
    } else {
      dom.streakSubtext.textContent = 'Active yesterday — log today to keep your streak going!';
    }

    dom.badgesGrid.innerHTML = '';
    dash.badges.forEach(function (badge) {
      var tile = document.createElement('div');
      tile.className = 'badge-tile' + (badge.earned ? ' earned' : '');

      var icon = document.createElement('span');
      icon.className = 'badge-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = badge.icon;

      var info = document.createElement('div');
      info.className = 'badge-info';

      var title = document.createElement('span');
      title.className = 'badge-title';
      title.textContent = badge.title + (badge.earned ? ' ✓' : '');

      var desc = document.createElement('span');
      desc.className = 'badge-desc';
      desc.textContent = badge.description;

      info.appendChild(title);
      info.appendChild(desc);
      tile.appendChild(icon);
      tile.appendChild(info);
      dom.badgesGrid.appendChild(tile);
    });

    // Weekly Recap
    dom.recapWindowLabel.textContent = dash.recap.windowRangeLabel;
    dom.recapTotalMinutes.textContent = dash.recap.totalMinutes;
    dom.recapActiveDays.textContent = dash.recap.activeDays;
    dom.recapTopCategory.textContent = dash.recap.topCategory;
    dom.recapAvgEnergy.textContent = dash.recap.avgEnergy;
    dom.recapGoalStanding.textContent = dash.recap.goalStanding;
  }

  function renderHistory() {
    var totalCount = state.entries.length;
    var filtered = Analytics.filterEntries(state.entries, state.filters);
    var isFiltered =
      state.filters.activity !== 'ALL' ||
      Boolean(state.filters.fromDate) ||
      Boolean(state.filters.toDate) ||
      Boolean(state.filters.search.trim());

    dom.historyCountBadge.textContent = isFiltered
      ? filtered.length + ' of ' + totalCount + ' entries'
      : totalCount + (totalCount === 1 ? ' entry' : ' entries');

    dom.historyList.innerHTML = '';

    if (totalCount === 0) {
      var emptyBox = document.createElement('div');
      emptyBox.className = 'history-empty';

      var p = document.createElement('p');
      p.textContent =
        'No movement entries logged yet. Add your first session or load sample data to explore.';

      var sampleBtn = document.createElement('button');
      sampleBtn.type = 'button';
      sampleBtn.className = 'btn btn-secondary btn-sm';
      sampleBtn.style.marginTop = '0.75rem';
      sampleBtn.textContent = 'Load Sample Data';
      sampleBtn.addEventListener('click', loadSampleDataset);

      emptyBox.appendChild(p);
      emptyBox.appendChild(sampleBtn);
      dom.historyList.appendChild(emptyBox);
      return;
    }

    if (filtered.length === 0) {
      var noMatchBox = document.createElement('div');
      noMatchBox.className = 'history-empty';
      noMatchBox.textContent = 'No entries match your current filter or search criteria.';
      dom.historyList.appendChild(noMatchBox);
      return;
    }

    filtered.forEach(function (entry) {
      var card = document.createElement('article');
      card.className = 'history-item';

      var top = document.createElement('div');
      top.className = 'history-item-top';

      var titleGroup = document.createElement('div');
      titleGroup.className = 'history-title-group';

      var actSpan = document.createElement('span');
      actSpan.className = 'history-activity';
      actSpan.textContent = entry.activity;

      var dateSpan = document.createElement('span');
      dateSpan.className = 'history-date';
      dateSpan.textContent = Analytics.formatDisplayDate(entry.date);

      titleGroup.appendChild(actSpan);
      titleGroup.appendChild(dateSpan);

      var badges = document.createElement('div');
      badges.className = 'history-badges';

      var minPill = document.createElement('span');
      minPill.className = 'pill pill-accent';
      minPill.textContent = entry.minutes + ' min';

      var energyPill = document.createElement('span');
      energyPill.className = 'pill pill-info';
      energyPill.textContent = 'Energy ' + entry.energy + '/5';

      badges.appendChild(minPill);
      badges.appendChild(energyPill);

      top.appendChild(titleGroup);
      top.appendChild(badges);
      card.appendChild(top);

      if (entry.note) {
        var noteP = document.createElement('p');
        noteP.className = 'history-note';
        noteP.textContent = entry.note;
        card.appendChild(noteP);
      }

      var actions = document.createElement('div');
      actions.className = 'history-actions';

      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', function () {
        openEditModal(entry);
      });

      actions.appendChild(editBtn);

      if (state.pendingDeleteId === entry.id) {
        var confirmGroup = document.createElement('div');
        confirmGroup.className = 'delete-confirm-group';

        var confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'btn btn-danger btn-sm';
        confirmBtn.textContent = 'Confirm Delete';
        confirmBtn.addEventListener('click', function () {
          deleteEntry(entry.id);
        });

        var cancelDelBtn = document.createElement('button');
        cancelDelBtn.type = 'button';
        cancelDelBtn.className = 'btn btn-secondary btn-sm';
        cancelDelBtn.textContent = 'Cancel';
        cancelDelBtn.addEventListener('click', function () {
          state.pendingDeleteId = null;
          renderHistory();
        });

        confirmGroup.appendChild(confirmBtn);
        confirmGroup.appendChild(cancelDelBtn);
        actions.appendChild(confirmGroup);
      } else {
        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-secondary btn-sm';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', function () {
          state.pendingDeleteId = entry.id;
          renderHistory();
        });
        actions.appendChild(delBtn);
      }

      card.appendChild(actions);
      dom.historyList.appendChild(card);
    });
  }

  function renderHrReadings() {
    dom.hrRecentChips.innerHTML = '';
    if (!state.hrReadings.length) return;

    state.hrReadings.forEach(function (item) {
      var chip = document.createElement('span');
      chip.className = 'hr-chip';
      chip.textContent = item.bpm + ' BPM (' + item.method + ')';
      dom.hrRecentChips.appendChild(chip);
    });
  }

  function refreshAll() {
    var dash = Analytics.computeDashboardState(state.entries, state.goal);
    renderSmartAlerts(dash.alerts);
    renderDashboard(dash);
    renderHistory();
    renderHrReadings();
  }

  /* ========================================================================
     Entry Form (F1) & Energy Selector
     ======================================================================== */

  function setEnergySelection(val) {
    dom.entryEnergy.value = val ? String(val) : '';
    dom.energyBtns.forEach(function (btn) {
      var isSelected = btn.getAttribute('data-energy') === String(val);
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-checked', String(isSelected));
    });
    if (val) dom.entryEnergyError.textContent = '';
  }

  function clearAddFormErrors() {
    dom.entryDateError.textContent = '';
    dom.entryMinutesError.textContent = '';
    dom.entryActivityError.textContent = '';
    dom.entryEnergyError.textContent = '';
  }

  dom.energyBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setEnergySelection(btn.getAttribute('data-energy'));
    });
  });

  dom.entryDate.addEventListener('input', function () {
    dom.entryDateError.textContent = '';
  });
  dom.entryMinutes.addEventListener('input', function () {
    dom.entryMinutesError.textContent = '';
  });
  dom.entryActivity.addEventListener('change', function () {
    dom.entryActivityError.textContent = '';
  });

  dom.entryForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearAddFormErrors();
    dom.entryFormSuccess.textContent = '';

    var todayISO = Storage.getRelativeLocalDateISO(0);
    var result = Analytics.validateEntryInput(
      {
        date: dom.entryDate.value,
        activity: dom.entryActivity.value,
        minutes: dom.entryMinutes.value,
        energy: dom.entryEnergy.value,
        note: dom.entryNote.value
      },
      todayISO
    );

    if (!result.valid) {
      dom.entryDateError.textContent = result.errors.date || '';
      dom.entryMinutesError.textContent = result.errors.minutes || '';
      dom.entryActivityError.textContent = result.errors.activity || '';
      dom.entryEnergyError.textContent = result.errors.energy || '';
      return;
    }

    var newEntry = {
      id: Storage.generateId(),
      date: result.cleaned.date,
      activity: result.cleaned.activity,
      minutes: result.cleaned.minutes,
      energy: result.cleaned.energy,
      note: result.cleaned.note,
      createdAt: Date.now()
    };

    state.entries.push(newEntry);
    Storage.saveEntries(state.entries);

    // Reset form while keeping today's date ready
    dom.entryDate.value = todayISO;
    dom.entryMinutes.value = '';
    dom.entryActivity.value = '';
    dom.entryNote.value = '';
    setEnergySelection('');
    dom.entryFormSuccess.textContent =
      'Saved ' + newEntry.minutes + ' min of ' + newEntry.activity + '!';

    refreshAll();
  });

  /* ========================================================================
     Goal Form (F5)
     ======================================================================== */

  dom.weeklyGoalInput.addEventListener('input', function () {
    dom.goalError.textContent = '';
  });

  dom.goalForm.addEventListener('submit', function (e) {
    e.preventDefault();
    dom.goalError.textContent = '';
    var raw = dom.weeklyGoalInput.value.trim();
    var num = Number(raw);
    if (!raw || !Number.isFinite(num) || num <= 0) {
      dom.goalError.textContent = 'Enter a positive weekly minutes goal greater than 0.';
      return;
    }
    if (num > 5000) {
      dom.goalError.textContent = 'Weekly goal must be 5000 minutes or less.';
      return;
    }
    state.goal = Math.round(num);
    Storage.saveGoal(state.goal);
    refreshAll();
  });

  /* ========================================================================
     Edit & Delete (F3)
     ======================================================================== */

  function clearEditErrors() {
    dom.editDateError.textContent = '';
    dom.editMinutesError.textContent = '';
    dom.editActivityError.textContent = '';
    dom.editEnergyError.textContent = '';
  }

  function openEditModal(entry) {
    clearEditErrors();
    dom.editEntryId.value = entry.id;
    dom.editDate.value = entry.date;
    dom.editMinutes.value = String(entry.minutes);
    dom.editActivity.value = entry.activity;
    dom.editEnergy.value = String(entry.energy);
    dom.editNote.value = entry.note || '';
    dom.editModalBackdrop.hidden = false;
    dom.editDate.focus();
  }

  function closeEditModal() {
    dom.editModalBackdrop.hidden = true;
  }

  dom.closeEditModalBtn.addEventListener('click', closeEditModal);
  dom.cancelEditBtn.addEventListener('click', closeEditModal);
  dom.editModalBackdrop.addEventListener('click', function (e) {
    if (e.target === dom.editModalBackdrop) closeEditModal();
  });

  dom.editForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearEditErrors();

    var todayISO = Storage.getRelativeLocalDateISO(0);
    var result = Analytics.validateEntryInput(
      {
        date: dom.editDate.value,
        activity: dom.editActivity.value,
        minutes: dom.editMinutes.value,
        energy: dom.editEnergy.value,
        note: dom.editNote.value
      },
      todayISO
    );

    if (!result.valid) {
      dom.editDateError.textContent = result.errors.date || '';
      dom.editMinutesError.textContent = result.errors.minutes || '';
      dom.editActivityError.textContent = result.errors.activity || '';
      dom.editEnergyError.textContent = result.errors.energy || '';
      return;
    }

    var targetId = dom.editEntryId.value;
    state.entries = state.entries.map(function (item) {
      if (item.id !== targetId) return item;
      return {
        id: item.id,
        date: result.cleaned.date,
        activity: result.cleaned.activity,
        minutes: result.cleaned.minutes,
        energy: result.cleaned.energy,
        note: result.cleaned.note,
        createdAt: item.createdAt || Date.now()
      };
    });

    Storage.saveEntries(state.entries);
    closeEditModal();
    refreshAll();
  });

  function deleteEntry(id) {
    state.entries = state.entries.filter(function (entry) {
      return entry.id !== id;
    });
    if (state.pendingDeleteId === id) {
      state.pendingDeleteId = null;
    }
    Storage.saveEntries(state.entries);
    refreshAll();
  }

  /* ========================================================================
     Filters & Live Search (F4)
     ======================================================================== */

  dom.filterSearch.addEventListener('input', function () {
    state.filters.search = dom.filterSearch.value;
    renderHistory();
  });

  dom.filterActivity.addEventListener('change', function () {
    state.filters.activity = dom.filterActivity.value;
    renderHistory();
  });

  dom.filterFromDate.addEventListener('change', function () {
    state.filters.fromDate = dom.filterFromDate.value;
    renderHistory();
  });

  dom.filterToDate.addEventListener('change', function () {
    state.filters.toDate = dom.filterToDate.value;
    renderHistory();
  });

  dom.resetFiltersBtn.addEventListener('click', function () {
    state.filters = { search: '', activity: 'ALL', fromDate: '', toDate: '' };
    dom.filterSearch.value = '';
    dom.filterActivity.value = 'ALL';
    dom.filterFromDate.value = '';
    dom.filterToDate.value = '';
    renderHistory();
  });

  /* ========================================================================
     Sample Data & Clear All Controls
     ======================================================================== */

  function loadSampleDataset() {
    state.entries = Storage.createSampleEntries();
    state.goal = Storage.DEFAULT_GOAL;
    state.pendingDeleteId = null;
    Storage.saveEntries(state.entries);
    Storage.saveGoal(state.goal);
    dom.entryFormSuccess.textContent = 'Loaded fictional sample movement logs.';
    refreshAll();
  }

  dom.loadSampleBtn.addEventListener('click', loadSampleDataset);

  function openConfirmModal() {
    dom.confirmModalBackdrop.hidden = false;
    dom.cancelConfirmBtn.focus();
  }

  function closeConfirmModal() {
    dom.confirmModalBackdrop.hidden = true;
  }

  dom.clearAllBtn.addEventListener('click', openConfirmModal);
  dom.closeConfirmModalBtn.addEventListener('click', closeConfirmModal);
  dom.cancelConfirmBtn.addEventListener('click', closeConfirmModal);
  dom.confirmModalBackdrop.addEventListener('click', function (e) {
    if (e.target === dom.confirmModalBackdrop) closeConfirmModal();
  });

  dom.confirmClearBtn.addEventListener('click', function () {
    Storage.clearAllData();
    state.entries = [];
    state.goal = Storage.DEFAULT_GOAL;
    state.hrReadings = [];
    state.pendingDeleteId = null;
    dom.entryFormSuccess.textContent = '';
    closeConfirmModal();
    refreshAll();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!dom.editModalBackdrop.hidden) closeEditModal();
      if (!dom.confirmModalBackdrop.hidden) closeConfirmModal();
    }
  });

  /* ========================================================================
     Workout Timer (Extra Feature)
     ======================================================================== */

  var timer = {
    running: false,
    accumulatedMs: 0,
    startedAtMs: 0,
    intervalId: null
  };

  function getElapsedMs() {
    return timer.running
      ? timer.accumulatedMs + (Date.now() - timer.startedAtMs)
      : timer.accumulatedMs;
  }

  function formatTimer(ms) {
    var totalSec = Math.floor(ms / 1000);
    var hrs = Math.floor(totalSec / 3600);
    var mins = Math.floor((totalSec % 3600) / 60);
    var secs = totalSec % 60;
    var mm = String(mins).padStart(2, '0');
    var ss = String(secs).padStart(2, '0');
    return hrs > 0 ? String(hrs).padStart(2, '0') + ':' + mm + ':' + ss : mm + ':' + ss;
  }

  function updateTimerUI() {
    var elapsed = getElapsedMs();
    dom.timerDisplay.textContent = formatTimer(elapsed);
    dom.timerSendBtn.disabled = elapsed < 1000;
  }

  dom.timerStartPauseBtn.addEventListener('click', function () {
    dom.timerFeedback.textContent = '';
    if (timer.running) {
      timer.accumulatedMs += Date.now() - timer.startedAtMs;
      timer.running = false;
      clearInterval(timer.intervalId);
      timer.intervalId = null;
      dom.timerStartPauseBtn.textContent = 'Resume';
      dom.timerStatePill.textContent = 'Paused';
      dom.timerStatePill.className = 'pill pill-warning';
    } else {
      timer.startedAtMs = Date.now();
      timer.running = true;
      timer.intervalId = setInterval(updateTimerUI, 250);
      dom.timerStartPauseBtn.textContent = 'Pause';
      dom.timerStatePill.textContent = 'Running';
      dom.timerStatePill.className = 'pill pill-accent';
    }
    updateTimerUI();
  });

  dom.timerResetBtn.addEventListener('click', function () {
    timer.running = false;
    timer.accumulatedMs = 0;
    timer.startedAtMs = 0;
    clearInterval(timer.intervalId);
    timer.intervalId = null;
    dom.timerStartPauseBtn.textContent = 'Start';
    dom.timerStatePill.textContent = 'Ready';
    dom.timerStatePill.className = 'pill pill-neutral';
    dom.timerFeedback.textContent = '';
    updateTimerUI();
  });

  dom.timerSendBtn.addEventListener('click', function () {
    var elapsed = getElapsedMs();
    if (elapsed < 1000) return;

    // Round to nearest minute with a minimum of 1 positive minute
    var minutes = Math.max(1, Math.round(elapsed / 60000));
    dom.entryMinutes.value = String(minutes);
    dom.entryMinutesError.textContent = '';
    if (!dom.entryDate.value) {
      dom.entryDate.value = Storage.getRelativeLocalDateISO(0);
    }

    dom.timerFeedback.textContent =
      'Sent ' + minutes + ' min (' + formatTimer(elapsed) + ') to the Activity Log form.';
    dom.addEntryCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    dom.entryActivity.focus();
  });

  /* ========================================================================
     Heart Rate Check Integration
     ======================================================================== */

  function appendBpmToNote(bpm) {
    var tag = 'Measured pulse: ' + bpm + ' BPM';
    var current = dom.entryNote.value.trim();
    if (!current) {
      dom.entryNote.value = tag;
    } else if (current.indexOf('Measured pulse:') === -1) {
      dom.entryNote.value = (current + ' • ' + tag).slice(0, 240);
    } else {
      dom.entryNote.value = current.replace(/Measured pulse:\s*\d+\s*BPM/, tag);
    }
    dom.addEntryCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    dom.entryNote.focus();
  }

  HeartRate.createController({
    onSaveReading: function (reading) {
      state.hrReadings.unshift({
        bpm: reading.bpm,
        method: reading.method,
        confidence: reading.confidence,
        at: Date.now()
      });
      state.hrReadings = state.hrReadings.slice(0, 5);
      Storage.saveHrReadings(state.hrReadings);
      renderHrReadings();
    },
    onApplyToNote: function (bpm) {
      appendBpmToNote(bpm);
    }
  });

  /* ========================================================================
     Initial Boot
     ======================================================================== */

  dom.entryDate.value = Storage.getRelativeLocalDateISO(0);
  updateTimerUI();
  refreshAll();
})();
