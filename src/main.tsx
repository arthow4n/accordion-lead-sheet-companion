import React from "react";
import { createRoot } from "react-dom/client";
import App from "./components/App.tsx";
import { initPresets } from "./lib/storage/songbook.ts";
import { PRESET_SONGS } from "./lib/storage/presets.ts";
import { getLastPersistedSongId, getSongFromUrl } from "./lib/storage/urlState.ts";
import "./index.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Failed to find the root element with id 'root'");
}

// Resolve the complete song list before React mounts. This makes URL and PWA/local-storage
// selection available to the very first App render, instead of painting a preset and replacing
// it once IndexedDB finishes loading.
async function bootstrap(rootElement: HTMLElement) {
  let initialSongs = PRESET_SONGS;
  let storageWarning = false;
  try {
    const loaded = await initPresets();
    if (loaded.length > 0) {
      initialSongs = loaded;
    }
  } catch (err) {
    storageWarning = true;
    console.warn("Failed to preload IndexedDB songbook:", err);
  }

  const lastId = getLastPersistedSongId();
  const startAdding = !getSongFromUrl(initialSongs) && !initialSongs.some((s) => s.id === lastId) &&
    initialSongs.every((s) => PRESET_SONGS.some((p) => p.id === s.id));
  rootElement.removeAttribute("aria-busy");
  createRoot(rootElement).render(
    <React.StrictMode>
      <App initialSongs={initialSongs} startAdding={startAdding} storageWarning={storageWarning} />
    </React.StrictMode>,
  );
}

void bootstrap(rootElement);
