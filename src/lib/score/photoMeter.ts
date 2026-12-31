import type { ScoreDocument, ScoreTimeSignature } from "../../types/score.ts";
import { compareRational, rational } from "./rational.ts";
import { melodySpan, validateScoreDocument } from "./validation.ts";

const signatures = [
  [2, 4],
  [3, 4],
  [4, 4],
  [2, 2],
  [5, 4],
  [3, 8],
  [6, 8],
  [7, 8],
  [9, 8],
  [12, 8],
].map(([beats, beatType]) => ({ beats, beatType }));

const length = (time: ScoreTimeSignature) => rational(time.beats * 4, time.beatType);
export const timeLabel = (time: ScoreTimeSignature) => time.beats + "/" + time.beatType;

/** Count complete written spans, without assigning a meter. Three quarter
 * units fit either 3/4 or 6/8. Only the player can choose from the print. */
export function photoMeterChoices(model: ScoreDocument) {
  if (model.source.kind !== "photo" || model.measures.length < 4) return;
  const read = model.measures.find((m) => m.time)?.time ?? model.time;
  if (!read || model.measures.some((m) => m.time && timeLabel(m.time) !== timeLabel(read))) return;
  const spans = model.measures.map(melodySpan);
  const choices: ScoreTimeSignature[] = [];
  let matches = 0;
  for (const meter of signatures) {
    const size = length(meter);
    if (compareRational(size, length(read)) === 0) continue;
    const count = spans.filter((s) => s && compareRational(s, size) === 0).length;
    if (count < 3 || count < spans.length * .7) continue;
    choices.push(meter);
    matches = count;
  }
  if (choices.length) return { read, choices, matches };
}

const timingErrors = new Set([
  "invalid_measure_duration",
  "event_out_of_measure",
  "harmony_out_of_measure",
]);

/** Recheck the original decoder events under an explicitly chosen signature.
 * No rewriting pitches, durations, offsets, harmonies or non-timing warnings. */
export function confirmPhotoMeter(model: ScoreDocument, time: ScoreTimeSignature) {
  const option = photoMeterChoices(model)?.choices.find((t) => timeLabel(t) === timeLabel(time));
  if (!option) return model;
  const updated: ScoreDocument = {
    ...model,
    time: option,
    measures: model.measures.map((m) => ({ ...m, time: option })),
    issues: model.issues.filter((i) => !timingErrors.has(i.code)),
  };
  const validation = validateScoreDocument(updated);
  for (const issue of validation.issues) {
    if (!updated.issues.some((i) => i.code === issue.code && i.measureId === issue.measureId)) {
      updated.issues.push(issue);
    }
  }
  return updated;
}
