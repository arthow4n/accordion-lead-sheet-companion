import { leftHandAction } from "../../src/lib/stradella/action.ts";
import { enrichChord } from "../../src/lib/parser/tokenizer.ts";
import { expect, test } from "vitest";
import { getPitchClass, parseChord } from "../../src/lib/capo/transposition.ts";
import { getPitchClassAt } from "../../src/lib/cba/grid.ts";
import { generateCanonicalRootGrip } from "../../src/lib/cba/grips.ts";
import { enrichLeadSheetLines, parseLeadSheetText } from "../../src/lib/parser/tokenizer.ts";
import { solveStradellaChord } from "../../src/lib/stradella/solver.ts";
import { ACCORDION_SIZE_BOUNDS, getStradellaColumn } from "../../src/lib/stradella/layout.ts";
import { enrichHarmonySequence } from "../../src/lib/score/harmony.ts";
import { rational } from "../../src/lib/score/rational.ts";
import type { ChordDetail, LeadSheetLine } from "../../src/types/index.ts";

const roots = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

test("Major shorthand preserves its case and ninth voicings actually play their button labels", () => {
  for (const root of roots) {
    for (
      const [suffix, quality] of Object.entries({
        M: "major",
        maj: "major",
        major: "major",
        m: "minor",
        min: "minor",
        M7: "major7",
        m7: "minor7",
        minmaj7: "minorMajor7",
        mM7: "minorMajor7",
        "9": "dominant9",
        M9: "major9",
        m9: "minor9",
      })
    ) {
      const symbol = root + suffix;
      expect(parseChord(symbol).quality, symbol).toBe(quality);
      for (const mode of ["3row", "5row"] as const) {
        const grip = generateCanonicalRootGrip(symbol, 5, mode);
        for (const button of grip.buttonCoords!) {
          expect(getPitchClassAt(button.row, button.column), symbol).toBe(
            getPitchClass(button.note),
          );
          expect(button.row).toBeLessThanOrEqual(mode === "3row" ? 3 : 5);
        }
        expect(Boolean(grip.rootButtonCoord)).toBe(!suffix.endsWith("9"));
      }
    }
  }
});

test("Slash bass finds the closest physical button including equivalent spellings", () => {
  const { minCol, maxCol } = ACCORDION_SIZE_BOUNDS["120-bass"];
  for (const root of roots) {
    for (const bass of roots) {
      const symbol = root + "/" + bass;
      const voice = solveStradellaChord(symbol);
      const button = voice.rootButton!;
      expect(getPitchClass(button.note), symbol).toBe(getPitchClass(bass));
      const rootCol = getStradellaColumn(root);
      const distances = [];
      for (let col = minCol; col <= maxCol; col++) {
        for (const offset of [0, 4]) {
          if ((7 * col + offset + 84) % 12 === getPitchClass(bass)) {
            distances.push(Math.abs(col - rootCol));
          }
        }
      }
      expect(Math.abs(button.column - rootCol), symbol).toBe(Math.min(...distances));
    }
  }
  expect(solveStradellaChord("A/Db").columnOffset).toBe(3);
  expect(solveStradellaChord("Eb/G", "48-bass").isOutOfRange).toBe(true);
});

function changes(text: string): ChordDetail[] {
  return (parseLeadSheetText(text).lines as LeadSheetLine[]).flatMap((l) =>
    l.segments?.flatMap((s) => s.chord && typeof s.chord !== "string" ? [s.chord] : []) ?? []
  );
}

test("A pasted chart keeps compact bars, commas, slash bass, repeated changes and key directives", () => {
  expect(changes("G/B,C/E, D/F#,D/F#").map((c) => c.stradella.primaryBass)).toEqual([
    "B_",
    "E_",
    "F#_",
    "F#_",
  ]);
  expect(changes("G | Dm|Am7|C6/9/E|").map((c) => c.originalChord.raw)).toEqual([
    "G",
    "Dm",
    "Am7",
    "C6/9/E",
  ]);
  expect(
    changes("{key: G}\n{capo: 3}\nG      C\nSteady air\n[G]Turn").map((c) => c.soundingChord.raw),
  ).toEqual(["Bb", "Eb", "Bb"]);
  expect(changes("Bb7(b9,#11),CM7").map((c) => c.originalChord.raw)).toEqual([
    "Bb7(b9,#11)",
    "CM7",
  ]);
});

test("Unknown, rootless and malformed symbols stay visible without invented C buttons", () => {
  for (const raw of ["N.C.", "7b9", "C7bad", "Cmystery", "Cm77", "C7b99", "Cmaj13"]) {
    const [result] = enrichHarmonySequence([{ raw, id: "h", offset: rational(0) }]);
    expect(result.raw).toBe(raw);
    expect(result.detail, raw).toBeUndefined();
    const [line] = enrichLeadSheetLines([{
      type: "chord_lyric",
      segments: [{ chord: raw, lyric: "" }],
    }]);
    expect(line.segments).toEqual([{ lyric: raw }]);
  }
});

test("The left-hand cue names the actual column and flags substitutions", () => {
  expect(leftHandAction(enrichChord("G/B", 0))).toMatchObject({
    bass: "B counter on G",
    button: "G major",
    counter: true,
    substitute: false,
  });
  expect(leftHandAction(enrichChord("Cmaj7", 0))).toMatchObject({
    bass: "C bass",
    button: "E minor",
  });
  expect(leftHandAction(enrichChord("D/F#", 0), "flats").bass).toBe("Gb counter on D");
  expect(leftHandAction(enrichChord("C5", 0)).button).toBe("");
  expect(leftHandAction(enrichChord("Caug", 0)).substitute).toBe(true);
});
