import { expect, test } from "vitest";
import {
  buildPhotoDraft,
  parseBarChords,
  replaceBarChords,
  reviewSmallPrint,
} from "../../src/lib/score/photoDraft.ts";
import { parseHumdrumScore } from "../../src/lib/score/humdrumParser.ts";
import { OMR_TOKEN_IDS, scoreTokenCells } from "../../src/lib/score/omrTokenizer.ts";
import { validateScoreDocument } from "../../src/lib/score/validation.ts";
import type { ScorePhotoPreprocessingResult } from "../../src/types/score.ts";

function input(): ScorePhotoPreprocessingResult {
  const box = { x: 0, y: 0, width: 150, height: 60, sourceWidth: 600, sourceHeight: 600 };
  const measures = Array.from(
    { length: 4 },
    (_, i) => ({
      id: "bar" + i,
      systemIndex: Math.floor(i / 2),
      writtenIndex: i,
      source: "automatic" as const,
      box: { ...box, x: (i % 2) * 150, y: Math.floor(i / 2) * 150 },
    }),
  );
  return {
    layout: { schemaVersion: 1, page: { width: 600, height: 600 }, measures },
    systems: [],
    staves: [],
    barlines: [],
    deskewAngleDegrees: 0,
    processingTimeMs: 0,
    usedFallback: false,
    symbols: [
      { box, index: 0, raw: "G/B" },
      { box, index: 1, raw: "C" },
      { box, index: 1, raw: "C" },
      { box, index: 2, raw: "D/F#", review: true },
      { box, index: 3, review: true },
    ],
  };
}

test("minimum model probability stays with its own cell, including the last accidental", () => {
  const { BOS, EOS, TAB, NEWLINE } = OMR_TOKEN_IDS;
  const readings = scoreTokenCells([BOS, 2, 3, TAB, 5, 6, NEWLINE, 3, TAB, 4, EOS], [
    1,
    .98,
    .89,
    1,
    .99,
    .42,
    1,
    .77,
    1,
    .96,
    1,
  ]);
  expect(readings).toEqual([{ note: .89, harmony: .42 }, { note: .77, harmony: .96 }]);
  const model = parseHumdrumScore("4g\tG:maj/B\n4f\tF:maj", { readings });
  expect(model.measures[0].melody.map((n) => n.confidence)).toEqual([.89, .77]);
  expect(model.measures[0].harmonies.map((h) => h.confidence)).toEqual([.42, .96]);
  expect(model.key).toBeUndefined();
  expect(model.time).toBeUndefined();
  expect(model.tempoMap).toEqual([]);
});
test("chord draft is ordered, untimed, source-backed and repeat-preserving", () => {
  const draft = buildPhotoDraft(input(), "Study");
  expect(draft.measures.map((m) => m.harmonies.map((h) => h.raw))).toEqual([["G/B"], ["C", "C"], [
    "D/F#",
  ], []]);
  expect(draft.measures.every((m) => m.untimedChords && m.manualHold && !m.melody.length)).toBe(
    true,
  );
  expect(draft.issues.map((i) => i.measureId)).toEqual(["bar2", "bar3"]);
  expect(draft.measures[2].sourceBox?.y).toBe(150);
  expect(validateScoreDocument(draft).valid).toBe(true);
});
test("correction and a confirmed blank survive a subsequent optional note pass", () => {
  const original = buildPhotoDraft(input(), "Study");
  const changed = replaceBarChords(original, "bar2", "Dm/F G7");
  const edited = replaceBarChords(changed, "bar3", "");
  expect(edited.issues).toEqual([]);
  expect(edited.measures[1]).toBe(original.measures[1]);
  expect(edited.measures[2].harmonies.map((h) => h.raw)).toEqual(["Dm/F", "G7"]);
  expect(replaceBarChords(original, "bar0", "A invalid")).toBe(original);
  expect(parseBarChords("CM7 Cm7,CM7").chords).toEqual(["CM7", "Cm7", "CM7"]);
  const notes = parseHumdrumScore(
    "*M4/4\n1g\tG:maj/B\n=\n2c\tC:maj\n2d\tC:maj\n!!linebreak\n1d\tD:maj/F\n=\n1e\tE:min",
    { readings: [] },
  );
  const rescanned = buildPhotoDraft(input(), "Study", notes, edited);
  expect(rescanned.measures[2].harmonies.map((h) => h.raw)).toEqual(["Dm/F", "G7"]);
  expect(rescanned.measures[3].harmonies).toEqual([]);
  expect(rescanned.measures[1].harmonies[1].offset.numerator).toBe(2);
  expect(rescanned.measures[2].untimedChords).toBe(true);
  expect(validateScoreDocument(rescanned).valid).toBe(true);
});
test("fewer bars on the first strip cannot move its melody into the following system", () => {
  const notes = parseHumdrumScore("*M4/4\n1g\tG:maj\n!!linebreak\n1d\tD:maj/F\n=\n1e\tE:min", {
    readings: [],
  });
  const result = buildPhotoDraft(input(), "Study", notes);
  expect(result.measures.map((m) => m.melody[0]?.pitch?.step)).toEqual([
    undefined,
    undefined,
    "D",
    "E",
  ]);
  expect(result.measures[2].harmonies[0].raw).toBe("D/F#");
  expect(result.measures[3].harmonies).toEqual([]);
  expect(result.issues.map((i) => i.code)).toContain("unmatched_system");
  expect(result.issues.filter((i) => i.code === "chord_disagreement")).toHaveLength(2);
  expect(validateScoreDocument(result).valid).toBe(true);
});
test("bad timing is excluded locally and cannot invalidate the saved score", () => {
  const model = parseHumdrumScore(
    "*M4/4\n1a\tA:min\n=\n4e\tE:7\n!!linebreak\n1d\tD:maj/F#\n=\n1c\t.",
    { readings: [] },
  );
  expect(validateScoreDocument(model).valid).toBe(false);
  const draft = buildPhotoDraft(input(), "Study", model);
  expect(draft.measures[1].melody).toEqual([]);
  expect(draft.measures[2].melody[0].pitch?.step).toBe("D");
  expect(validateScoreDocument(draft).valid).toBe(true);
});
test("an incomplete low-resolution page does not masquerade as a usable full reading", () => {
  const draft = buildPhotoDraft({ ...input(), caution: "small-print" }, "Study");
  expect(draft.measures).toHaveLength(1);
  expect(draft.measures[0].harmonies).toEqual([]);
  expect(draft.measures[0].sourceBox?.width).toBe(600);
});
test("only explicit review can reopen small-print crops and all readings stay marked", () => {
  const raw = { ...input(), caution: "small-print" as const };
  const checked = reviewSmallPrint(raw);
  const draft = buildPhotoDraft(checked, "Study");
  expect(raw.caution).toBe("small-print");
  expect(draft.measures).toHaveLength(4);
  expect(draft.issues.map((i) => i.measureId)).toEqual(["bar0", "bar1", "bar2", "bar3"]);
  expect(validateScoreDocument(draft).valid).toBe(true);
  expect(reviewSmallPrint({ ...raw, usedFallback: true }).caution).toBe("small-print");
  expect(reviewSmallPrint({ ...raw, caution: "dense-page" }).caution).toBe("dense-page");
});
test("inconsistent optical signatures never become right-hand advice by default", () => {
  const scan = input();
  const model = parseHumdrumScore(
    "*k[f#c#]\n*M4/4\n1f\tF:maj\n=\n1d\tD:maj\n!!linebreak\n*k[b-]\n1b-\tB-:maj\n=\n1e\tE:min",
    { readings: [] },
  );
  expect(model.measures.map((m) => m.key?.fifths)).toEqual([2, 2, -1, -1]);
  const original = replaceBarChords(buildPhotoDraft(scan, "Study"), "bar1", "Gm");
  const guarded = buildPhotoDraft(scan, "Study", model, original);
  expect(guarded.measures.every((m) => m.melody.length === 0 && m.manualHold && !m.key)).toBe(true);
  expect(guarded.measures[1].harmonies[0].raw).toBe("Gm");
  const inspect = buildPhotoDraft(scan, "Study", model, guarded, true);
  expect(
    inspect.measures.every((m) => m.melody[0].needsReview && m.manualHold && !m.key && !m.time),
  ).toBe(true);
  expect(inspect.measures[1].harmonies[0].raw).toBe("Gm");
  expect(inspect.issues.filter((i) => i.code === "low_melody_confidence")).toHaveLength(4);
  expect(validateScoreDocument(inspect).valid).toBe(true);
});
