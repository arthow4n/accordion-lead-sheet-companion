import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { scanStaves } from "../../src/lib/score/staffScan.ts";
import { cropPoint, cropSize } from "../../src/lib/score/rectification.ts";
import { extractStaffCropTensor } from "../../src/lib/score/omrPreprocessing.ts";
import { adjustPhotoMeasureBox } from "../../src/lib/score/photoGuidance.ts";
import { validateScoreDocument } from "../../src/lib/score/validation.ts";
import type { ImageBox, ScoreDocument } from "../../src/types/score.ts";

test("the published exercise generators have a matching provenance record", () => {
  const base = new URL("../fixtures/score/", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("fixture-manifest.json", base), "utf8"));
  for (const entry of manifest.fixtures) {
    const bytes = readFileSync(new URL(entry.path, base));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.sha256);
    expect(entry.rights).toBeTruthy();
    expect(entry.reviewer).toBeTruthy();
  }
});

function paper(tilt = 0, paired = false) {
  const width = 700, height = 380;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const row = y - Math.round((x - 350) * tilt);
      const staves = paired ? [120, 240] : [120];
      const ruling = x >= 30 && x <= 670 &&
        staves.some((top) => row >= top && row <= top + 40 && (row - top) % 10 === 0);
      const bar = [30, 190, 350, 510, 670].includes(x) && row >= 120 && row <= (paired ? 280 : 160);
      const stem = x === 105 && row >= 120 && row <= 160;
      const oval = (x - 100) ** 2 + 2 * (row - 160) ** 2 <= 30;
      const luma = ruling || bar || stem || oval ? 6 : 90 + Math.floor(x / 5);
      const i = 4 * (y * width + x);
      data[i] = data[i + 1] = data[i + 2] = luma;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}
test.each([0, .14, -.17])(
  "staff tilt %f with a shadow and an outside-line note does not create an extra measure",
  (tilt) => {
    const page = scanStaves(paper(tilt));
    expect(page.staves).toHaveLength(1);
    expect(page.layout.measures).toHaveLength(4);
    expect(page.symbols).toEqual([]);
    expect(page.deskewAngleDegrees).toBeCloseTo(Math.atan(tilt) * 180 / Math.PI, 0);
    expect(page.barlines.map((line) => line.x)).toEqual([190, 350, 510]);
    const [x, y] = cropPoint(page.layout.measures[0].box, .5, 1);
    // Bottom staff line at row 160, two ledger lines and half a notehead.
    expect(y - (x - 350) * tilt).toBeGreaterThan(185);
  },
);
test("a connected pair shares one sequence of bars", () => {
  const page = scanStaves(paper(0, true));
  expect(page.staves).toHaveLength(2);
  expect(page.systems).toHaveLength(1);
  expect(page.layout.measures).toHaveLength(4);
  expect(cropSize(page.layout.measures[1].box).height).toBeGreaterThan(180);
});
test("a blank page is a single source, no synthetic timing, notes or harmony", () => {
  const blank = paper();
  blank.data.fill(255);
  const page = scanStaves(blank);
  expect(page.usedFallback).toBe(true);
  expect(page.layout.measures).toHaveLength(1);
  expect(page.staves).toEqual([]);
  expect(page.symbols).toEqual([]);
  expect(() => scanStaves(blank, { signal: AbortSignal.abort() })).toThrow();
});
test("new corners are honoured by the model, legacy crops and manual edits stay axis-aligned", () => {
  const box: ImageBox = {
    x: 2,
    y: 3,
    width: 16,
    height: 25,
    corners: [2, 3, 18, 8, 18, 28, 2, 23],
  };
  expect(cropPoint(box, .5, .5)).toEqual([10, 15.5]);
  expect(cropSize(box).height).toBe(20);
  const data = new Uint8ClampedArray(32 * 32 * 4).fill(255);
  for (let x = 0; x < 32; x++) {
    const y = 13 + Math.round((x - 2) * 5 / 16);
    data.fill(0, 4 * (32 * (y - 1) + x), 4 * (32 * (y - 1) + x) + 3);
    data.fill(0, 4 * (32 * y + x), 4 * (32 * y + x) + 3);
  }
  const tensor = extractStaffCropTensor({ width: 32, height: 32, data }, box, "test", {
    headroomRatio: 0,
    footroomRatio: 0,
    deskewAngleDegrees: 14,
  });
  for (const x of [3, 20, 60, 90]) expect(tensor.data[64 * tensor.width + x]).toBeLessThan(.35);
  const page = scanStaves(paper());
  const first = page.layout.measures[0];
  const layout = adjustPhotoMeasureBox(page.layout, first.id, { ...first.box, x: 1 });
  expect(layout.measures[0].box.corners).toBeUndefined();
  expect(cropPoint(layout.measures[0].box, 0, 0)[0]).toBe(1);
});
test("malformed coordinate maps cannot get into saved documents", () => {
  const page = scanStaves(paper());
  const doc: ScoreDocument = {
    schemaVersion: 1,
    source: { kind: "photo", persistence: "ephemeral" },
    tempoMap: [],
    sections: [],
    issues: [],
    photoLayout: page.layout,
    measures: page.layout.measures.map(({ id, writtenIndex, box }) => ({
      id,
      writtenIndex,
      sourceBox: box,
      melody: [],
      harmonies: [],
      navigation: [],
    })),
  };
  expect(validateScoreDocument(doc).valid).toBe(true);
  doc.measures[0].sourceBox!.corners![0] = NaN;
  expect(validateScoreDocument(doc).valid).toBe(false);
});
