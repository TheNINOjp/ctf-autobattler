// Placeholder sounds made in code, played only for slots that have no audio file yet.
// They go through the AudioManager's sfx bus, so the volume sliders and mute still apply.
// Once a real file exists for a slot (public/audio/...), the file plays instead.

const last = new Map();

export function synth(audio, key, { pan = 0 } = {}) {
  const ctx = audio.ctx;
  const bus = audio.bus?.sfx;
  if (!ctx || !bus || ctx.state !== "running" || audio.muted) return;
  const now = ctx.currentTime;
  const cool = { unit_attack: 0.07, unit_hit: 0.05, explode: 0.08, pad: 0.12, unit_death: 0.05 }[key] ?? 0.02;
  if (now - (last.get(key) ?? -9) < cool) return;
  last.set(key, now);
  const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  if (out.pan) out.pan.value = Math.max(-1, Math.min(1, pan));
  out.connect(bus);

  const tone = (type, f0, f1, dur, vol, delay = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, now + delay);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + delay + dur);
    g.gain.setValueAtTime(0.0001, now + delay);
    g.gain.exponentialRampToValueAtTime(vol, now + delay + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
    o.connect(g).connect(out);
    o.start(now + delay); o.stop(now + delay + dur + 0.02);
  };
  const noise = (dur, vol, cutoff = 1200, delay = 0) => {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; f.type = "lowpass"; f.frequency.value = cutoff; g.gain.value = vol;
    s.connect(f).connect(g).connect(out);
    s.start(now + delay);
  };

  switch (key) {
    case "unit_attack": tone("square", 900 + Math.random() * 300, 300, 0.05, 0.025); break;
    case "unit_hit": noise(0.06, 0.08, 2500); break;
    case "explode": noise(0.25, 0.22, 700); tone("sine", 120, 40, 0.25, 0.15); break;
    case "unit_death": tone("triangle", 400, 80, 0.25, 0.12); noise(0.15, 0.1, 1500); break;
    case "flag_pickup": tone("triangle", 520, 1040, 0.18, 0.16); tone("triangle", 780, 1560, 0.18, 0.1, 0.08); break;
    case "flag_drop": tone("sine", 500, 160, 0.3, 0.15); break;
    case "flag_return": tone("sine", 300, 900, 0.3, 0.12); break;
    case "flag_capture": [523, 659, 784, 1046].forEach((f, i) => tone("triangle", f, f, 0.22, 0.16, i * 0.09)); break;
    case "pad": tone("sine", 600, 1400, 0.1, 0.04); break;
    case "strike": noise(0.5, 0.3, 500); tone("sine", 90, 30, 0.5, 0.2); break;
    case "strike_mark": tone("square", 1200, 1200, 0.08, 0.05); tone("square", 1200, 1200, 0.08, 0.05, 0.15); break;
    case "countdown_tick": tone("square", 880, 880, 0.08, 0.06); break;
    case "match_start": tone("sawtooth", 220, 440, 0.4, 0.08); break;
    case "victory": [523, 659, 784, 1046, 1318].forEach((f, i) => tone("triangle", f, f, 0.3, 0.14, i * 0.12)); break;
    case "defeat": [523, 440, 349, 262].forEach((f, i) => tone("triangle", f, f, 0.3, 0.12, i * 0.15)); break;
    case "ui_click": tone("sine", 700, 900, 0.05, 0.05); break;
    case "stomp": noise(0.3, 0.25, 300); break;
    default: break;
  }
}
