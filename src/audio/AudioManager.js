// Web Audio playback for the slots in manifest.js.
//
//   const audio = new AudioManager({ manifest: AUDIO_MANIFEST });
//   audio.unlockOnFirstGesture();   // browsers only allow sound after a click or key press
//   await audio.load();             // fetches + decodes every file that exists; missing ones are skipped
//   audio.play("unit_hit", { pan: -0.3 });
//   audio.playMusic("music_battle");
//
// Buses: master -> sfx / voice / music, each with its own volume (saved in localStorage).
// Voice lines play one at a time and duck the music while they speak.

const BUSES = ["sfx", "voice", "music"];
const STORE_KEY = "ctf.audio.volumes";
const DUCK = 0.35; // music level while the announcer speaks

export class AudioManager {
  /**
   * @param {object} o
   * @param {Record<string, any>} o.manifest  slot definitions (see manifest.js)
   * @param {string} [o.basePath]             where the files are served from (default: Vite's base + "audio/")
   * @param {boolean} [o.debugBeeps]          play a short synth blip for slots whose files are missing
   * @param {string[]} [o.available]          files known to exist (from virtual:audio-files); others aren't fetched
   */
  constructor({ manifest, basePath, debugBeeps = false, available = null }) {
    this.available = available && new Set(available);
    this.manifest = manifest;
    this.basePath = basePath ?? `${import.meta.env?.BASE_URL ?? "/"}audio/`;
    this.debugBeeps = debugBeeps;
    this.buffers = new Map(); // file path -> AudioBuffer
    this.missing = new Set(); // file paths that failed to load
    this.lastPlayed = new Map(); // slot -> { at, file }
    this.active = new Map(); // slot -> Set<source>
    this.voice = { current: null, priority: -1, queue: [] };
    this.music = { key: null, source: null, gain: null };
    this.volumes = { master: 1, sfx: 1, voice: 1, music: 0.7, ...loadVolumes() };
    this.muted = false;
    this.ctx = null;
    this.bus = {};
  }

  /** Create the AudioContext (lazily, so constructing this never warns about autoplay). */
  #ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Ctx) return null;
    const ctx = (this.ctx = new Ctx());
    const master = ctx.createGain();
    master.connect(ctx.destination);
    this.bus.master = master;
    for (const name of BUSES) {
      const g = ctx.createGain();
      g.connect(master);
      this.bus[name] = g;
    }
    this.duck = ctx.createGain(); // sits between the music source gain and the music bus
    this.duck.connect(this.bus.music);
    this.#applyVolumes();
    return ctx;
  }

  /** Resume audio on the first pointer or key press. Safe to call once at startup. */
  unlockOnFirstGesture(target = globalThis.window) {
    if (!target) return;
    const unlock = () => {
      this.#ensureContext()?.resume();
      target.removeEventListener("pointerdown", unlock);
      target.removeEventListener("keydown", unlock);
    };
    target.addEventListener("pointerdown", unlock);
    target.addEventListener("keydown", unlock);
  }

  get unlocked() {
    return this.ctx?.state === "running";
  }

  /** Fetch and decode every file in the manifest. Resolves with { loaded, missing } file lists. */
  async load(onProgress) {
    const ctx = this.#ensureContext();
    if (!ctx) return { loaded: [], missing: [] };
    const files = [...new Set(Object.values(this.manifest).flatMap((s) => s.files))];
    let done = 0;
    await Promise.all(
      files.map(async (file) => {
        try {
          if (this.available && !this.available.has(file)) throw new Error("not in public/audio");
          const res = await fetch(this.basePath + file);
          // Vite's dev server answers unknown paths with index.html, so check the type too
          const type = res.headers.get("content-type") ?? "";
          if (!res.ok || type.includes("text/html")) throw new Error(`HTTP ${res.status}`);
          this.buffers.set(file, await ctx.decodeAudioData(await res.arrayBuffer()));
        } catch {
          this.missing.add(file);
        }
        onProgress?.(++done, files.length);
      }),
    );
    const report = { loaded: [...this.buffers.keys()], missing: [...this.missing] };
    if (report.missing.length)
      console.info(`[audio] ${report.loaded.length}/${files.length} files loaded. Missing (add them to public/audio/):`, report.missing);
    return report;
  }

  /** Slots that have at least one loaded file. */
  isReady(key) {
    return (this.manifest[key]?.files ?? []).some((f) => this.buffers.has(f));
  }

  /**
   * Play a slot. Returns the AudioBufferSourceNode, or null if nothing played.
   * opts: { volume (0..1 multiplier), pan (-1..1), rate (playback rate), delay (seconds) }
   */
  play(key, opts = {}) {
    const slot = this.manifest[key];
    if (!slot) {
      console.warn(`[audio] unknown slot "${key}"`);
      return null;
    }
    if (slot.bus === "music") return this.playMusic(key);
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return null;

    const now = ctx.currentTime;
    const last = this.lastPlayed.get(key);
    if (slot.cooldown && last && now - last.at < slot.cooldown) return null;
    const playing = this.active.get(key);
    if (playing && playing.size >= (slot.maxVoices ?? 4)) return null;

    if (slot.bus === "voice") return this.#playVoice(key, slot, opts);

    const buffer = this.#pick(key, slot);
    if (!buffer) return this.debugBeeps ? this.#blip(key, slot) : null;
    const rate = (opts.rate ?? 1) * (slot.pitch ? 1 + (Math.random() * 2 - 1) * slot.pitch : 1);
    return this.#start(key, buffer, this.bus[slot.bus], { ...opts, rate, volume: (slot.volume ?? 1) * (opts.volume ?? 1) });
  }

  /** Crossfade to a looping music slot. playMusic(null) fades music out. */
  playMusic(key, fade = 1) {
    const ctx = this.#ensureContext();
    if (!ctx || key === this.music.key) return this.music.source;
    const old = this.music;
    if (old.gain) {
      old.gain.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
      old.source.stop(ctx.currentTime + fade * 1.5);
    }
    this.music = { key, source: null, gain: null };
    if (!key) return null;
    const slot = this.manifest[key];
    const buffer = slot && this.#pick(key, slot);
    if (!buffer) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = slot.loop ?? true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(slot.volume ?? 1, ctx.currentTime, fade / 4);
    source.connect(gain).connect(this.duck);
    source.start();
    this.music = { key, source, gain };
    return source;
  }

  /** Stop every sound effect and voice line (music keeps going). */
  stopAll() {
    for (const set of this.active.values()) for (const s of set) s.stop();
    this.voice.queue.length = 0;
  }

  /** bus: "master" | "sfx" | "voice" | "music"; value 0..1. Saved for next time. */
  setVolume(bus, value) {
    this.volumes[bus] = Math.max(0, Math.min(1, value));
    saveVolumes(this.volumes);
    this.#applyVolumes();
  }

  setMuted(muted) {
    this.muted = muted;
    this.#applyVolumes();
  }

  // ── internals ────────────────────────────────────────────────

  #applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bus.master.gain.setTargetAtTime(this.muted ? 0 : this.volumes.master, t, 0.02);
    for (const name of BUSES) this.bus[name].gain.setTargetAtTime(this.volumes[name], t, 0.02);
  }

  /** A random loaded file of the slot, avoiding the one played last time. */
  #pick(key, slot) {
    const ready = slot.files.filter((f) => this.buffers.has(f));
    if (!ready.length) return null;
    const last = this.lastPlayed.get(key)?.file;
    const pool = ready.length > 1 ? ready.filter((f) => f !== last) : ready;
    const file = pool[Math.floor(Math.random() * pool.length)];
    this.lastPlayed.set(key, { at: this.ctx.currentTime, file });
    return this.buffers.get(file);
  }

  #start(key, buffer, destination, { volume = 1, pan = 0, rate = 1, delay = 0 } = {}) {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    let node = source.connect(gain);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node = node.connect(p);
    }
    node.connect(destination);
    let set = this.active.get(key);
    if (!set) this.active.set(key, (set = new Set()));
    set.add(source);
    source.onended = () => set.delete(source);
    source.start(ctx.currentTime + delay);
    return source;
  }

  #playVoice(key, slot, opts) {
    const priority = slot.priority ?? 0;
    const v = this.voice;
    if (v.current) {
      if (priority > v.priority) v.current.stop(); // cut off a less important line
      else {
        if (v.queue.length < 3) v.queue.push([key, opts]); // equal or lower: say it next
        return null;
      }
    }
    const buffer = this.#pick(key, slot);
    if (!buffer) {
      if (this.debugBeeps) this.#blip(key, slot);
      return null;
    }
    const source = this.#start(key, buffer, this.bus.voice, { ...opts, volume: (slot.volume ?? 1) * (opts.volume ?? 1) });
    v.current = source;
    v.priority = priority;
    this.duck.gain.setTargetAtTime(DUCK, this.ctx.currentTime, 0.05);
    const prev = source.onended;
    source.onended = () => {
      prev?.();
      if (v.current !== source) return;
      v.current = null;
      v.priority = -1;
      const next = v.queue.shift();
      if (next) this.play(...next);
      else this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.25);
    };
    return source;
  }

  /** Dev placeholder: a short tone, pitched per slot, so you can hear that a hook fires. */
  #blip(key, slot) {
    const ctx = this.ctx;
    let h = 0;
    for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const osc = ctx.createOscillator();
    osc.type = slot.bus === "voice" ? "triangle" : "square";
    osc.frequency.value = 220 + (h % 12) * 55;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    osc.connect(gain).connect(this.bus[slot.bus] ?? this.bus.sfx);
    osc.start(t);
    osc.stop(t + 0.09);
    this.lastPlayed.set(key, { at: t, file: null });
    return null;
  }
}

function loadVolumes() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(STORE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function saveVolumes(v) {
  try {
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
