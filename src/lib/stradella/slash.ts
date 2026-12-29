import type { AccordionSize, ParsedChord, StradellaVoicing } from "../../types/index.ts";
import { normalizePitchClass } from "../capo/transposition.ts";
import { getNoteName } from "../capo/enharmonics.ts";
import {
  ACCORDION_SIZE_BOUNDS,
  createStradellaButton,
  getStradellaColumn,
  isColumnOutOfRange,
} from "./layout.ts";
import { isBassOnlyQuality } from "./qualities.ts";

/**
 * Solve slash chord using the Minimum Physical Button Distance Algorithm
 */
export function solveSlashChord(
  chord: ParsedChord,
  accordionSize: AccordionSize = "120-bass",
): StradellaVoicing {
  const rootPc = normalizePitchClass(chord.rootPitchClass);
  const bassPc = normalizePitchClass(chord.bassPitchClass ?? rootPc);
  const rootCol = chord.root ? getStradellaColumn(chord.root) : getStradellaColumn(rootPc);

  // Every 12 columns the same pitch appears again. A written Db can be
  // the counter-bass on A, even though its usual fundamental is far away.
  const { minCol, maxCol } = ACCORDION_SIZE_BOUNDS[accordionSize];
  let fundCol = getStradellaColumn(chord.bassNote ?? bassPc);
  let counterCol = fundCol - 4;
  let fundDist = Infinity;
  let counterDist = Infinity;
  for (let col = minCol; col <= maxCol; col++) {
    const distance = Math.abs(col - rootCol);
    if (normalizePitchClass(7 * col) === bassPc && distance < fundDist) {
      fundCol = col;
      fundDist = distance;
    }
    if (normalizePitchClass(7 * col + 4) === bassPc && distance < counterDist) {
      counterCol = col;
      counterDist = distance;
    }
  }
  const useCounterBass = counterDist < fundDist;
  const is5th = bassPc === normalizePitchClass(rootPc + 7);

  // Bass-only qualities must not be simplified with a chord button because
  // the standard button would introduce a conflicting third.
  if (isBassOnlyQuality(chord.quality)) {
    const suppliedTone = chord.quality === "power5" ? "5" : "7sus4";

    if (useCounterBass) {
      const spelledBass = chord.bassNote ?? getNoteName(bassPc, counterCol < 0);
      const bassBtn = createStradellaButton(
        "counter-bass",
        counterCol,
        `${spelledBass}_`,
        2,
      );
      return {
        rootButton: bassBtn,
        chordButton: undefined,
        primaryBass: `${spelledBass}_`,
        isCounterBass: true,
        fingering: "2",
        explanation:
          `Counter-bass ${spelledBass}_ (Col ${counterCol}) only; RH supplies ${suppliedTone}`,
        columnOffset: counterCol,
        isOutOfRange: isColumnOutOfRange(counterCol, accordionSize),
      };
    }

    const spelledBass = chord.bassNote ?? getNoteName(bassPc, fundCol < 0);
    const bassBtn = createStradellaButton(
      "bass",
      fundCol,
      spelledBass,
      is5th ? 2 : 4,
    );
    return {
      rootButton: bassBtn,
      chordButton: undefined,
      primaryBass: spelledBass,
      isCounterBass: false,
      fingering: is5th ? "2" : "4",
      explanation:
        `Fundamental bass ${spelledBass} (Col ${fundCol}) only; RH supplies ${suppliedTone}`,
      columnOffset: fundCol,
      isOutOfRange: isColumnOutOfRange(fundCol, accordionSize),
    };
  }

  // Determine chord button
  const chordRow = (chord.quality === "minor" || chord.quality === "minor7" ||
      chord.quality === "minor9" || chord.quality === "minorSix" ||
      chord.quality === "minorMajor7" || chord.quality === "minor11")
    ? "minor"
    : (chord.quality === "dominant7" || chord.quality === "dominant9" ||
        chord.quality === "dominant13" || chord.quality === "sevenSharpEleven" ||
        chord.quality === "sevenFlatNine" || chord.quality === "altered" ||
        chord.quality === "dominant11" || chord.quality === "sevenSharpNine" ||
        chord.quality === "sevenSharpFive")
    ? "seventh"
    : (chord.quality === "diminished" || chord.quality === "diminished7" ||
        chord.quality === "halfDiminished7")
    ? "diminished"
    : "major";

  const chordBtn = createStradellaButton(chordRow, rootCol);

  if (useCounterBass) {
    const spelledBass = chord.bassNote ?? getNoteName(bassPc, counterCol < 0);
    const bassBtn = createStradellaButton(
      "counter-bass",
      counterCol,
      `${spelledBass}_`,
      2,
    );
    const colOffset = counterCol;
    const isOutOfRange = isColumnOutOfRange(colOffset, accordionSize) ||
      isColumnOutOfRange(rootCol, accordionSize);

    return {
      rootButton: bassBtn,
      chordButton: chordBtn,
      primaryBass: `${spelledBass}_`,
      isCounterBass: true,
      fingering: "2 + 3",
      explanation: `Counter-bass ${spelledBass}_ (Col ${colOffset}) + ${chordBtn.label} chord`,
      columnOffset: colOffset,
      isOutOfRange,
    };
  } else {
    const spelledBass = chord.bassNote ?? getNoteName(bassPc, fundCol < 0);
    const fingering = is5th ? "2 + 3" : "4 + 3";
    const bassBtn = createStradellaButton("bass", fundCol, spelledBass, is5th ? 2 : 4);
    const colOffset = fundCol;
    const isOutOfRange = isColumnOutOfRange(colOffset, accordionSize) ||
      isColumnOutOfRange(rootCol, accordionSize);

    return {
      rootButton: bassBtn,
      chordButton: chordBtn,
      primaryBass: spelledBass,
      isCounterBass: false,
      fingering,
      explanation: `Fundamental bass ${spelledBass} (Col ${colOffset}) + ${chordBtn.label} chord`,
      columnOffset: colOffset,
      isOutOfRange,
    };
  }
}
