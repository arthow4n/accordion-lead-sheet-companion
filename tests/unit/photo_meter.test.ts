import { expect, test } from "vitest";
import { measureLength } from "../../src/hooks/useScorePlayback.ts";
import { parseHumdrumScore } from "../../src/lib/score/humdrumParser.ts";
import { buildPhotoDraft, melodyCaution } from "../../src/lib/score/photoDraft.ts";
import { confirmPhotoMeter, photoMeterChoices } from "../../src/lib/score/photoMeter.ts";
import { rational } from "../../src/lib/score/rational.ts";
import { melodySpan, validateScoreDocument } from "../../src/lib/score/validation.ts";
import type { ScoreDocument, ScorePhotoPreprocessingResult } from "../../src/types/score.ts";

const triple = { beats: 3, beatType: 4 };
const compound = { beats: 6, beatType: 8 };
const four = { beats: 4, beatType: 4 };

// Original duration exercise. Deliberately wrong header, a rest, a slash
// bass and a last bar that completes the opening quarter-note pickup.
function exercise() {
  const cells = [
    "4d",
    "2b-\tG:min/B-\n4r",
    "4g\n4f\n4g",
    "2.e",
    "4d\n2f",
    "2a\n8f\n8g",
    "2.r",
    "8c\n8e\n4a",
  ];
  return parseHumdrumScore("*M4/4\n*k[b-]\n" + cells.join("\n=\n"), { readings: [] });
}
function layout(model: ScoreDocument): ScorePhotoPreprocessingResult {
  return {
    layout: {
      schemaVersion: 1,
      page: { width: 800, height: 100 },
      measures: model.measures.map((m, i) => ({
        id: "b" + i,
        writtenIndex: i,
        source: "automatic",
        systemIndex: 0,
        box: { x: i * 100, y: 0, width: 100, height: 100 },
      })),
    },
    systems: [],
    staves: [],
    barlines: [],
    deskewAngleDegrees: 0,
    processingTimeMs: 0,
    usedFallback: false,
  };
}

test("a page-wide mismatch is opt-in and the printed grouping must come from the player", () => {
  const model = exercise(), page = layout(model);
  expect(photoMeterChoices(model)).toEqual({ read: four, choices: [triple, compound], matches: 6 });
  expect(melodyCaution(page, model)).toContain("7 of 8 bars");
  expect(buildPhotoDraft(page, "Pulse", model).measures.flatMap((m) => m.melody)).toEqual([]);
  expect(confirmPhotoMeter(model, { beats: 5, beatType: 8 })).toBe(model);
  for (const meter of [triple, compound]) {
    const fixed = confirmPhotoMeter(model, meter);
    expect(fixed.issues).toEqual([]);
    expect(fixed.measures.every((m) => m.time === fixed.time)).toBe(true);
    expect(fixed.time).toEqual(meter);
    expect(fixed.measures.map((m) => ({ ...m, time: four }))).toEqual(model.measures);
    expect(validateScoreDocument(fixed).valid).toBe(true);
    expect(fixed.measures.map((m) => measureLength(m))).toEqual([1, 3, 3, 3, 3, 3, 3, 2]);
    const draft = buildPhotoDraft(page, "Pulse", fixed);
    expect(draft.measures.flatMap((m) => m.melody)).toHaveLength(16);
    expect(draft.time).toEqual(meter);
    expect(validateScoreDocument(JSON.parse(JSON.stringify(draft))).valid).toBe(true);
  }
  expect(model.time).toEqual(four);
  expect(model.issues).toHaveLength(7);
});
test("no meter prompt for modulation of time, sporadic faults or an unknown signature", () => {
  const model = exercise();
  model.measures[3].time = triple;
  expect(photoMeterChoices(model)).toBeUndefined();
  const unknown = parseHumdrumScore("2.c\n=\n2.f\n=\n2.r\n=\n2.g", { readings: [] });
  expect(photoMeterChoices(unknown)).toBeUndefined();
  const sporadic = exercise();
  sporadic.measures[4].melody.pop();
  expect(photoMeterChoices(sporadic)).toBeUndefined();
  expect(photoMeterChoices(confirmPhotoMeter(exercise(), triple))).toBeUndefined();
});
test("meter confirmation preserves unrelated faults and withholds only the affected bar", () => {
  const model = exercise(), page = layout(model);
  model.issues.push({
    measureId: model.measures[3].id,
    severity: "warning",
    blocksGuidance: true,
    message: "Unreadable mark",
    code: "unreadable_rhythm",
  });
  const fixed = confirmPhotoMeter(model, triple);
  expect(fixed.issues).toEqual([model.issues.at(-1)]);
  const doc = buildPhotoDraft(page, "Pulse", fixed);
  expect(doc.measures[3].melody).toEqual([]);
  expect(doc.measures[4].melody).toHaveLength(2);
  expect(doc.measures[3].manualHold).toBe(true);
  expect(validateScoreDocument(doc).valid).toBe(true);
});
test("only a contiguous closing span can complete the pickup, including rests", () => {
  const good = confirmPhotoMeter(exercise(), triple);
  const valid = (d: ScoreDocument) => validateScoreDocument(d).valid;
  for (
    const mutate of [
      (d: ScoreDocument) => d.measures[0].melody[0].duration = rational(2),
      (d: ScoreDocument) => d.measures[7].time = compound,
      (d: ScoreDocument) => d.measures[7].melody[0].offset = rational(1, 4),
      (d: ScoreDocument) => d.measures[7].melody[1].offset = rational(1, 4),
      (d: ScoreDocument) => d.measures[7].melody[1].grace = true,
      (d: ScoreDocument) => d.measures[7].melody.shift(),
      (d: ScoreDocument) =>
        d.measures[7].harmonies.push({ id: "x", raw: "F", offset: rational(2) }),
      (d: ScoreDocument) =>
        d.measures[0].harmonies.push({
          id: "x",
          raw: "F",
          offset: rational(0),
          duration: rational(2),
        }),
    ]
  ) {
    const copy = structuredClone(good);
    mutate(copy);
    expect(valid(copy)).toBe(false);
  }
  good.measures[7].harmonies.push({
    id: "x",
    raw: "F",
    offset: rational(1),
    duration: rational(1),
  });
  expect(valid(good)).toBe(true);
  expect(melodySpan(good.measures[7])).toEqual(rational(2));
  good.measures[7].melody[1].duration = rational(Number.MAX_SAFE_INTEGER);
  expect(melodySpan(good.measures[7])).toBeUndefined();
  expect(valid(good)).toBe(false);
});
test("confirmed pitch edits survive a time change without filling a missing bar", () => {
  const model = exercise();
  const page = layout(model);
  const fixed = confirmPhotoMeter(model, triple);
  const draft = buildPhotoDraft(page, "Pulse", fixed);
  const note = draft.measures[1].melody[0];
  const correction = { ...note, pitch: { ...note.pitch!, alter: 0 } };
  const changes = new Map([[note.id, correction]]);
  const rebuilt = buildPhotoDraft(
    page,
    "Pulse",
    confirmPhotoMeter(model, compound),
    draft,
    false,
    changes,
  );
  expect(rebuilt.measures[1].melody[0].pitch?.alter).toBe(0);
  expect(rebuilt.measures[1].melody[0].confidence).toBe(1);
  expect(rebuilt.measures[1].melody[0].needsReview).toBeUndefined();
  expect(buildPhotoDraft(page, "Pulse", model, rebuilt, false, changes).measures[1].melody).toEqual(
    [],
  );
  expect(note.pitch?.alter).toBe(-1);
});
