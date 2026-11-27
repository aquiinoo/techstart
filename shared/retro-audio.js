// Sintetizador chiptune 8-bit com Web Audio API.
(function () {
  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  var C2 = 36, D2 = 38, Eb2 = 39, F2 = 41, G2 = 43, Ab2 = 44, Bb2 = 46;
  var C3 = 48, D3 = 50, Eb3 = 51, F3 = 53, G3 = 55, Ab3 = 56, Bb3 = 58;
  var C4 = 60, D4 = 62, Eb4 = 63, F4 = 65, G4 = 67, Ab4 = 68, Bb4 = 70;
  var C5 = 72, D5 = 74, Eb5 = 75, F5 = 77, G5 = 79, Ab5 = 80, Bb5 = 82, C6 = 84;
  var B2 = 47, B3 = 59, B4 = 71;
  var _ = null;

  var LEAD_PATTERN = [
    C5, _, Eb5, _, G5, _, Eb5, _, C5, _, G4, _, Bb4, _, C5, _,
    Ab4, _, C5, _, Eb5, _, C5, _, Ab4, _, Eb5, _, G5, _, F5, _,
    Eb5, _, G5, _, Bb5, _, G5, _, Eb5, _, Bb4, _, G4, _, Bb4, _,
    F5, _, Eb5, _, D5, _, Bb4, _, D5, _, F5, _, G5, _, D5, _,
    F5, _, Ab5, _, C6, _, Ab5, _, G5, _, Eb5, _, C5, _, Eb5, _,
    Ab5, _, G5, _, F5, _, Eb5, _, F5, _, D5, _, Bb4, _, D5, _,
    C5, Eb5, G5, _, C6, _, Bb5, _, G5, _, Eb5, _, G5, _, Bb5, _,
    G5, _, F5, _, D5, _, B4, D5, _, G5, _, B4, D5, F5, G5, _
  ];

  var BASS_PATTERN = [
    C2, _, C3, _, C2, _, C3, _, C2, _, C3, _, Bb2, _, G2, _,
    Ab2, _, Ab3, _, Ab2, _, Ab3, _, Ab2, _, Ab3, _, G2, _, F2, _,
    Eb2, _, Eb3, _, Eb2, _, Eb3, _, Eb2, _, Eb3, _, D2, _, Bb2, _,
    Bb2, _, Bb3, _, Bb2, _, Bb3, _, G2, _, G3, _, G2, _, B2, _,
    F2, _, F3, _, F2, _, F3, _, C2, _, C3, _, C2, _, C3, _,
    Ab2, _, Ab3, _, Ab2, _, Ab3, _, Bb2, _, Bb3, _, Bb2, _, Bb3, _,
    C2, _, C3, _, C2, _, C3, _, Eb2, _, Eb3, _, Eb2, _, Eb3, _,
    G2, _, G3, _, G2, _, G3, _, G2, _, D3, _, G2, _, B2, _
  ];

  var ARP_PATTERN = [
    C4, Eb4, G4, Eb4, C4, Eb4, G4, Eb4, C4, Eb4, G4, Eb4, C4, Eb4, G4, Eb4,
    Ab3, C4, Eb4, C4, Ab3, C4, Eb4, C4, Ab3, C4, Eb4, C4, Ab3, C4, Eb4, C4,
    Eb4, G4, Bb4, G4, Eb4, G4, Bb4, G4, Eb4, G4, Bb4, G4, Eb4, G4, Bb4, G4,
    Bb3, D4, F4, D4, Bb3, D4, F4, D4, G3, B3, D4, B3, G3, B3, D4, B3,
    F4, Ab4, C5, Ab4, F4, Ab4, C5, Ab4, C4, Eb4, G4, Eb4, C4, Eb4, G4, Eb4,
    Ab3, C4, Eb4, C4, Ab3, C4, Eb4, C4, Bb3, D4, F4, D4, Bb3, D4, F4, D4,
    C4, Eb4, G4, Eb4, C4, Eb4, G4, Eb4, Eb4, G4, Bb4, G4, Eb4, G4, Bb4, G4,
    G3, B3, D4, F4, G3, B3, D4, F4, G3, B3, D4, F4, G4, F4, D4, B3
  ];

  function RetroAudioEngine() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.timerId = null;
    this.isPlaying = false;
    this.currentStep = 0;
    this.nextNoteTime = 0;
    this.volume = 0.22;
    this.bpm = 136;
  }

  RetroAudioEngine.prototype.ensureContext = function () {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(function (error) {
        console.error("Não foi possível iniciar o áudio:", error);
      });
    }
    return this.ctx;
  };

  RetroAudioEngine.prototype.createNoiseBuffer = function (ctx) {
    var bufferSize = ctx.sampleRate * 0.25;
    var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  };

  RetroAudioEngine.prototype.scheduleNote = function (step, time) {
    if (!this.ctx || !this.masterGain) return;
    var stepDuration = 60 / this.bpm / 4;

    var leadMidi = LEAD_PATTERN[step];
    if (leadMidi !== null) {
      var osc = this.ctx.createOscillator();
      var gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(mtof(leadMidi), time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.14, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.05, time + stepDuration * 1.4);
      gain.gain.linearRampToValueAtTime(0.0001, time + stepDuration * 1.75);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(time);
      osc.stop(time + stepDuration * 1.8);
    }

    var arpMidi = ARP_PATTERN[step];
    if (arpMidi !== null) {
      var arpOsc = this.ctx.createOscillator();
      var arpGain = this.ctx.createGain();
      arpOsc.type = "square";
      arpOsc.frequency.setValueAtTime(mtof(arpMidi), time);
      arpGain.gain.setValueAtTime(0.001, time);
      arpGain.gain.linearRampToValueAtTime(0.05, time + 0.008);
      arpGain.gain.exponentialRampToValueAtTime(0.001, time + stepDuration * 0.85);
      arpOsc.connect(arpGain);
      arpGain.connect(this.masterGain);
      arpOsc.start(time);
      arpOsc.stop(time + stepDuration * 0.9);
    }

    var bassMidi = BASS_PATTERN[step];
    if (bassMidi !== null) {
      var bassOsc = this.ctx.createOscillator();
      var bassGain = this.ctx.createGain();
      bassOsc.type = "triangle";
      bassOsc.frequency.setValueAtTime(mtof(bassMidi), time);
      bassGain.gain.setValueAtTime(0.001, time);
      bassGain.gain.linearRampToValueAtTime(0.24, time + 0.01);
      bassGain.gain.exponentialRampToValueAtTime(0.01, time + stepDuration * 1.5);
      bassOsc.connect(bassGain);
      bassGain.connect(this.masterGain);
      bassOsc.start(time);
      bassOsc.stop(time + stepDuration * 1.55);
    }

    var beatStep = step % 16;
    if (beatStep === 0 || beatStep === 8 || (beatStep === 10 && Math.floor(step / 16) % 2 === 1)) {
      this.playKick(time);
    }
    if (beatStep === 4 || beatStep === 12) {
      this.playSnare(time);
    }
    if (beatStep % 2 === 1) {
      this.playHiHat(time);
    }
  };

  RetroAudioEngine.prototype.playKick = function (time) {
    if (!this.ctx || !this.masterGain) return;
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);
    gain.gain.setValueAtTime(0.28, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.11);
  };

  RetroAudioEngine.prototype.playSnare = function (time) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    var noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    var filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, time);
    var gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
    noise.stop(time + 0.1);
  };

  RetroAudioEngine.prototype.playHiHat = function (time) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    var noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    var filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(6500, time);
    var gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.045, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
    noise.stop(time + 0.04);
  };

  RetroAudioEngine.prototype.scheduler = function () {
    if (!this.ctx || !this.isPlaying) return;
    if (this.ctx.state !== "running") {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      return;
    }
    var stepDuration = 60 / this.bpm / 4;
    var lookahead = 0.12;
    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      this.scheduleNote(this.currentStep, this.nextNoteTime);
      this.nextNoteTime += stepDuration;
      this.currentStep = (this.currentStep + 1) % LEAD_PATTERN.length;
    }
  };

  RetroAudioEngine.prototype.start = function () {
    var ctx = this.ensureContext();
    if (!ctx) return false;
    if (this.isPlaying) return true;
    var self = this;
    this.isPlaying = true;
    this.nextNoteTime = ctx.currentTime + 0.05;
    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
      this.masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(this.volume, ctx.currentTime + 0.15);
    }
    this.timerId = window.setInterval(function () {
      self.scheduler();
    }, 30);
    return true;
  };

  RetroAudioEngine.prototype.stop = function () {
    this.isPlaying = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, this.ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.08);
    }
  };

  RetroAudioEngine.prototype.getIsPlaying = function () {
    return this.isPlaying;
  };

  window.TechStartRetroAudio = new RetroAudioEngine();
})();
