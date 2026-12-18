# Key To Fit

**Key To Fit** is a responsive, zero-backend browser web app built to help students turn sitting time into consistent daily movement toward a weekly active-minutes target.

Everything runs locally in the browser using `localStorage`—no accounts, no login screens, and no external servers.

## Features

- **Activity Logging with Strict Validation (F1):** Log Date, Activity type, positive Minutes, Energy After (1–5), and optional Notes. Rejects blank required fields, non-positive minutes, invalid calendar/future dates, or out-of-range energy ratings with clear inline messages.
- **Persistent Newest-First History (F2):** Automatically saves all logs in `localStorage` and lists them newest-first across page reloads.
- **Edit & Delete (F3):** Edit any entry in an accessible modal or remove entries with inline delete confirmation—instantly updating all stats, charts, streaks, recap, and smart alerts.
- **Filter & Live Search (F4):** Filter by activity type, From/To date range, and live search across activity names and notes.
- **Weekly Goal & Dashboard (F5):** Set a custom weekly active-minutes goal and view total active minutes, active days (`X / 7`), completion progress bar, and a breakdown chart by activity over the last 7 days (today + prior 6 days).
- **Smart Alerts (F6):** Automatically displays live movement alerts including:
  - 3-day inactivity prompt: *"No activity logged for 3 days. Time to move!"*
  - Dynamic remaining-minutes alert: *"You're X minutes short of this week's goal."*
- **Streak Counter & Badges:** Tracks consecutive active days, best streak, and badges (*First Log*, *3-Day Streak*, *7-Day Streak*, *Goal Crusher*).
- **Workout Timer:** Start, pause, reset, and send elapsed minutes directly into the activity log form.
- **Weekly Recap Panel:** Summarizes 7-day total minutes, active days, most active category, average post-activity energy, and goal standing.
- **Phone Heart Rate Check (Camera PPG + Tap Pulse):**
  - **Phone Camera Mode:** Uses the rear camera + flash/torch (when supported) with ROI finger-coverage detection, motion-artifact gating, 30 Hz resampling, zero-phase Butterworth bandpass filtering (`0.7–3.2 Hz`), Hann-windowed spectral estimation with harmonic protection, and MAD-filtered systolic peak-interval consensus.
  - **Tap Pulse Mode:** Keyboard (`Space`) or touch tap-to-measure pulse fallback for laptops or devices without camera permissions.
- **Sample Data Controls:** Load fictional sample activity logs or clear all local data anytime.

## Project Structure

```text
key-to-fit/
├── index.html          # Semantic, responsive app layout
├── css/
│   └── styles.css      # Mobile-first styles (>=44px touch targets)
├── js/
│   ├── storage.js      # localStorage persistence & fictional sample data
│   ├── analytics.js    # Validation, 7-day window, streaks, badges, smart alerts
│   ├── chart.js        # Zero-dependency responsive activity breakdown chart
│   ├── heartrate.js    # Camera PPG DSP engine + Tap-Pulse fallback
│   └── app.js          # Main UI controller & workout timer
└── README.md
```

## Running Locally

Because no build step or backend is required, you can open `index.html` directly in any modern browser.

> **Note for Phone Camera Heart Rate:** Browsers require a secure context (`https://` such as GitHub Pages, or `http://localhost`) for `navigator.mediaDevices.getUserMedia`. When testing locally over a network on your phone, serve the folder over HTTPS or use `localhost` port forwarding.

## Disclaimer

All alerts, movement summaries, and heart-rate estimates in **Key To Fit** are for general daily movement and personal effort awareness only—never medical or health advice.
