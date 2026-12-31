import { expect, test } from "vitest";
import type { ImageBox, ScorePhotoPreprocessingResult } from "../../src/types/score.ts";
import { comparePrintPasses, unstack } from "../../src/lib/score/printDetail.ts";
import { buildPhotoDraft, reviewSmallPrint } from "../../src/lib/score/photoDraft.ts";
import { cropPoint } from "../../src/lib/score/rectification.ts";

function fixture(packed: boolean, count = 2): ScorePhotoPreprocessingResult {
  const box = {
    x: packed ? 16 : 0,
    y: 10,
    width: 400,
    height: 100,
    sourceWidth: 500,
    sourceHeight: 200,
  };
  const staff = {
    id: "s",
    systemIndex: 0,
    box,
    lineYCoordinates: [50, 60, 70, 80, 90],
    lineSpacing: 10,
  };
  const measures = Array.from({ length: count }, (_, i) => ({
    id: "bar" + i,
    writtenIndex: i,
    systemIndex: 0,
    source: "automatic" as const,
    box: { ...box, x: box.x + i * 400 / count, width: 400 / count },
  }));
  return {
    systems: [{ id: "s", index: 0, staves: [staff], box }],
    staves: [staff],
    layout: { schemaVersion: 1, page: { width: 500, height: 200 }, measures },
    symbols: measures.map((m, index) => ({
      index,
      box: { ...box, x: m.box.x + 14, y: 21, width: 12, height: 14 },
      raw: index || packed ? "G" : undefined,
      review: !index && !packed,
    })),
    deskewAngleDegrees: 0,
    processingTimeMs: 2,
    barlines: [],
    usedFallback: false,
  };
}
const strips = [{ top: 10, width: 400, height: 100, box: fixture(false).staves[0].box }];

test("a tilted strip maps all corners back to the source image, including perspective", () => {
  const box: ImageBox = { ...strips[0].box, corners: [5, 9, 403, 13, 396, 129, 2, 117] };
  const original = unstack({ x: 116, y: 30, width: 160, height: 60 }, { ...strips[0], box });
  expect(original.sourceWidth).toBe(500);
  expect(original.sourceHeight).toBe(200);
  expect(cropPoint(original, 0, 0)).toEqual(cropPoint(box, .25, .2));
  expect(cropPoint(original, 1, 1)).toEqual(cropPoint(box, .65, .8));
  expect(cropPoint(original, .5, .5)[0]).toBeCloseTo(cropPoint(box, .45, .5)[0]);
});
test("retry keeps the photo and existing lines, showing new or conflicting guesses for review", () => {
  const first = fixture(false), detail = fixture(true);
  detail.symbols![1].raw = "F";
  const result = comparePrintPasses(first, detail, strips);
  expect(result.layout).toBe(first.layout);
  expect(result.staves).toBe(first.staves);
  expect(result.symbols?.map((m) => [m.raw, m.review])).toEqual([["G", true], [undefined, true]]);
  expect(result.symbols![0].box.x).toBe(14);
  expect(buildPhotoDraft(result, "Study").issues).toHaveLength(2);
  expect(first.symbols![1].raw).toBe("G");
  detail.symbols!.shift();
  expect(comparePrintPasses(first, detail, strips).symbols![1].raw).toBeUndefined();
});
test("a lost mark in a two-change bar cannot turn into a clear bar on retry", () => {
  const first = fixture(false, 4), detail = fixture(true, 4);
  first.symbols![1].raw = undefined;
  first.symbols!.push({ index: 2, box: { ...first.symbols![2].box, x: 256 }, raw: "F" });
  const result = comparePrintPasses(first, detail, strips);
  expect(result.symbols?.filter((m) => m.index === 2).map((m) => m.raw)).toEqual(["G", undefined]);
  expect(buildPhotoDraft(result, "Study").issues.find((i) => i.measureId === "bar2")?.code).toBe(
    "unreadable_chord",
  );
});
test("different boundaries require a page check and a weak or misplaced pass is ignored", () => {
  const first = fixture(false), detail = fixture(true, 3);
  detail.barlines.push({ id: "b", systemIndex: 0, x: 212, topY: 30, bottomY: 70, type: "single" });
  const result = comparePrintPasses(first, detail, strips);
  expect(result.caution).toBe("bar-count");
  expect(result.barlines[0].x).toBe(196);
  expect(buildPhotoDraft(result, "Study").measures).toHaveLength(1);
  const approved = buildPhotoDraft(reviewSmallPrint(result), "Study");
  expect(approved.measures).toHaveLength(3);
  expect(approved.measures.every((m) => m.harmonies[0].needsReview)).toBe(true);
  expect(comparePrintPasses(first, { ...detail, caution: "small-print" }, strips)).toBe(first);
  detail.staves[0].lineYCoordinates[0] = 6;
  expect(comparePrintPasses(first, detail, strips)).toBe(first);
});
