import type { RawImageData, ScorePreprocessingOptions } from "./photoPreprocessing.ts";
import type { ScorePhotoPreprocessingResult, StaffGeometry } from "../../types/score.ts";
import { createInitialPhotoLayout } from "./photoGuidance.ts";
import { asInk, centerAt, findStaffLines, gapAt } from "./staffLines.ts";
import { connectedStaves, frameStaff, region, type StaffFrame } from "./staffGeometry.ts";
import { printChords, type PrintedMark } from "./printChords.ts";
import { readPageSymbols } from "./printEvidence.ts";

/** All crops are anchored in the input photo, even when different staves are
 * tilted at different angles. A failed scan is one page with no invented bars. */
export function scanStaves(
  raw: RawImageData,
  options: ScorePreprocessingOptions = {},
): ScorePhotoPreprocessingResult {
  const started = Date.now();
  options.signal?.throwIfAborted();
  const page = asInk(raw);
  const marks: PrintedMark[] = [];
  const frames = findStaffLines(
    page,
    options.enableDeskew === false ? 0 : options.maxDeskewAngleDegrees,
  )
    .map((line) => frameStaff(page, line));
  const result: ScorePhotoPreprocessingResult = {
    layout: createInitialPhotoLayout(raw.width, raw.height),
    staves: [],
    barlines: [],
    symbols: [],
    systems: [],
    usedFallback: !frames.length,
    deskewAngleDegrees: frames.length
      ? Math.atan(frames[Math.floor(frames.length / 2)].slope) * 180 / Math.PI
      : 0,
    processingTimeMs: 0,
  };
  if (frames.length) result.layout.measures = [];
  const grouped: StaffFrame[][] = [];
  for (const frame of frames) {
    const last = grouped.at(-1);
    if (last && connectedStaves(page, last[last.length - 1], frame)) last.push(frame);
    else grouped.push([frame]);
  }
  for (const [systemIndex, group] of grouped.entries()) {
    options.signal?.throwIfAborted();
    if (group.length > 1) group[0] = frameStaff(page, group[0], true);
    const staves: StaffGeometry[] = [];
    for (const frame of group) {
      const x = (frame.left + frame.right) / 2;
      const spacing = gapAt(frame, x);
      const staff: StaffGeometry = {
        id: "staff-" + (result.staves.length + 1),
        systemIndex,
        box: region(page, frame, frame.left - 2 * spacing, frame.right + 2 * spacing, -7.8, 5),
        lineYCoordinates: [-2, -1, 0, 1, 2].map((n) => centerAt(frame, x) + n * spacing),
        lineSpacing: spacing,
      };
      result.staves.push(staff);
      staves.push(staff);
    }

    // One sequence of bars per system, including connected piano staves.
    const upper = group[0], lower = group[group.length - 1];
    const x = (upper.left + upper.right) / 2;
    const spacing = gapAt(upper, x);
    const previous = grouped[systemIndex - 1]?.at(-1);
    const headroom = previous
      ? Math.min(
        5.8,
        Math.max(
          1.7,
          (centerAt(upper, x) - centerAt(previous, x) -
                gapAt(previous, x) * 3) / spacing - 2,
        ),
      )
      : 5.8;
    const foot = (centerAt(lower, x) - centerAt(upper, x) + 2 * gapAt(lower, x)) / spacing;
    result.systems.push({
      id: "system-" + (systemIndex + 1),
      index: systemIndex,
      staves,
      box: region(page, upper, upper.left, upper.right, -2, foot),
    });
    const start = result.layout.measures.length;
    const maxBars = options.maxMeasuresPerSystem ?? 24;
    if (upper.bars.length >= maxBars) upper.bars = [];
    for (const x of upper.bars) {
      result.barlines.push({
        id: "line-" + (result.barlines.length + 1),
        systemIndex,
        x,
        topY: centerAt(upper, x) - gapAt(upper, x) * 2,
        bottomY: centerAt(lower, x) + gapAt(lower, x) * 2,
        type: "single",
      });
    }
    const edges = [upper.left, ...upper.bars, upper.right];
    for (let n = 0; n < edges.length - 1; n++) {
      const index = result.layout.measures.length;
      const pad = spacing * .4;
      result.layout.measures.push({
        id: "photo-measure-" + (index + 1),
        writtenIndex: index,
        systemIndex,
        source: "automatic",
        // Keep the whole notehead on the second ledger line below the
        // staff. This matters on low pickups as well as in the melody.
        box: region(page, upper, edges[n] - pad, edges[n + 1] + pad, -2 - headroom, foot + 3.1),
      });
    }
    if (marks.length < 256) {
      marks.push(...printChords(page, upper, headroom, start));
    }
    if (marks.length >= 256) result.caution = "dense-page";
    if (spacing < 7.5) result.caution = "small-print";
  }
  result.symbols = readPageSymbols(marks);
  result.processingTimeMs = Date.now() - started;
  return result;
}
