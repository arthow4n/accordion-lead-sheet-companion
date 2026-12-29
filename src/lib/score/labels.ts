import type { ScoreKeySignature, SpelledPitch } from "../../types/score.ts";
import type { NoteSpelling } from "../../types/index.ts";
import { getSoundingKey } from "../capo/enharmonics.ts";
import { spelledPitchToMidi, transposeSpelledPitch } from "./transposition.ts";
export function scorePitchLabel(
  pitch: SpelledPitch,
  spelling: NoteSpelling,
  transpositionSemitones = 0,
): string {
  const derivedPitch = transpositionSemitones === 0
    ? pitch
    : transposeSpelledPitch(pitch, transpositionSemitones, spelling);
  if (spelling === "auto") {
    const accidental = derivedPitch.alter < 0
      ? "b".repeat(-derivedPitch.alter)
      : "#".repeat(derivedPitch.alter);
    return `${derivedPitch.step}${accidental}${derivedPitch.octave}`;
  }
  const naturalPitchClasses: Record<string, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  const pitchClass = ((naturalPitchClasses[derivedPitch.step] + derivedPitch.alter) % 12 + 12) % 12;
  const names = spelling === "flats"
    ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    : ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const absoluteMidi = spelledPitchToMidi(derivedPitch);
  const octave = Math.floor(absoluteMidi / 12) - 1;
  return `${names[pitchClass]}${octave}`;
}

export function scoreKeyLabel(
  key: ScoreKeySignature | undefined,
  spelling: NoteSpelling,
  transpositionSemitones = 0,
): string | undefined {
  if (
    !key || key.mode === "unspecified" || !Number.isInteger(key.fifths) || key.fifths < -7 ||
    key.fifths > 7
  ) return undefined;
  const majorKeys = [
    "Cb",
    "Gb",
    "Db",
    "Ab",
    "Eb",
    "Bb",
    "F",
    "C",
    "G",
    "D",
    "A",
    "E",
    "B",
    "F#",
    "C#",
  ];
  const minorKeys = [
    "Abm",
    "Ebm",
    "Bbm",
    "Fm",
    "Cm",
    "Gm",
    "Dm",
    "Am",
    "Em",
    "Bm",
    "F#m",
    "C#m",
    "G#m",
    "D#m",
    "A#m",
  ];
  const source = (key.mode === "minor" ? minorKeys : majorKeys)[key.fifths + 7];
  return getSoundingKey(source, transpositionSemitones, spelling);
}
