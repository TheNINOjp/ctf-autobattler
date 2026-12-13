import { defineConfig } from "vite";
import { readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const AUDIO_DIR = "public/audio";
const VIRTUAL = "virtual:audio-files";

/**
 * Exposes `import files from "virtual:audio-files"`: the list of audio files that actually exist in
 * public/audio, so the game only fetches real files (no 404 noise for empty slots), and the dev server
 * reloads the page when you drop a new file in.
 */
function audioFiles() {
  const list = () => {
    if (!existsSync(AUDIO_DIR)) return [];
    const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
    return walk(AUDIO_DIR)
      .map((p) => relative(AUDIO_DIR, p).replaceAll("\\", "/"))
      .filter((p) => /\.(mp3|wav|ogg|m4a|opus|flac)$/i.test(p));
  };
  return {
    name: "audio-files",
    resolveId: (id) => (id === VIRTUAL ? "\0" + VIRTUAL : null),
    load: (id) => (id === "\0" + VIRTUAL ? `export default ${JSON.stringify(list())};` : null),
    configureServer(server) {
      server.watcher.add(AUDIO_DIR);
      const reload = (file) => {
        if (!file.replaceAll("\\", "/").includes(AUDIO_DIR)) return;
        const mod = server.moduleGraph.getModuleById("\0" + VIRTUAL);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.on("add", reload);
      server.watcher.on("unlink", reload);
    },
  };
}

export default defineConfig({ base: "./", plugins: [audioFiles()] });
