/**
 * boringphysics - Procedural Web Audio Acoustic & Vocal Foley Engine
 * Synthesizes material-specific impacts, glass shatters, explosions, splashes,
 * and funny deep-voice formant human reactions ("AH!", "OOF!", "AAAAH!", "WHOA!")
 * plus comic metallic BONK and rubber BOING effects. Zero external audio files.
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});

  class PhysicsAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.funnyEnabled = true;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.lastImpactAt = 0;
      this.lastSplashAt = 0;
      this.lastVoiceAt = 0;
      this.lastBonkAt = 0;
      this.activeVoices = 0;
      this.maxVoices = 16;
      this.volume = 0.42;
      this.voiceIndex = 0;
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? this.volume : 0;
        this.masterGain.connect(this.ctx.destination);
        // Create 1.5-second pink-ish noise buffer
        const sr = this.ctx.sampleRate;
        const len = Math.round(sr * 1.5);
        this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
        const data = this.noiseBuffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.4));
        }
      } catch (_) {
        this.ctx = null;
      }
    }

    setEnabled(flag) {
      this.enabled = !!flag;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.02);
      }
    }

    setFunnyEnabled(flag) {
      this.funnyEnabled = !!flag;
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.masterGain && this.ctx && this.enabled) {
        this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
    }

    _canPlay(minGapMs = 24) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return false;
      if (this.activeVoices >= this.maxVoices) return false;
      const now = performance.now();
      if (now - this.lastImpactAt < minGapMs) return false;
      this.lastImpactAt = now;
      return true;
    }

    /**
     * Deep-voice human formant vocal reaction ("AH!", "OOF!", "AAAAH!", "WHOA!")
     * Built from a sawtooth glottal source shaped by 3 vocal tract formant filters
     * plus breathy fricative aspiration noise and chest resonance.
     */
    humanHurt(severity = 0.6, forcedStyle = null) {
      if (!this.enabled || !this.funnyEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = performance.now();
      if (!forcedStyle && now - this.lastVoiceAt < 340) return;
      this.lastVoiceAt = now;

      const t = this.ctx.currentTime;
      const sev = Math.max(0.2, Math.min(1, severity));

      // Rotate deep vocal reaction styles
      const styles = ['ah_short', 'oof', 'ah_long', 'whoa', 'grunt'];
      const style = forcedStyle || styles[(this.voiceIndex++) % styles.length];

      // Deep male chest fundamental frequency (~78 - 118 Hz)
      let f0Start = 108;
      let f0Mid = 96;
      let f0End = 74;
      let dur = 0.34;
      // Vowel formant frequencies (Hz): F1, F2, F3
      let f1 = [720, 680, 580];   // /a/ open throat
      let f2 = [1120, 1080, 980];
      let f3 = [2450, 2380, 2250];
      let breathAmt = 0.24;

      if (style === 'oof') {
        f0Start = 102; f0Mid = 84; f0End = 62; dur = 0.26;
        f1 = [340, 310, 280];     // /u/ -> /o/ gut punch
        f2 = [760, 660, 580];
        f3 = [2250, 2150, 2000];
        breathAmt = 0.36;
      } else if (style === 'ah_long') {
        f0Start = 128 + sev * 18; f0Mid = 108; f0End = 68; dur = 0.62;
        f1 = [760, 720, 560];
        f2 = [1180, 1100, 940];
        f3 = [2520, 2400, 2180];
        breathAmt = 0.22;
      } else if (style === 'whoa') {
        f0Start = 88; f0Mid = 124; f0End = 82; dur = 0.48;
        f1 = [440, 660, 540];     // /w-o-a/
        f2 = [720, 1080, 920];
        f3 = [2350, 2450, 2200];
        breathAmt = 0.16;
      } else if (style === 'grunt') {
        f0Start = 86; f0Mid = 76; f0End = 58; dur = 0.21;
        f1 = [540, 480, 420];
        f2 = [960, 880, 820];
        f3 = [2200, 2100, 1980];
        breathAmt = 0.32;
      } else {
        // Classic crisp deep "AH!"
        f0Start = 118 + sev * 16; f0Mid = 102; f0End = 74; dur = 0.30;
        f1 = [750, 700, 620];
        f2 = [1150, 1090, 1000];
        f3 = [2480, 2380, 2280];
        breathAmt = 0.28;
      }

      // Glottal buzz source (dual detuned oscillators for rich vocal cords)
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(f0Start, t);
      osc1.frequency.exponentialRampToValueAtTime(f0Mid, t + dur * 0.42);
      osc1.frequency.exponentialRampToValueAtTime(f0End, t + dur);
      osc2.frequency.setValueAtTime(f0Start * 0.996, t);
      osc2.frequency.exponentialRampToValueAtTime(f0Mid * 0.996, t + dur * 0.42);
      osc2.frequency.exponentialRampToValueAtTime(f0End * 0.994, t + dur);

      // Subtle natural vocal vibrato
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 6.2;
      lfoGain.gain.value = 3.2;
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      // Combine glottal signal
      const voiceBus = this.ctx.createGain();
      const g1 = this.ctx.createGain(); g1.gain.value = 0.65;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.55;
      osc1.connect(g1); g1.connect(voiceBus);
      osc2.connect(g2); g2.connect(voiceBus);

      // Breathy throat noise mixed in
      const breathSrc = this.ctx.createBufferSource();
      breathSrc.buffer = this.noiseBuffer;
      const breathGain = this.ctx.createGain();
      breathGain.gain.setValueAtTime(breathAmt * 0.5, t);
      breathGain.gain.exponentialRampToValueAtTime(0.01, t + dur);
      breathSrc.connect(breathGain);
      breathGain.connect(voiceBus);

      // 3 parallel vocal tract formant bandpass filters
      const outGain = this.ctx.createGain();
      const amp = 0.42 + sev * 0.36;
      outGain.gain.setValueAtTime(0.001, t);
      outGain.gain.linearRampToValueAtTime(amp, t + 0.022);
      outGain.gain.setValueAtTime(amp * 0.92, t + dur * 0.45);
      outGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      const formants = [
        { freqs: f1, q: 5.5, gain: 0.95 },
        { freqs: f2, q: 7.5, gain: 0.58 },
        { freqs: f3, q: 9.0, gain: 0.24 },
      ];
      formants.forEach((fm) => {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = fm.q;
        bp.frequency.setValueAtTime(fm.freqs[0], t);
        bp.frequency.exponentialRampToValueAtTime(fm.freqs[1], t + dur * 0.45);
        bp.frequency.exponentialRampToValueAtTime(fm.freqs[2], t + dur);
        const fg = this.ctx.createGain();
        fg.gain.value = fm.gain;
        voiceBus.connect(bp);
        bp.connect(fg);
        fg.connect(outGain);
      });

      // Chest low-pass warmth
      const chest = this.ctx.createBiquadFilter();
      chest.type = 'lowpass';
      chest.frequency.value = 1850;
      const chestBoost = this.ctx.createBiquadFilter();
      chestBoost.type = 'lowshelf';
      chestBoost.frequency.value = 190;
      chestBoost.gain.value = 7.5;

      outGain.connect(chestBoost);
      chestBoost.connect(chest);
      chest.connect(this.masterGain);

      osc1.start(t);
      osc2.start(t);
      lfo.start(t);
      breathSrc.start(t, Math.random() * 0.4, dur + 0.05);
      osc1.stop(t + dur + 0.02);
      osc2.stop(t + dur + 0.02);
      lfo.stop(t + dur + 0.02);
    }

    /**
     * Comedic resonant metallic BONK (for hard head impacts & heavy steel strikes)
     */
    bonk(strength = 0.7) {
      if (!this.enabled || !this.funnyEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = performance.now();
      if (now - this.lastBonkAt < 220) return;
      this.lastBonkAt = now;

      const t = this.ctx.currentTime;
      const amp = Math.min(0.65, 0.25 + strength * 0.4);
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(170, t + 0.14);

      const over = this.ctx.createOscillator();
      over.type = 'sine';
      over.frequency.setValueAtTime(980, t);
      over.frequency.exponentialRampToValueAtTime(640, t + 0.22);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

      const og = this.ctx.createGain();
      og.gain.value = 0.45;

      osc.connect(g);
      over.connect(og);
      og.connect(g);
      g.connect(this.masterGain);

      osc.start(t);
      over.start(t);
      osc.stop(t + 0.28);
      over.stop(t + 0.28);
    }

    /**
     * Funny springy BOING (for big rubber bounces & trampoline hits)
     */
    boing(strength = 0.6) {
      if (!this.enabled || !this.funnyEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.08);

      const lfo = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lfo.frequency.value = 18;
      lg.gain.setValueAtTime(75, t);
      lg.gain.exponentialRampToValueAtTime(4, t + 0.42);
      lfo.connect(lg);
      lg.connect(osc.frequency);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(Math.min(0.45, 0.2 + strength * 0.25), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.46);
      lfo.stop(t + 0.46);
    }

    impact(kind, impulseNorm, massKg) {
      if (!this._canPlay(24)) return;
      const intensity = Math.max(0, Math.min(1, impulseNorm));
      if (intensity < 0.06) return;

      const t = this.ctx.currentTime;
      const sizePitch = Math.max(0.45, Math.min(1.8, 1.35 / Math.pow(Math.max(0.2, massKg), 0.22)));
      this.activeVoices++;

      const gain = this.ctx.createGain();
      gain.connect(this.masterGain);

      if (kind === 'metal' || kind === 'copper') {
        const base = (kind === 'copper' ? 520 : 680) * sizePitch;
        const ratios = [1, 2.71, 4.18];
        gain.gain.setValueAtTime(intensity * 0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36 + intensity * 0.3);
        ratios.forEach((r, idx) => {
          const osc = this.ctx.createOscillator();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(base * r, t);
          const og = this.ctx.createGain();
          og.gain.value = idx === 0 ? 0.6 : 0.25 / idx;
          osc.connect(og);
          og.connect(gain);
          osc.start(t);
          osc.stop(t + 0.68);
        });
        setTimeout(() => { this.activeVoices = Math.max(0, this.activeVoices - 1); }, 420);
      } else if (kind === 'glass') {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3200 * sizePitch, t);
        bp.Q.value = 3.2;
        gain.gain.setValueAtTime(intensity * 0.3, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        src.connect(bp);
        bp.connect(gain);
        src.start(t, Math.random() * 0.5, 0.16);
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2400 * sizePitch, t);
        const og = this.ctx.createGain();
        og.gain.setValueAtTime(intensity * 0.18, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(og);
        og.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.23);
        setTimeout(() => { this.activeVoices = Math.max(0, this.activeVoices - 1); }, 200);
      } else if (kind === 'wood') {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(230 * sizePitch, t);
        osc.frequency.exponentialRampToValueAtTime(95 * sizePitch, t + 0.09);
        gain.gain.setValueAtTime(intensity * 0.35, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(gain);
        osc.start(t);
        osc.stop(t + 0.12);
        setTimeout(() => { this.activeVoices = Math.max(0, this.activeVoices - 1); }, 130);
      } else if (kind === 'rubber') {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140 * sizePitch, t);
        osc.frequency.exponentialRampToValueAtTime(240 * sizePitch, t + 0.06);
        osc.frequency.exponentialRampToValueAtTime(110 * sizePitch, t + 0.14);
        gain.gain.setValueAtTime(intensity * 0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain);
        osc.start(t);
        osc.stop(t + 0.17);
        setTimeout(() => { this.activeVoices = Math.max(0, this.activeVoices - 1); }, 170);
      } else {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(125 * sizePitch, t);
        osc.frequency.exponentialRampToValueAtTime(48, t + 0.1);
        gain.gain.setValueAtTime(intensity * 0.36, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain);
        osc.start(t);
        osc.stop(t + 0.13);
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 480;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(intensity * 0.22, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        src.connect(lp);
        lp.connect(ng);
        ng.connect(this.masterGain);
        src.start(t, Math.random() * 0.5, 0.1);
        setTimeout(() => { this.activeVoices = Math.max(0, this.activeVoices - 1); }, 140);
      }
    }

    shatter() {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < 4; i++) {
        const delay = i * 0.025 + Math.random() * 0.02;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'highpass';
        bp.frequency.setValueAtTime(2200 + Math.random() * 3500, t + delay);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.24 - i * 0.04, t + delay);
        g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.18 + Math.random() * 0.1);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.masterGain);
        src.start(t + delay, Math.random() * 0.5, 0.28);
      }
    }

    explode(power = 1) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const amp = Math.min(1, 0.5 + power * 0.35);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(98, t);
      osc.frequency.exponentialRampToValueAtTime(22, t + 0.85);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(amp * 0.8, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.92);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.95);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1750, t);
      lp.frequency.exponentialRampToValueAtTime(120, t + 1.15);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.7, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.masterGain);
      src.start(t, 0, 1.3);
    }

    splash(strength = 0.5) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = performance.now();
      if (now - this.lastSplashAt < 110) return;
      this.lastSplashAt = now;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(650 + strength * 700, t);
      bp.frequency.exponentialRampToValueAtTime(260, t + 0.25);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(Math.min(0.4, strength * 0.3), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t, Math.random() * 0.5, 0.3);
    }

    slice() {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1800, t);
      bp.frequency.exponentialRampToValueAtTime(4200, t + 0.08);
      bp.Q.value = 4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t, Math.random() * 0.4, 0.12);
    }
  }

  PS.audio = new PhysicsAudio();
})(window);
