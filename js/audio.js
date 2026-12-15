/**
 * Procedural sound effects. Nothing is loaded from a file — every blip,
 * boom, and fanfare is an oscillator or a noise burst.
 * Weapon noises live on each blaster in data/weapons.js.
 */
import { getWeapon } from "../data/weapons.js";

function noiseBuffer(ctx) {
  if (noiseBuffer.cache) return noiseBuffer.cache;
  const length = Math.floor(ctx.sampleRate * 0.45);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  noiseBuffer.cache = buffer;
  return buffer;
}

export function createAudio() {
  let ctx = null;
  let volume = 0.75;

  function context() {
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      if (!ctx) ctx = new Ctor();
    } catch {
      return null;
    }
    if (ctx.state === "suspended") {
      const pending = ctx.resume();
      if (pending && typeof pending.catch === "function") pending.catch(() => {});
    }
    return ctx;
  }

  function blip({
    freq = 0,
    dur = 0.1,
    type = "square",
    volume: vol = 0.2,
    slide = 0,
    tone = 0.8,
    noise = 0,
    noiseFreq = 900,
    noiseSlide = 0,
    filter = "lowpass",
    delay = 0,
  }) {
    const audio = context();
    if (!audio || volume <= 0) return;
    const t = audio.currentTime + delay;
    const master = audio.createGain();
    master.gain.value = vol * volume;
    master.connect(audio.destination);

    if (noise > 0) {
      const source = audio.createBufferSource();
      source.buffer = noiseBuffer(audio);
      const band = audio.createBiquadFilter();
      band.type = filter;
      band.frequency.setValueAtTime(Math.max(60, noiseFreq), t);
      if (noiseSlide) {
        band.frequency.exponentialRampToValueAtTime(Math.max(50, noiseFreq + noiseSlide), t + dur);
      }
      const gain = audio.createGain();
      gain.gain.setValueAtTime(noise, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      source.connect(band);
      band.connect(gain);
      gain.connect(master);
      source.start(t);
      source.stop(t + dur + 0.02);
    }

    if (freq > 0) {
      const osc = audio.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slide) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
      }
      const gain = audio.createGain();
      gain.gain.setValueAtTime(tone, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  const bank = {
    ui: () => blip({ freq: 520, dur: 0.05, type: "triangle", volume: 0.1, slide: 180 }),
    back: () => blip({ freq: 340, dur: 0.06, type: "triangle", volume: 0.08, slide: -120 }),
    deny: () => blip({ freq: 180, dur: 0.12, type: "square", volume: 0.1, slide: -80 }),
    dash: () => {
      blip({ freq: 320, dur: 0.16, type: "sine", volume: 0.14, slide: 520, noise: 0.55, noiseFreq: 1800, noiseSlide: -1100, filter: "highpass" });
      blip({ freq: 880, dur: 0.08, type: "triangle", volume: 0.08, slide: 240, delay: 0.02 });
    },
    hit: () => blip({ freq: 880, dur: 0.05, type: "square", volume: 0.1, slide: 200 }),
    headshot: () => blip({ freq: 1180, dur: 0.08, type: "square", volume: 0.12, slide: 240 }),
    hurt: () => blip({ freq: 220, dur: 0.1, type: "triangle", volume: 0.14, slide: -80 }),
    kill: () => {
      blip({ freq: 523, dur: 0.1, type: "triangle", volume: 0.12, slide: 40 });
      blip({ freq: 784, dur: 0.14, type: "triangle", volume: 0.12, slide: 30, delay: 0.07 });
    },
    streak: () => {
      [659, 880, 1174].forEach((freq, index) => {
        blip({ freq, dur: 0.12, type: "triangle", volume: 0.13, slide: 40, delay: index * 0.06 });
      });
    },
    down: () => blip({ freq: 196, dur: 0.22, type: "triangle", volume: 0.16, slide: -90, noise: 0.25, noiseFreq: 400, noiseSlide: -200 }),
    explode: () => blip({ freq: 160, dur: 0.28, type: "sine", volume: 0.2, slide: -90, noise: 0.8, noiseFreq: 380, noiseSlide: -220 }),
    reload: () => blip({ freq: 300, dur: 0.06, type: "square", volume: 0.07, slide: -80 }),
    reloaded: () => blip({ freq: 660, dur: 0.07, type: "triangle", volume: 0.1, slide: 80 }),
    tick: () => blip({ freq: 640, dur: 0.08, type: "square", volume: 0.1, slide: -40 }),
    go: () => blip({ freq: 520, dur: 0.16, type: "triangle", volume: 0.16, slide: 200 }),
    end: () => blip({ freq: 392, dur: 0.2, type: "triangle", volume: 0.12, slide: -40 }),
    win: () => {
      [523, 659, 784, 1046].forEach((freq, index) => {
        blip({ freq, dur: 0.16, type: "triangle", volume: 0.13, slide: 30, delay: index * 0.09 });
      });
    },
    gachaTick: () => blip({ freq: 700, dur: 0.05, type: "square", volume: 0.08, slide: 80 }),
    common: () => blip({ freq: 494, dur: 0.16, type: "triangle", volume: 0.14, slide: 40 }),
    rare: () => {
      blip({ freq: 587, dur: 0.12, type: "triangle", volume: 0.14, slide: 60 });
      blip({ freq: 880, dur: 0.18, type: "triangle", volume: 0.14, delay: 0.08 });
    },
    epic: () => {
      [523, 659, 784].forEach((freq, index) => {
        blip({ freq, dur: 0.16, type: "triangle", volume: 0.14, delay: index * 0.07 });
      });
    },
    legendary: () => {
      [523, 659, 784, 1046, 784, 1174].forEach((freq, index) => {
        blip({ freq, dur: 0.18, type: "triangle", volume: 0.15, slide: 20, delay: index * 0.08 });
      });
      blip({ noise: 0.25, noiseFreq: 1800, dur: 0.3, volume: 0.12, filter: "highpass", delay: 0.05 });
    },
    mythic: () => {
      [523, 659, 784, 1046, 1318, 1568].forEach((freq, index) => {
        blip({ freq, dur: 0.2, type: "triangle", volume: 0.16, slide: 40, delay: index * 0.07 });
      });
      blip({ noise: 0.45, noiseFreq: 2200, dur: 0.45, volume: 0.16, filter: "highpass", delay: 0.04 });
      blip({ freq: 196, dur: 0.4, type: "sine", volume: 0.18, slide: -40, delay: 0.12 });
    },
  };

  return {
    unlock() {
      context();
    },
    setVolume(value) {
      volume = Math.max(0, Math.min(1, value));
    },
    play(name, scale = 1) {
      const fn = bank[name];
      if (!fn) return;
      if (scale !== 1) {
        const previous = volume;
        volume *= scale;
        fn();
        volume = previous;
        return;
      }
      fn();
    },
    weapon(id, scale = 1) {
      const sounds = getWeapon(id).sound;
      const list = Array.isArray(sounds) ? sounds : [sounds];
      const previous = volume;
      volume *= scale;
      for (const sound of list) {
        if (sound) blip(sound);
      }
      volume = previous;
    },
  };
}
