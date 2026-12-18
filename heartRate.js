/**
 * Key To Fit — High-Precision Heart Rate Measurement Engine
 *
 * Supports:
 * 1) Rear-camera fingertip Photoplethysmography (PPG) with torch control,
 *    ROI spatial-variance finger detection, motion-artifact gating, 30 Hz
 *    uniform resampling, zero-phase Butterworth bandpass filtering (0.7–3.2 Hz),
 *    high-resolution Hann-windowed spectral estimation + harmonic guard,
 *    and MAD-filtered systolic peak-interval consensus.
 * 2) Tap-Pulse fallback mode for laptops or devices without camera access.
 *
 * Informational movement/effort tracking only — not medical advice.
 */
(function (global) {
  'use strict';

  var TARGET_FS = 30; // Uniform resampling rate in Hz
  var SCAN_DURATION_SEC = 15; // Guided scan length for high accuracy
  var MIN_ANALYSIS_SEC = 5.5; // Minimum clean signal before first BPM readout
  var MAX_BUFFER_SEC = 14; // Sliding analysis window

  /**
   * Computes 2nd-order Butterworth biquad coefficients for lowpass or highpass.
   */
  function designBiquad(type, fc, fs) {
    var k = Math.tan((Math.PI * fc) / fs);
    var k2 = k * k;
    var norm = 1 / (1 + Math.SQRT2 * k + k2);
    if (type === 'lowpass') {
      var lpB0 = k2 * norm;
      return {
        b0: lpB0,
        b1: 2 * lpB0,
        b2: lpB0,
        a1: 2 * (k2 - 1) * norm,
        a2: (1 - Math.SQRT2 * k + k2) * norm
      };
    }
    var hpB0 = norm;
    return {
      b0: hpB0,
      b1: -2 * hpB0,
      b2: hpB0,
      a1: 2 * (k2 - 1) * norm,
      a2: (1 - Math.SQRT2 * k + k2) * norm
    };
  }

  function applyBiquad(signal, coeff) {
    var out = new Array(signal.length);
    var x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (var i = 0; i < signal.length; i++) {
      var x0 = signal[i];
      var y0 =
        coeff.b0 * x0 + coeff.b1 * x1 + coeff.b2 * x2 - coeff.a1 * y1 - coeff.a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
    return out;
  }

  /**
   * Zero-phase forward-backward filter (filtfilt).
   */
  function filtfilt(signal, coeff) {
    if (signal.length < 12) return signal.slice();
    // Reflect edges slightly to reduce startup transient
    var padLen = Math.min(18, signal.length - 1);
    var padded = [];
    for (var i = padLen; i > 0; i--) {
      padded.push(2 * signal[0] - signal[i]);
    }
    for (var j = 0; j < signal.length; j++) {
      padded.push(signal[j]);
    }
    for (var k = 1; k <= padLen; k++) {
      padded.push(2 * signal[signal.length - 1] - signal[signal.length - 1 - k]);
    }

    var fwd = applyBiquad(padded, coeff);
    var rev = fwd.slice().reverse();
    var bwd = applyBiquad(rev, coeff).reverse();
    return bwd.slice(padLen, padLen + signal.length);
  }

  var LP_COEFF = designBiquad('lowpass', 3.2, TARGET_FS); // 192 BPM cutoff
  var HP_COEFF = designBiquad('highpass', 0.7, TARGET_FS); // 42 BPM cutoff

  function median(arr) {
    if (!arr.length) return 0;
    var sorted = arr.slice().sort(function (a, b) {
      return a - b;
    });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  }

  /**
   * Resamples irregular timestamped samples onto a uniform 30 Hz grid.
   * @param {Array<{t: number, v: number}>} samples
   * @returns {Array<number>}
   */
  function resampleUniform(samples) {
    if (samples.length < 10) return [];
    var tStart = samples[0].t;
    var tEnd = samples[samples.length - 1].t;
    var stepMs = 1000 / TARGET_FS;
    var count = Math.floor((tEnd - tStart) / stepMs);
    if (count < 30) return [];

    var out = new Array(count);
    var idx = 0;
    for (var i = 0; i < count; i++) {
      var targetT = tStart + i * stepMs;
      while (idx < samples.length - 2 && samples[idx + 1].t < targetT) {
        idx++;
      }
      var s0 = samples[idx];
      var s1 = samples[Math.min(idx + 1, samples.length - 1)];
      var span = s1.t - s0.t;
      var frac = span > 0 ? (targetT - s0.t) / span : 0;
      out[i] = s0.v + frac * (s1.v - s0.v);
    }
    return out;
  }

  /**
   * Subtracts a centered moving average (~0.75s) to remove DC & hand-pressure drift.
   */
  function detrendSignal(signal) {
    var halfWin = 11; // 23 samples ~ 0.77s at 30 Hz
    var n = signal.length;
    var out = new Array(n);
    for (var i = 0; i < n; i++) {
      var start = Math.max(0, i - halfWin);
      var end = Math.min(n - 1, i + halfWin);
      var sum = 0;
      for (var j = start; j <= end; j++) {
        sum += signal[j];
      }
      out[i] = signal[i] - sum / (end - start + 1);
    }
    return out;
  }

  /**
   * Analyzes a cleaned PPG sample array and returns BPM, SNR quality, confidence, and filtered wave.
   * @param {Array<{t: number, v: number}>} rawSamples
   */
  function analyzePpgWindow(rawSamples) {
    var uniform = resampleUniform(rawSamples);
    if (uniform.length < TARGET_FS * MIN_ANALYSIS_SEC) {
      return { ready: false, filtered: [], bpm: null, quality: 0, confidence: 'Calibrating' };
    }

    var detrended = detrendSignal(uniform);
    var bp = filtfilt(filtfilt(detrended, HP_COEFF), LP_COEFF);

    // Trim edge transients (0.4s each side)
    var trim = 12;
    var clean = bp.length > trim * 2 + 60 ? bp.slice(trim, bp.length - trim) : bp;

    // Signal variance check
    var mean = 0;
    for (var i = 0; i < clean.length; i++) mean += clean[i];
    mean /= clean.length;

    var varSum = 0;
    for (var j = 0; j < clean.length; j++) {
      var diff = clean[j] - mean;
      varSum += diff * diff;
    }
    var std = Math.sqrt(varSum / clean.length);
    if (std < 1e-6) {
      return { ready: false, filtered: clean, bpm: null, quality: 10, confidence: 'Low' };
    }

    // Normalize and apply Hann window for spectral estimation
    var n = clean.length;
    var windowed = new Array(n);
    for (var k = 0; k < n; k++) {
      var w = 0.5 * (1 - Math.cos((2 * Math.PI * k) / (n - 1)));
      windowed[k] = ((clean[k] - mean) / std) * w;
    }

    // High-resolution DFT scan across 45..185 BPM (0.5 BPM step)
    var bpmStart = 45;
    var bpmEnd = 185;
    var bpmStep = 0.5;
    var powers = [];
    var freqs = [];

    for (var bpm = bpmStart; bpm <= bpmEnd; bpm += bpmStep) {
      var freq = bpm / 60;
      var omega = (2 * Math.PI * freq) / TARGET_FS;
      var re = 0;
      var im = 0;
      for (var t = 0; t < n; t++) {
        var angle = omega * t;
        re += windowed[t] * Math.cos(angle);
        im -= windowed[t] * Math.sin(angle);
      }
      powers.push(re * re + im * im);
      freqs.push(bpm);
    }

    var peakIdx = 0;
    for (var p = 1; p < powers.length; p++) {
      if (powers[p] > powers[peakIdx]) peakIdx = p;
    }

    // Harmonic protection: if peak/2 is also strong (>=42% of peak) and >= 45 BPM, prefer fundamental
    var candidateBpm = freqs[peakIdx];
    if (candidateBpm >= 96) {
      var halfIdx = Math.round((candidateBpm / 2 - bpmStart) / bpmStep);
      var searchLow = Math.max(0, halfIdx - 4);
      var searchHigh = Math.min(powers.length - 1, halfIdx + 4);
      var localMaxIdx = searchLow;
      for (var h = searchLow; h <= searchHigh; h++) {
        if (powers[h] > powers[localMaxIdx]) localMaxIdx = h;
      }
      if (powers[localMaxIdx] >= powers[peakIdx] * 0.42) {
        peakIdx = localMaxIdx;
      }
    }

    // Parabolic interpolation around peak bin for sub-0.2 BPM accuracy
    var specBpm = freqs[peakIdx];
    if (peakIdx > 0 && peakIdx < powers.length - 1) {
      var y0 = powers[peakIdx - 1];
      var y1 = powers[peakIdx];
      var y2 = powers[peakIdx + 1];
      var denom = 2 * (y0 - 2 * y1 + y2);
      if (Math.abs(denom) > 1e-9) {
        var delta = (y0 - y2) / denom;
        if (Math.abs(delta) <= 1) {
          specBpm = freqs[peakIdx] + delta * bpmStep;
        }
      }
    }

    // Spectral SNR quality metric
    var medPower = median(powers) || 1e-9;
    var snr = powers[peakIdx] / medPower;

    // Time-domain systolic peak detection + MAD outlier filtering
    var peaks = [];
    var minDist = Math.round(TARGET_FS * 0.32); // max ~187 BPM
    var threshold = 0.32 * std;
    for (var s = 1; s < clean.length - 1; s++) {
      var val = clean[s] - mean;
      if (val > threshold && clean[s] > clean[s - 1] && clean[s] >= clean[s + 1]) {
        if (peaks.length === 0 || s - peaks[peaks.length - 1] >= minDist) {
          peaks.push(s);
        } else if (clean[s] > clean[peaks[peaks.length - 1]]) {
          peaks[peaks.length - 1] = s;
        }
      }
    }

    var ibiBpm = null;
    if (peaks.length >= 4) {
      var ibis = [];
      for (var q = 1; q < peaks.length; q++) {
        var dtSec = (peaks[q] - peaks[q - 1]) / TARGET_FS;
        if (dtSec >= 0.32 && dtSec <= 1.35) {
          ibis.push(dtSec);
        }
      }
      if (ibis.length >= 3) {
        var medIbi = median(ibis);
        var cleanIbis = ibis.filter(function (v) {
          return Math.abs(v - medIbi) <= 0.24 * medIbi;
        });
        if (cleanIbis.length >= 3) {
          ibiBpm = 60 / median(cleanIbis);
        }
      }
    }

    // Dual-method consensus fusion
    var finalBpm = specBpm;
    var agreementBonus = 0;
    var confidence = 'Moderate';

    if (ibiBpm !== null) {
      var diffBpm = Math.abs(specBpm - ibiBpm);
      if (diffBpm <= 6) {
        finalBpm = 0.65 * specBpm + 0.35 * ibiBpm;
        agreementBonus = 25;
      } else if (diffBpm <= 12) {
        finalBpm = 0.75 * specBpm + 0.25 * ibiBpm;
        agreementBonus = 10;
      }
    }

    var snrScore = Math.min(75, Math.round(Math.log10(Math.max(1, snr)) * 42));
    var quality = Math.max(5, Math.min(100, snrScore + agreementBonus));

    if (quality >= 70 && snr >= 8) {
      confidence = 'High';
    } else if (quality >= 45 && snr >= 4) {
      confidence = 'Moderate';
    } else {
      confidence = 'Low';
    }

    return {
      ready: true,
      filtered: clean,
      bpm: Math.round(finalBpm),
      quality: quality,
      confidence: confidence
    };
  }

  /**
   * Creates the Heart Rate controller bound to DOM UI.
   */
  function createController(options) {
    var onSaveReading = options.onSaveReading || function () {};
    var onApplyToNote = options.onApplyToNote || function () {};

    var video = document.getElementById('hrVideo');
    var lensBox = document.getElementById('hrLensBox');
    var fingerBadge = document.getElementById('hrFingerStatus');
    var qualityText = document.getElementById('hrQualityText');
    var qualityBar = document.getElementById('hrQualityBar');
    var bpmValueEl = document.getElementById('hrBpmValue');
    var confidencePill = document.getElementById('hrConfidencePill');
    var heartIcon = document.getElementById('hrHeartIcon');
    var waveformCanvas = document.getElementById('hrWaveformCanvas');
    var instructionEl = document.getElementById('hrInstructionText');
    var countdownEl = document.getElementById('hrCountdownText');
    var startStopBtn = document.getElementById('hrStartStopBtn');
    var torchBtn = document.getElementById('hrTorchBtn');
    var useBpmBtn = document.getElementById('hrUseBpmBtn');
    var cameraErrorEl = document.getElementById('hrCameraError');

    var tabCamera = document.getElementById('hrTabCamera');
    var tabTap = document.getElementById('hrTabTap');
    var cameraPanel = document.getElementById('hrCameraPanel');
    var tapPanel = document.getElementById('hrTapPanel');

    var tapPulseBtn = document.getElementById('tapPulseBtn');
    var tapResetBtn = document.getElementById('tapResetBtn');
    var tapUseBpmBtn = document.getElementById('tapUseBpmBtn');
    var tapBpmValueEl = document.getElementById('tapBpmValue');
    var tapCountText = document.getElementById('tapCountText');

    // Offscreen sampling canvas
    var procCanvas = document.createElement('canvas');
    procCanvas.width = 120;
    procCanvas.height = 90;
    var procCtx = procCanvas.getContext('2d', { willReadFrequently: true });
    var waveCtx = waveformCanvas ? waveformCanvas.getContext('2d') : null;

    // Runtime state
    var stream = null;
    var videoTrack = null;
    var torchSupported = false;
    var torchEnabled = false;
    var running = false;
    var rafId = null;

    var samplesRed = [];
    var samplesGreen = [];
    var prevMeanR = null;
    var prevMeanG = null;
    var cleanStartTime = null;
    var smoothedBpm = null;
    var latestCameraBpm = null;
    var latestConfidence = 'Waiting';
    var latestWave = [];
    var lastAnalysisTime = 0;

    // Tap pulse state
    var tapTimestamps = [];
    var latestTapBpm = null;

    function drawWaveform(points) {
      if (!waveCtx || !waveformCanvas) return;
      var w = waveformCanvas.width;
      var h = waveformCanvas.height;
      waveCtx.fillStyle = '#0f172a';
      waveCtx.fillRect(0, 0, w, h);

      // Subtle grid line
      waveCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      waveCtx.lineWidth = 1;
      waveCtx.beginPath();
      waveCtx.moveTo(0, h / 2);
      waveCtx.lineTo(w, h / 2);
      waveCtx.stroke();

      if (!points || points.length < 4) return;

      var displayPts = points.slice(-150); // ~5 seconds
      var min = displayPts[0],
        max = displayPts[0];
      for (var i = 1; i < displayPts.length; i++) {
        if (displayPts[i] < min) min = displayPts[i];
        if (displayPts[i] > max) max = displayPts[i];
      }
      var range = max - min || 1;

      waveCtx.strokeStyle = '#10b981';
      waveCtx.lineWidth = 2.2;
      waveCtx.lineJoin = 'round';
      waveCtx.beginPath();
      for (var j = 0; j < displayPts.length; j++) {
        var x = (j / (displayPts.length - 1)) * w;
        var norm = (displayPts[j] - min) / range;
        var y = h - 10 - norm * (h - 20);
        if (j === 0) waveCtx.moveTo(x, y);
        else waveCtx.lineTo(x, y);
      }
      waveCtx.stroke();
    }

    function setConfidenceBadge(label) {
      confidencePill.textContent = label;
      confidencePill.className = 'pill ';
      if (label === 'High' || label === 'Locked') {
        confidencePill.className += 'pill-accent';
      } else if (label === 'Moderate') {
        confidencePill.className += 'pill-info';
      } else if (label === 'Low' || label === 'Hold Still') {
        confidencePill.className += 'pill-warning';
      } else {
        confidencePill.className += 'pill-neutral';
      }
    }

    function updateQualityUI(pct) {
      var clamped = Math.max(0, Math.min(100, Math.round(pct)));
      qualityText.textContent = clamped + '%';
      qualityBar.style.width = clamped + '%';
      qualityBar.style.backgroundColor =
        clamped >= 65 ? '#10b981' : clamped >= 35 ? '#f59e0b' : '#ef4444';
    }

    function resetScanBuffers() {
      samplesRed = [];
      samplesGreen = [];
      prevMeanR = null;
      prevMeanG = null;
      cleanStartTime = null;
      smoothedBpm = null;
      latestWave = [];
      drawWaveform([]);
    }

    async function setTorch(on) {
      if (!videoTrack || !torchSupported) return;
      try {
        await videoTrack.applyConstraints({ advanced: [{ torch: Boolean(on) }] });
        torchEnabled = Boolean(on);
        torchBtn.textContent = torchEnabled ? 'Flash: On' : 'Flash: Off';
      } catch (err) {
        torchBtn.hidden = true;
      }
    }

    function stopCamera(preserveResult) {
      running = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (videoTrack && torchSupported && torchEnabled) {
        try {
          videoTrack.applyConstraints({ advanced: [{ torch: false }] });
        } catch (err) {
          // Ignore cleanup errors
        }
      }
      if (stream) {
        stream.getTracks().forEach(function (track) {
          track.stop();
        });
      }
      stream = null;
      videoTrack = null;
      torchSupported = false;
      torchEnabled = false;
      torchBtn.hidden = true;
      if (video) video.srcObject = null;
      lensBox.classList.remove('signal-good');
      startStopBtn.textContent = 'Start Camera Scan';
      fingerBadge.textContent = preserveResult && latestCameraBpm ? 'Scan Complete' : 'Camera Idle';

      if (!preserveResult) {
        countdownEl.textContent = SCAN_DURATION_SEC + 's';
      }
    }

    function processFrame(now) {
      if (!running) return;
      rafId = requestAnimationFrame(processFrame);

      if (!video || video.readyState < 2) return;

      procCtx.drawImage(video, 0, 0, procCanvas.width, procCanvas.height);
      // Sample center 40%x40% ROI to avoid edge vignetting
      var roiX = Math.floor(procCanvas.width * 0.3);
      var roiY = Math.floor(procCanvas.height * 0.3);
      var roiW = Math.floor(procCanvas.width * 0.4);
      var roiH = Math.floor(procCanvas.height * 0.4);
      var imgData = procCtx.getImageData(roiX, roiY, roiW, roiH).data;

      var pixelCount = roiW * roiH;
      var sumR = 0,
        sumG = 0,
        sumB = 0,
        sumLum = 0,
        sumLumSq = 0,
        clipped = 0;

      for (var i = 0; i < imgData.length; i += 4) {
        var r = imgData[i];
        var g = imgData[i + 1];
        var b = imgData[i + 2];
        sumR += r;
        sumG += g;
        sumB += b;
        var lum = 0.299 * r + 0.587 * g + 0.114 * b;
        sumLum += lum;
        sumLumSq += lum * lum;
        if (r >= 253 && g >= 253) clipped++;
      }

      var meanR = sumR / pixelCount;
      var meanG = sumG / pixelCount;
      var meanB = sumB / pixelCount;
      var meanLum = sumLum / pixelCount;
      var spatialStd = Math.sqrt(Math.max(0, sumLumSq / pixelCount - meanLum * meanLum));
      var clippedRatio = clipped / pixelCount;

      // Finger-over-lens check:
      // Case A (torch/bright light): strong red dominance, not blown out
      // Case B (ambient light without torch): warm tint + uniform covered-lens low spatial contrast
      var redDominant = meanR > 75 && meanR > meanG * 1.18 && meanR > meanB * 1.3;
      var uniformCovered = meanR > 42 && meanR >= meanB * 1.12 && spatialStd < 28;
      var fingerPresent = (redDominant || uniformCovered) && clippedRatio < 0.85;

      // Motion spike guard
      var motionSpike =
        prevMeanR !== null &&
        (Math.abs(meanR - prevMeanR) > 14 || Math.abs(meanG - prevMeanG) > 14);
      prevMeanR = meanR;
      prevMeanG = meanG;

      if (!fingerPresent) {
        lensBox.classList.remove('signal-good');
        fingerBadge.textContent = 'Place Finger on Lens';
        instructionEl.textContent =
          'Gently cover the rear camera lens (and flash if on) with your fingertip.';
        setConfidenceBadge('Waiting');
        updateQualityUI(5);
        resetScanBuffers();
        countdownEl.textContent = SCAN_DURATION_SEC + 's';
        return;
      }

      if (motionSpike) {
        fingerBadge.textContent = 'Hold Still...';
        instructionEl.textContent = 'Movement detected — keep your fingertip steady on the lens.';
        setConfidenceBadge('Hold Still');
        // Trim only recent 0.5s artifact rather than wiping whole window if we have data
        var cutoffMotion = now - 500;
        samplesRed = samplesRed.filter(function (s) {
          return s.t < cutoffMotion;
        });
        samplesGreen = samplesGreen.filter(function (s) {
          return s.t < cutoffMotion;
        });
        return;
      }

      lensBox.classList.add('signal-good');
      fingerBadge.textContent = 'Signal Detected';

      if (!cleanStartTime) {
        cleanStartTime = now;
      }

      // Invert optical intensity because arterial blood volume increases absorption
      samplesRed.push({ t: now, v: -Math.log(Math.max(1, meanR) / 255) });
      samplesGreen.push({ t: now, v: -Math.log(Math.max(1, meanG) / 255) });

      var windowCutoff = now - MAX_BUFFER_SEC * 1000;
      while (samplesRed.length && samplesRed[0].t < windowCutoff) samplesRed.shift();
      while (samplesGreen.length && samplesGreen[0].t < windowCutoff) samplesGreen.shift();

      // Choose green channel when well-exposed (highest hemoglobin SNR), else red channel
      var chosenSamples = meanG >= 18 && meanG <= 238 ? samplesGreen : samplesRed;

      var elapsedSec = (now - cleanStartTime) / 1000;
      var remainingSec = Math.max(0, Math.ceil(SCAN_DURATION_SEC - elapsedSec));
      countdownEl.textContent = remainingSec + 's';

      // Run DSP every ~250ms to keep UI responsive at 30+ fps
      if (now - lastAnalysisTime >= 250) {
        lastAnalysisTime = now;
        var res = analyzePpgWindow(chosenSamples);
        if (res.filtered.length) {
          latestWave = res.filtered;
          drawWaveform(latestWave);
        }

        if (!res.ready) {
          instructionEl.textContent = 'Calibrating pulse signal... keep holding gently.';
          updateQualityUI(20);
        } else {
          updateQualityUI(res.quality);
          setConfidenceBadge(res.confidence);

          if (res.quality >= 35 && res.bpm >= 42 && res.bpm <= 195) {
            if (smoothedBpm === null) {
              smoothedBpm = res.bpm;
            } else {
              // Bounded EMA prevents wild jumps
              var delta = Math.max(-8, Math.min(8, res.bpm - smoothedBpm));
              smoothedBpm = smoothedBpm + 0.35 * delta;
            }
            latestCameraBpm = Math.round(smoothedBpm);
            latestConfidence = res.confidence;
            bpmValueEl.textContent = String(latestCameraBpm);
            useBpmBtn.disabled = false;
            heartIcon.classList.toggle('beat');
            instructionEl.textContent =
              elapsedSec < SCAN_DURATION_SEC
                ? 'Reading pulse — keep still until timer finishes for peak accuracy.'
                : 'Measurement complete!';
          } else {
            instructionEl.textContent =
              'Signal noisy — relax finger pressure slightly (do not press too hard).';
          }
        }
      }

      // Auto-complete at 15 seconds if we have a valid reading
      if (elapsedSec >= SCAN_DURATION_SEC && latestCameraBpm !== null) {
        setConfidenceBadge('Locked (' + latestConfidence + ')');
        instructionEl.textContent =
          'Locked reading: ' + latestCameraBpm + ' BPM. You can add it to your activity note.';
        onSaveReading({
          bpm: latestCameraBpm,
          method: 'Camera',
          confidence: latestConfidence
        });
        stopCamera(true);
      }
    }

    async function startCameraScan() {
      cameraErrorEl.textContent = '';

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        cameraErrorEl.textContent =
          'Camera access is unavailable in this browser/context (requires HTTPS or localhost). Use the Tap Pulse tab anytime!';
        return;
      }

      try {
        startStopBtn.disabled = true;
        startStopBtn.textContent = 'Starting...';
        resetScanBuffers();
        latestCameraBpm = null;
        bpmValueEl.textContent = '--';
        useBpmBtn.disabled = true;
        countdownEl.textContent = SCAN_DURATION_SEC + 's';
        updateQualityUI(0);
        setConfidenceBadge('Starting');

        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 30 }
          },
          audio: false
        });

        video.srcObject = stream;
        await video.play();

        var tracks = stream.getVideoTracks();
        videoTrack = tracks[0] || null;

        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          var caps = videoTrack.getCapabilities();
          if (caps && caps.torch) {
            torchSupported = true;
            torchBtn.hidden = false;
            await setTorch(true);
          }
        }

        running = true;
        startStopBtn.disabled = false;
        startStopBtn.textContent = 'Stop Scan';
        fingerBadge.textContent = 'Place Finger on Lens';
        rafId = requestAnimationFrame(processFrame);
      } catch (err) {
        stopCamera(false);
        startStopBtn.disabled = false;
        cameraErrorEl.textContent =
          'Could not access camera (' +
          (err && err.name ? err.name : 'permission denied') +
          '). On laptops or without camera permission, switch to Tap Pulse.';
      }
    }

    // Tap Pulse handler (works seamlessly on laptops & phones)
    function registerTap() {
      var now = performance.now();
      if (tapTimestamps.length > 0) {
        var gap = now - tapTimestamps[tapTimestamps.length - 1];
        // Ignore accidental bounce < 240ms
        if (gap < 240) return;
        // Auto-reset if paused > 2.6 seconds
        if (gap > 2600) {
          tapTimestamps = [];
        }
      }
      tapTimestamps.push(now);

      if (tapTimestamps.length < 3) {
        tapCountText.textContent =
          'Keep tapping in rhythm (' + tapTimestamps.length + ' taps — need at least 4).';
        return;
      }

      var intervals = [];
      for (var i = 1; i < tapTimestamps.length; i++) {
        intervals.push((tapTimestamps[i] - tapTimestamps[i - 1]) / 1000);
      }
      var med = median(intervals);
      var filtered = intervals.filter(function (dt) {
        return Math.abs(dt - med) <= 0.25 * med;
      });
      var effectiveMed = filtered.length >= 2 ? median(filtered) : med;
      var bpm = Math.round(60 / effectiveMed);

      if (bpm >= 35 && bpm <= 220) {
        latestTapBpm = bpm;
        tapBpmValueEl.textContent = String(bpm);
        tapUseBpmBtn.disabled = false;
        tapCountText.textContent =
          tapTimestamps.length +
          ' taps recorded' +
          (tapTimestamps.length >= 8 ? ' — steady estimate!' : ' — tap a few more for best accuracy.');
      }
    }

    function resetTapPulse() {
      tapTimestamps = [];
      latestTapBpm = null;
      tapBpmValueEl.textContent = '--';
      tapUseBpmBtn.disabled = true;
      tapCountText.textContent = 'Tap or press Spacebar in rhythm with your pulse (0 taps).';
    }

    function switchTab(mode) {
      var isCam = mode === 'camera';
      tabCamera.classList.toggle('active', isCam);
      tabCamera.setAttribute('aria-selected', String(isCam));
      tabTap.classList.toggle('active', !isCam);
      tabTap.setAttribute('aria-selected', String(!isCam));
      cameraPanel.hidden = !isCam;
      tapPanel.hidden = isCam;
      if (!isCam && running) {
        stopCamera(false);
      }
    }

    // Bind UI events
    tabCamera.addEventListener('click', function () {
      switchTab('camera');
    });
    tabTap.addEventListener('click', function () {
      switchTab('tap');
    });

    startStopBtn.addEventListener('click', function () {
      if (running) {
        stopCamera(Boolean(latestCameraBpm));
      } else {
        startCameraScan();
      }
    });

    torchBtn.addEventListener('click', function () {
      setTorch(!torchEnabled);
    });

    useBpmBtn.addEventListener('click', function () {
      if (latestCameraBpm) {
        onApplyToNote(latestCameraBpm);
      }
    });

    tapPulseBtn.addEventListener('click', registerTap);
    tapResetBtn.addEventListener('click', resetTapPulse);
    tapUseBpmBtn.addEventListener('click', function () {
      if (latestTapBpm) {
        onSaveReading({ bpm: latestTapBpm, method: 'Tap', confidence: 'Manual' });
        onApplyToNote(latestTapBpm);
      }
    });

    // Spacebar shortcut when Tap Pulse panel is active and user isn't typing in a field
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && !tapPanel.hidden) {
        var tag = document.activeElement && document.activeElement.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && tag !== 'BUTTON') {
          e.preventDefault();
          registerTap();
        }
      }
    });

    // Turn off camera/torch safely if tab goes hidden
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && running) {
        stopCamera(false);
      }
    });

    drawWaveform([]);

    return {
      stop: function () {
        stopCamera(false);
      },
      analyzePpgWindow: analyzePpgWindow
    };
  }

  global.KeyToFitHeartRate = {
    createController: createController,
    analyzePpgWindow: analyzePpgWindow
  };
})(window);
