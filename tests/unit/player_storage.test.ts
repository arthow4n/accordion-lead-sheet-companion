import { afterEach, expect, test, vi } from "vitest";
import { checkForAppUpdate, initUpdateChecker } from "../../src/lib/pwa/updateChecker.ts";
import {
  clearSongbook,
  deleteSong,
  getScoreAsset,
  getSongs,
  importSongbook,
  normalizeSongRecord,
  saveScoreAsset,
  saveSong,
} from "../../src/lib/storage/songbook.ts";
import type { LeadSheetSong } from "../../src/types/index.ts";

afterEach(async () => {
  vi.unstubAllGlobals();
  await clearSongbook();
});
const song: LeadSheetSong = {
  id: "study",
  title: "Study",
  capoFret: 0,
  rawText: "[D] [G]",
  lines: [],
  updatedAt: 10,
};

test("A legacy capo is retained and two separate contributions are both saved", async () => {
  const legacy = { ...song, capoFret: undefined, capo: 4 };
  expect(normalizeSongRecord(legacy)?.capoFret).toBe(4);
  await Promise.all([saveSong(song), saveSong({ ...song, id: "new" })]);
  const before = await getSongs();
  expect(before.map((s) => s.id).sort()).toEqual(["new", "study"]);
  await expect(importSongbook(JSON.stringify([{ id: "bad" }]))).rejects.toThrow();
  expect(await getSongs()).toEqual(before);
});

test("The last owner deletes an opted-in image, and unrelated edits preserve it", async () => {
  const assetId = "shared-original";
  const image = new Blob(["synthetic"], { type: "image/png" });
  const score: LeadSheetSong["score"] = {
    schemaVersion: 1,
    source: { kind: "photo", assetId, persistence: "opted_in" },
    sections: [],
    issues: [],
    tempoMap: [],
    measures: [{ id: "b1", writtenIndex: 0, harmonies: [], melody: [], navigation: [] }],
  };
  await saveScoreAsset(assetId, image);
  await saveSong({ ...song, score });
  await saveSong({ ...song, id: "part2", score });
  await deleteSong(song.id);
  expect(await getScoreAsset(assetId)).toBe(image);
  await deleteSong("part2");
  expect(await getScoreAsset(assetId)).toBeUndefined();
});

test("The initial service worker claim is quiet and a later replacement is announced", async () => {
  const workers = Object.assign(new EventTarget(), {
    controller: null as object | null,
    getRegistration: async () => undefined,
  });
  vi.stubGlobal("navigator", { serviceWorker: workers });
  const announce = vi.fn();
  const dispose = initUpdateChecker(announce);
  workers.controller = {};
  workers.dispatchEvent(new Event("controllerchange"));
  expect(announce).not.toHaveBeenCalled();
  workers.controller = {};
  workers.dispatchEvent(new Event("controllerchange"));
  expect(announce).toHaveBeenCalledTimes(1);
  dispose();
  workers.controller = {};
  workers.dispatchEvent(new Event("controllerchange"));
  expect(announce).toHaveBeenCalledTimes(1);
  expect((await checkForAppUpdate()).unavailable).toBe(true);
});
