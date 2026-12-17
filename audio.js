// Polyphonic Christmas music box & sleigh-bell Web Audio synthesizer.
// Tuned for stutter-free mobile playback: playback latencyHint, generous lookahead buffer,
// shared filter graph, drift-recovery clamp, and synchronous iOS AudioContext unlock.

const NOTE_FREQ = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};

// Festive medley: Jingle Bells (chorus) + We Wish You a Merry Christmas (56 beats loop).
const MEDLEY = [
  // --- Jingle Bells Chorus ---
  { beat: 0, len: 1, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },
  { beat: 1, len: 1, lead: 'E5' },
  { beat: 2, len: 2, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'G3' },

  { beat: 4, len: 1, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },
  { beat: 5, len: 1, lead: 'E5' },
  { beat: 6, len: 2, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'G3' },

  { beat: 8, len: 1, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },
  { beat: 9, len: 1, lead: 'G5' },
  { beat: 10, len: 1.5, lead: 'C5', chord: ['C4', 'E4', 'G4'], bass: 'E3' },
  { beat: 11.5, len: 0.5, lead: 'D5' },
  { beat: 12, len: 3.5, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },

  { beat: 16, len: 1, lead: 'F5', chord: ['F4', 'A4', 'C5'], bass: 'F3' },
  { beat: 17, len: 1, lead: 'F5' },
  { beat: 18, len: 1.5, lead: 'F5', chord: ['F4', 'A4', 'C5'], bass: 'C3' },
  { beat: 19.5, len: 0.5, lead: 'F5' },

  { beat: 20, len: 1, lead: 'F5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },
  { beat: 21, len: 1, lead: 'E5' },
  { beat: 22, len: 1, lead: 'E5', chord: ['C4', 'E4', 'G4'], bass: 'G3' },
  { beat: 23, len: 0.5, lead: 'E5' },
  { beat: 23.5, len: 0.5, lead: 'E5' },

  { beat: 24, len: 1, lead: 'G5', chord: ['G3', 'B3', 'D4'], bass: 'G3' },
  { beat: 25, len: 1, lead: 'G5' },
  { beat: 26, len: 1, lead: 'F5', chord: ['G3', 'B3', 'F4'], bass: 'D3' },
  { beat: 27, len: 1, lead: 'D5' },
  { beat: 28, len: 3.5, lead: 'C5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },

  // --- We Wish You a Merry Christmas ---
  { beat: 32, len: 1, lead: 'G4', bass: 'G3' },
  { beat: 33, len: 1, lead: 'C5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },
  { beat: 34, len: 0.5, lead: 'C5' },
  { beat: 34.5, len: 0.5, lead: 'D5' },
  { beat: 35, len: 0.5, lead: 'C5' },
  { beat: 35.5, len: 0.5, lead: 'B4' },

  { beat: 36, len: 1, lead: 'A4', chord: ['F4', 'A4', 'C5'], bass: 'F3' },
  { beat: 37, len: 1, lead: 'A4' },
  { beat: 38, len: 1, lead: 'A4', chord: ['F4', 'A4', 'C5'], bass: 'D3' },

  { beat: 39, len: 1, lead: 'D5', chord: ['G3', 'B3', 'D4'], bass: 'G3' },
  { beat: 40, len: 0.5, lead: 'D5' },
  { beat: 40.5, len: 0.5, lead: 'E5' },
  { beat: 41, len: 0.5, lead: 'D5' },
  { beat: 41.5, len: 0.5, lead: 'C5' },

  { beat: 42, len: 1, lead: 'B4', chord: ['G3', 'B3', 'D4'], bass: 'G3' },
  { beat: 43, len: 1, lead: 'G4' },
  { beat: 44, len: 1, lead: 'G4', chord: ['C4', 'E4', 'G4'], bass: 'E3' },

  { beat: 45, len: 1, lead: 'E5', chord: ['A3', 'C4', 'E4'], bass: 'A3' },
  { beat: 46, len: 0.5, lead: 'E5' },
  { beat: 46.5, len: 0.5, lead: 'F5' },
  { beat: 47, len: 0.5, lead: 'E5' },
  { beat: 47.5, len: 0.5, lead: 'D5' },

  { beat: 48, len: 1, lead: 'C5', chord: ['F4', 'A4', 'C5'], bass: 'F3' },
  { beat: 49, len: 1, lead: 'A4' },
  { beat: 50, len: 0.5, lead: 'G4', chord: ['G3', 'B3', 'D4'], bass: 'G3' },
  { beat: 50.5, len: 0.5, lead: 'G4' },

  { beat: 51, len: 1, lead: 'A4', chord: ['F4', 'A4', 'C5'], bass: 'F3' },
  { beat: 52, len: 1, lead: 'D5', chord: ['G3', 'B3', 'D4'], bass: 'G3' },
  { beat: 53, len: 1, lead: 'B4' },
  { beat: 54, len: 2.0, lead: 'C5', chord: ['C4', 'E4', 'G4'], bass: 'C3' },
];

const TOTAL_BEATS = 56;
const BPM = 132;
const SEC_PER_BEAT = 60 / BPM;

export class ChristmasAudioEngine {
  constructor({ isMobile = false } = {}) {
    this.isMobile = isMobile;
    this.ctx = null;
    this.master = null;
    this.delayNode = null;
    this.bellFilter = null;
    this.noiseBuffer = null;
    this.isPlaying = false;
    this.timerId = null;
    this.nextStepTime = 0;
    this.stepIndex = 0;
    this.activeNodes = new Set();

    // Generous lookahead prevents mobile main-thread spikes (camera/WebGL) from starving the audio queue.
    this.lookaheadSec = isMobile ? 0.65 : 0.3;
    this.scheduleIntervalMs = isMobile ? 120 : 60;

    this.eventsByStep = new Map();
    for (const ev of MEDLEY) {
      const step = Math.round(ev.beat * 2);
      const list = this.eventsByStep.get(step) || [];
      list.push(ev);
      this.eventsByStep.set(step, list);
    }
  }

  _ensureContextSync() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      // Request 'playback' latencyHint for a larger hardware audio buffer (prevents mobile crackling/stutter).
      try {
        this.ctx = new AudioCtx({ latencyHint: 'playback' });
      } catch {
        this.ctx = new AudioCtx();
      }

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.ctx.destination);

      // Single shared bandpass filter reused by all sleigh bells (zero per-note filter allocations!).
      this.bellFilter = this.ctx.createBiquadFilter();
      this.bellFilter.type = 'bandpass';
      this.bellFilter.frequency.value = 7000;
      this.bellFilter.Q.value = 2.8;
      this.bellFilter.connect(this.master);

      // Subtle echo tail on desktop only (skipped on mobile to save continuous audio-thread DSP).
      if (!this.isMobile && typeof this.ctx.createDelay === 'function') {
        this.delayNode = this.ctx.createDelay(0.5);
        this.delayNode.delayTime.value = 0.22;
        const feedback = this.ctx.createGain();
        feedback.gain.value = 0.22;
        const wet = this.ctx.createGain();
        wet.gain.value = 0.25;

        this.delayNode.connect(feedback);
        feedback.connect(this.delayNode);
        this.delayNode.connect(wet);
        wet.connect(this.master);
      }

      // Pre-build short noise buffer for sleigh-bell shimmer.
      const len = Math.floor(this.ctx.sampleRate * 0.1);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
      this.noiseBuffer = buf;
    }

    // Must be called synchronously inside user click callback on iOS Safari.
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    // Play a 1-sample silent buffer synchronously to force iOS WebAudio hardware unlock.
    try {
      const unlockBuf = this.ctx.createBuffer(1, 1, 22050);
      const unlockSrc = this.ctx.createBufferSource();
      unlockSrc.buffer = unlockBuf;
      unlockSrc.connect(this.ctx.destination);
      unlockSrc.start(0);
    } catch {
      // Ignore if context is already active.
    }

    return this.ctx;
  }

  _trackNode(node, stopTime) {
    this.activeNodes.add(node);
    node.onended = () => {
      this.activeNodes.delete(node);
      try {
        node.disconnect();
      } catch {
        // noop
      }
    };
    if (stopTime !== undefined) {
      node.stop(stopTime);
    }
  }

  _playCelesta(freq, startTime, duration) {
    const ctx = this.ctx;
    const osc1 = ctx.createOscillator();
    const gain = ctx.createGain();
    const decay = Math.max(0.24, duration * (this.isMobile ? 1.25 : 1.15));

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(this.isMobile ? 0.28 : 0.24, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + decay);

    osc1.connect(gain);
    gain.connect(this.master);
    if (this.delayNode) gain.connect(this.delayNode);

    const stopAt = startTime + decay + 0.04;
    osc1.start(startTime);
    this._trackNode(osc1, stopAt);

    // Desktop adds bright upper octave chime overtone; mobile stays single-oscillator for lower audio-thread load.
    if (!this.isMobile) {
      const osc2 = ctx.createOscillator();
      const overtoneGain = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, startTime);
      overtoneGain.gain.setValueAtTime(0.22, startTime);
      osc2.connect(overtoneGain);
      overtoneGain.connect(gain);
      osc2.start(startTime);
      this._trackNode(osc2, stopAt);
    }
  }

  _playChord(notes, startTime, duration) {
    const ctx = this.ctx;
    // On mobile play 2 warm chord tones (root + third) instead of 3 to reduce concurrent voices cleanly.
    const count = this.isMobile ? Math.min(2, notes.length) : notes.length;
    for (let i = 0; i < count; i++) {
      const freq = NOTE_FREQ[notes[i]];
      if (!freq) continue;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = startTime + i * 0.018;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      this._trackNode(osc, t + duration + 0.05);
    }
  }

  _playBass(freq, startTime, duration) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.15, startTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(startTime);
    this._trackNode(osc, startTime + duration + 0.04);
  }

  _playSleighBell(startTime, accent) {
    if (!this.noiseBuffer || !this.bellFilter) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const gain = ctx.createGain();
    const peak = accent ? 0.095 : 0.045;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.085);

    src.connect(gain);
    gain.connect(this.bellFilter);
    src.start(startTime);
    this._trackNode(src, startTime + 0.1);
  }

  playCelebrationChime() {
    if (!this.ctx || !this.isPlaying) return;
    const now = this.ctx.currentTime + 0.03;
    const chime = this.isMobile ? ['C5', 'G5', 'A5'] : ['C5', 'E5', 'G5', 'A5'];
    chime.forEach((n, i) => {
      this._playCelesta(NOTE_FREQ[n], now + i * 0.07, 0.72);
    });
  }

  _scheduleAhead() {
    if (!this.isPlaying || !this.ctx) return;
    const now = this.ctx.currentTime;
    const halfBeatSec = SEC_PER_BEAT * 0.5;
    const totalSteps = TOTAL_BEATS * 2;

    // Drift protection: if main thread paused (e.g. tab switch or heavy spike), skip stale backlog cleanly
    // instead of firing multiple stacked notes at once.
    if (this.nextStepTime < now - 0.06) {
      this.nextStepTime = now + 0.06;
    }

    while (this.nextStepTime < now + this.lookaheadSec) {
      const step = this.stepIndex;
      const t = this.nextStepTime;

      // Mobile plays crisp beat-aligned sleigh bells (half the nodes); desktop plays eighth-note shimmer.
      if (!this.isMobile || step % 2 === 0) {
        this._playSleighBell(t, step % 2 === 0);
      }

      const events = this.eventsByStep.get(step);
      if (events) {
        for (const ev of events) {
          const dur = ev.len * SEC_PER_BEAT;
          if (ev.lead && NOTE_FREQ[ev.lead]) {
            this._playCelesta(NOTE_FREQ[ev.lead], t, dur);
          }
          if (ev.chord) {
            this._playChord(ev.chord, t, SEC_PER_BEAT * 1.8);
          }
          if (ev.bass && NOTE_FREQ[ev.bass]) {
            this._playBass(NOTE_FREQ[ev.bass], t, SEC_PER_BEAT * 1.55);
          }
        }
      }

      this.nextStepTime += halfBeatSec;
      this.stepIndex = (this.stepIndex + 1) % totalSteps;
    }
  }

  setBackgroundPaused(paused) {
    if (!this.ctx || !this.isPlaying) return;
    if (paused) {
      if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    } else if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      this.nextStepTime = this.ctx.currentTime + 0.08;
    }
  }

  // Must be called directly inside click/tap event handler.
  toggle() {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    return this.start();
  }

  start() {
    const ctx = this._ensureContextSync();
    if (!ctx) return false;

    this.isPlaying = true;
    this.stepIndex = 0;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.linearRampToValueAtTime(0.75, now + 0.06);

    this.nextStepTime = now + 0.06;
    this._scheduleAhead();
    this.timerId = window.setInterval(() => this._scheduleAhead(), this.scheduleIntervalMs);
    return true;
  }

  stop() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.linearRampToValueAtTime(0.0001, now + 0.045);

      for (const node of this.activeNodes) {
        try {
          node.stop(now + 0.05);
        } catch {
          // already stopped
        }
      }
      this.activeNodes.clear();
    }
  }
}
