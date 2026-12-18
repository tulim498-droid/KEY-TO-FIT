/**
 * timer.js
 * Drift-free Workout Timer (Start, Pause, Reset) using wall-clock timestamps.
 * Sends elapsed active minutes directly to the Activity Log form.
 */

export class WorkoutTimer {
  /**
   * @param {object} options
   * @param {(formattedTime: string, elapsedSeconds: number, isRunning: boolean) => void} options.onTick
   * @param {(minutesToSend: number, elapsedSeconds: number) => void} options.onSendMinutes
   */
  constructor({ onTick, onSendMinutes }) {
    this.onTick = onTick;
    this.onSendMinutes = onSendMinutes;

    this.isRunning = false;
    this.accumulatedMs = 0;
    this.startedAtMs = null;
    this.intervalId = null;
  }

  /**
   * Returns total elapsed milliseconds accurately even if browser tabs throttle intervals.
   * @returns {number}
   */
  getElapsedMs() {
    if (!this.isRunning || this.startedAtMs === null) {
      return this.accumulatedMs;
    }
    return this.accumulatedMs + (Date.now() - this.startedAtMs);
  }

  /**
   * Returns total whole elapsed seconds.
   * @returns {number}
   */
  getElapsedSeconds() {
    return Math.floor(this.getElapsedMs() / 1000);
  }

  /**
   * Formats seconds as MM:SS (or HH:MM:SS if >= 1 hour).
   * @param {number} totalSeconds
   * @returns {string}
   */
  static formatTime(totalSeconds) {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.startedAtMs = Date.now();
    this.emitTick();
    this.intervalId = window.setInterval(() => this.emitTick(), 250);
  }

  pause() {
    if (!this.isRunning) return;
    this.accumulatedMs = this.getElapsedMs();
    this.startedAtMs = null;
    this.isRunning = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.emitTick();
  }

  reset() {
    this.isRunning = false;
    this.accumulatedMs = 0;
    this.startedAtMs = null;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.emitTick();
  }

  sendToForm() {
    const elapsedSeconds = this.getElapsedSeconds();
    if (elapsedSeconds <= 0) return false;
    // Ensure even short demo runs (< 60s) send a valid positive number (1 min)
    const minutes = Math.max(1, Math.round(elapsedSeconds / 60));
    if (this.onSendMinutes) {
      this.onSendMinutes(minutes, elapsedSeconds);
    }
    return true;
  }

  emitTick() {
    const secs = this.getElapsedSeconds();
    if (this.onTick) {
      this.onTick(WorkoutTimer.formatTime(secs), secs, this.isRunning);
    }
  }
}
