import { expect, test } from "vitest";
import {
  buildPhotoDraft,
  parseBarChords,
  replaceBarChords,
  reviewSmallPrint,
} from "../../src/lib/score/photoDraft.ts";
import { parseHumdrumScore } from "../../src/lib/score/humdrumParser.ts";
import { chordSheetText } from "../../src/lib/score/scoreSong.ts";
import { parseChordProLine } from "../../src/lib/parser/chordpro.ts";
import { annotateHarmonyTransitions, enrichHarmonySequence } from "../../src/lib/score/harmony.ts";
import {
  applySymbolLabels,
  barAtCaret,
  editPhotoBoundary,
  matchingSymbols,
  readBarList,
  replaceBarList,
} from "../../src/lib/score/photoEdits.ts";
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
test("bar-list edits follow line breaks, preserve repeated changes and reject the whole invalid paste", () => {
  const draft = buildPhotoDraft(input(), "Study");
  const typed = "| Gm Gm | D/F# |\n| - |";
  const updated = replaceBarList(draft, 1, typed);
  expect(readBarList(typed, 1, 4).values).toEqual(["Gm Gm", "D/F#", ""]);
  expect(updated.measures[0]).toBe(draft.measures[0]);
  expect(updated.measures.map((m) => m.harmonies.map((h) => h.raw))).toEqual([
    ["G/B"],
    ["Gm", "Gm"],
    ["D/F#"],
    [],
  ]);
  expect(updated.measures[3].chordsConfirmed).toBe(true);
  for (const entry of ["C | D | G | Bm", "C | | D", "C | nonsense", "C | , | Am", "C || D"]) {
    expect(replaceBarList(draft, 1, entry)).toBe(draft);
  }
  expect(validateScoreDocument(updated).valid).toBe(true);
});
test("repair a tilted barline without moving later changes or borrowing the next staff", () => {
  const scan = input();
  const first = scan.layout.measures[0].box;
  first.corners = [0, 5, 150, 20, 155, 75, 5, 60];
  scan.symbols = [
    { index: 0, box: { ...first, x: 10, width: 20, corners: undefined }, raw: "C" },
    { index: 0, box: { ...first, x: 115, width: 20, corners: undefined }, raw: "G/B" },
    { index: 1, box: { ...first, x: 172, width: 20, corners: undefined }, raw: "E7" },
  ];
  const draft = replaceBarChords(buildPhotoDraft(scan, "Study"), "bar3", "A7");
  const split = editPhotoBoundary(scan, draft, 0, { kind: "split", fraction: .6 });
  const revised = buildPhotoDraft(split, "Study", undefined, draft);
  expect(revised.measures.map((m) => m.harmonies.map((h) => h.raw))).toEqual([
    ["C"],
    ["G/B"],
    ["E7"],
    [],
    ["A7"],
  ]);
  expect(revised.measures[0].sourceBox?.corners).toEqual([0, 5, 90, 14, 95, 69, 5, 60]);
  expect(revised.measures[1].sourceBox?.corners).toEqual([90, 14, 150, 20, 155, 75, 95, 69]);
  expect(revised.measures[4].chordsConfirmed).toBe(true);
  expect(validateScoreDocument(revised).valid).toBe(true);
  expect(editPhotoBoundary(split, revised, 2, { kind: "join" })).toBe(split);
  const merged = editPhotoBoundary(split, revised, 0, { kind: "join" });
  const restored = buildPhotoDraft(merged, "Study", undefined, revised);
  expect(restored.measures[0].sourceBox?.corners).toEqual(first.corners);
  expect(restored.measures[0].harmonies.map((h) => h.raw)).toEqual(["C", "G/B"]);
  expect(restored.measures[3].harmonies[0].raw).toBe("A7");
  expect(validateScoreDocument(restored).valid).toBe(true);
  for (const fraction of [-1, 0, .01, 1, NaN]) {
    expect(editPhotoBoundary(scan, draft, 0, { kind: "split", fraction })).toBe(scan);
  }
});
test("a manual correction stays in the touched region when fixing a barline", () => {
  const scan = input();
  const draft = replaceBarChords(buildPhotoDraft(scan, "Study"), "bar0", "Dm A7");
  const next = editPhotoBoundary(scan, draft, 0, { kind: "split", fraction: .5 });
  const changed = buildPhotoDraft(next, "Study", undefined, draft);
  expect(changed.measures[0].harmonies.map((h) => h.raw)).toEqual(["Dm", "A7"]);
  expect(changed.measures[1].harmonies).toHaveLength(0);
  expect(changed.issues.slice(0, 2).map((i) => i.measureId)).toEqual(
    changed.measures.slice(0, 2).map((m) => m.id),
  );
  const joined = editPhotoBoundary(scan, draft, 0, { kind: "join" });
  const one = buildPhotoDraft(joined, "Study", undefined, draft);
  expect(one.measures[0].harmonies.map((h) => h.raw)).toEqual(["Dm", "A7", "C", "C"]);
  expect(one.measures[1].harmonies[0].raw).toBe("D/F#");
});
test("the cropped bar at the caret does not advance twice across printed line breaks", () => {
  const text = "| D | Em |\n| G/B |\n- | C";
  for (const [index, name] of ["D", "Em", "G/B", "-", "C"].entries()) {
    expect(barAtCaret(text, text.indexOf(name))).toBe(index);
  }
  expect(barAtCaret("D | ", 4)).toBe(1);
});
test("even confident alterations and cancellations outside the signature are checked, never respelled", () => {
  for (
    const [signature, normal, unusual, expected] of [
      ["", "4b", "4b-", -1],
      ["f#c#", "4f#", "4fn", 0],
      ["b-e-", "4b-", "4b", 0],
      ["b-", "4e", "4e-", -1],
    ] as const
  ) {
    const model = parseHumdrumScore(
      "*k[" + signature + "]\n*M4/4\n" + normal + "\n" + unusual + "\n2d\n=\n1d",
      { readings: [] },
    );
    model.measures[0].melody.forEach((n) => n.confidence = .999);
    const draft = buildPhotoDraft(input(), "Study", model);
    const notes = draft.measures[0].melody;
    expect(notes[0].needsReview).toBeUndefined();
    expect(notes[1].needsReview).toBe(true);
    expect(notes[1].pitch?.alter).toBe(expected);
    expect(notes[1].confidence).toBe(.999);
    expect(draft.issues.filter((i) => i.measureId === "bar0").map((i) => i.code)).toContain(
      "low_melody_confidence",
    );
  }
});

test("a repeated label applies by printed occurrence, including two changes in the same bar", () => {
  const scan = input();
  const box = scan.symbols![0].box;
  const symbols = scan.symbols = [
    { box, index: 0, group: 1, review: true },
    { box, index: 0, group: 2, review: true, raw: "G" },
    { box, index: 0, group: 1, review: true },
    { box, index: 1, group: 2, review: true, raw: "G" },
    { box, index: 2, group: 1, review: true },
    { box, index: 3, group: 1, review: true },
  ];
  const original = buildPhotoDraft(scan, "Study");
  const doc = replaceBarList(original, 2, "- | Am");
  expect(matchingSymbols(scan, doc)).toEqual([[symbols[0], symbols[2]], [symbols[1], symbols[3]]]);
  const invalid = new Map([[symbols[0], "D7"], [symbols[1], "G/B C"]]);
  expect(applySymbolLabels(scan, doc, invalid)).toBe(scan);
  const edits = new Map([[symbols[0], "D7"], [symbols[1], ""], [symbols[2], "D7"], [
    symbols[4],
    "B",
  ]]);
  const checked = applySymbolLabels(scan, doc, edits);
  expect(matchingSymbols(checked, doc)).toEqual([]);
  const result = buildPhotoDraft(checked, "Study", undefined, doc);
  expect(result.measures.map((m) => m.harmonies.map((h) => h.raw))).toEqual([
    ["D7", "D7"],
    ["G"],
    [],
    ["Am"],
  ]);
  expect(result.measures[0].harmonies.every((h) => h.provenance === "photo-manual")).toBe(true);
  expect(result.issues.map((i) => i.measureId)).toEqual(["bar1"]);
  expect(checked.symbols![4]).toBe(symbols[4]);
  expect(doc.measures[0].harmonies.map((h) => h.raw)).toEqual(["G"]);
  expect(validateScoreDocument(result).valid).toBe(true);
});
test("ignoring every mark in a group cannot confirm an entire bar is empty", () => {
  const scan = input(), box = scan.symbols![0].box;
  scan.symbols = [0, 0, 0, 1].map((index) => ({ box, index, group: 1, review: true }));
  const doc = buildPhotoDraft(scan, "Study");
  const ignored = applySymbolLabels(scan, doc, new Map(scan.symbols.map((m) => [m, ""])));
  const pending = buildPhotoDraft(ignored, "Study", undefined, doc);
  expect(matchingSymbols(ignored, pending)).toEqual([]);
  expect(pending.issues.map((i) => i.measureId)).toEqual(["bar0", "bar1"]);
  expect(pending.measures.every((m) => !m.harmonies.length)).toBe(true);
  const checked = replaceBarList(pending, 0, "G | -");
  const rebuilt = buildPhotoDraft(ignored, "Study", undefined, checked);
  expect(rebuilt.issues).toEqual([]);
  expect(rebuilt.measures[0].harmonies.map((h) => h.raw)).toEqual(["G"]);
  expect(rebuilt.measures[1].chordsConfirmed).toBe(true);
  expect(rebuilt.measures[1].harmonies).toEqual([]);
});

test("group review splits long runs, omits clear groups and permits exclusions", () => {
  const scan = input(), box = scan.symbols![0].box;
  scan.symbols = Array.from({ length: 19 }, (_, i) => ({
    index: i % 4,
    box,
    raw: i < 17 ? "G" : "A",
    group: i < 17 ? 1 : 2,
    review: i < 17,
  }));
  const doc = buildPhotoDraft(scan, "Study");
  const groups = matchingSymbols(scan, doc);
  expect(groups.map((group) => group.length)).toEqual([8, 7, 2]);
  const edits = new Map(groups.flat().slice(1).map((mark) => [mark, "G"]));
  const updated = applySymbolLabels(scan, doc, edits);
  const revised = buildPhotoDraft(updated, "Study");
  expect(revised.issues.map((i) => i.measureId)).toEqual(["bar0"]);
  expect(revised.measures[0].harmonies[0].needsReview).toBe(true);
  expect(revised.measures[0].harmonies[1].needsReview).toBeUndefined();
});
test("an unconfirmed change has no grip or transition and survives a songbook round trip", () => {
  const scan = input();
  const draft = buildPhotoDraft(scan, "Study");
  const changes = [draft.measures[0], draft.measures[2], draft.measures[1]].flatMap((m) =>
    m.harmonies
  );
  const result = annotateHarmonyTransitions(enrichHarmonySequence(changes));
  expect(result[0].detail).toBeDefined();
  expect(result[1].detail).toBeUndefined();
  expect(result[1].raw).toBe("D/F#");
  expect(result[2].stradellaTransition).toBeUndefined();
  expect(result[3].stradellaTransition).toBeDefined();
  const exported = chordSheetText(draft);
  expect(exported).toContain("[?D/F#]");
  expect(parseChordProLine(exported).map((segment) => segment.chord).filter(Boolean)).toEqual([
    "G/B",
    "C",
    "C",
  ]);
  const saved = JSON.parse(JSON.stringify(draft));
  expect(validateScoreDocument(saved).valid).toBe(true);
  const confirmed = replaceBarChords(saved, "bar2", "D/F#");
  expect(enrichHarmonySequence(confirmed.measures[2].harmonies)[0].detail).toBeDefined();
  saved.measures[2].harmonies[0].needsReview = "yes";
  expect(validateScoreDocument(saved).valid).toBe(false);
});
test("a different model spelling never donates timing to a confirmed mark", () => {
  const scan = input();
  const base = buildPhotoDraft(scan, "Study");
  const edited = replaceBarChords(base, "bar1", "Dm A7");
  const model = parseHumdrumScore(
    "*M4/4\n1g\tG:maj/B\n=\n2c\tC:maj\n2d\tC:maj\n!!linebreak\n1d\tD:maj/F#\n=\n1e\tE:min",
    { readings: [] },
  );
  const result = buildPhotoDraft(scan, "Study", model, edited);
  expect(result.measures[1].untimedChords).toBe(true);
  expect(result.measures[1].harmonies.map((h) => h.raw)).toEqual(["Dm", "A7"]);
  expect(result.measures[2].harmonies[0].needsReview).toBeUndefined();
  expect(validateScoreDocument(result).valid).toBe(true);
});
