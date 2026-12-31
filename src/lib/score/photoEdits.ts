import type {
  ImageBox,
  PhotoSymbol,
  ScoreDocument,
  ScorePhotoMeasureGeometry,
  ScorePhotoPreprocessingResult,
} from "../../types/score.ts";
import { cropPoint, cropSize } from "./rectification.ts";
import { parseBarChords, replaceBarChords } from "./photoDraft.ts";

/** Present only ambiguous groups. Keep hand-edited bars, including
 * deliberate blanks, out of any subsequent group edit. */
export function matchingSymbols(scan: ScorePhotoPreprocessingResult, doc: ScoreDocument) {
  const groups = new Map<number, PhotoSymbol[]>();
  for (const mark of scan.symbols ?? []) {
    const measure = doc.measures[mark.index];
    if (!measure || measure.chordsConfirmed || !mark.group || mark.checked) continue;
    const list = groups.get(mark.group) ?? [];
    list.push(mark);
    groups.set(mark.group, list);
  }
  const batches: PhotoSymbol[][] = [];
  for (const group of groups.values()) {
    if (group.length < 2 || !group.some((m) => !m.raw || m.review)) continue;
    // No off-screen bulk acceptance of an entire songbook page.
    while (group.length) batches.push(group.splice(0, group.length === 9 ? 7 : 8));
  }
  return batches;
}

/** Replacements operate on individual printed marks in reading order.
 * Empty strings deliberately suppress non-chord text. Undefined leaves
 * a skipped mark in its original state, including its review warning. */
export function applySymbolLabels(
  scan: ScorePhotoPreprocessingResult,
  doc: ScoreDocument,
  changes: ReadonlyMap<PhotoSymbol, string>,
): ScorePhotoPreprocessingResult {
  if (!changes.size || !scan.symbols) return scan;
  const eligible = new Set(matchingSymbols(scan, doc).flat());
  const symbols: PhotoSymbol[] = [];
  for (const mark of scan.symbols) {
    const text = changes.get(mark);
    if (text === undefined || !eligible.has(mark)) {
      symbols.push(mark);
      continue;
    }
    const parsed = parseBarChords(text);
    if (text !== "" && (parsed.invalid.length || parsed.chords.length !== 1)) return scan;
    symbols.push({ ...mark, raw: parsed.chords[0], review: false, checked: true });
  }
  return { ...scan, symbols };
}

/** Follow the caret through a multi-line entry. An opening or closing
 * barline at a line break belongs to the same boundary. */
export function barAtCaret(text: string, offset: number) {
  const lines = text.slice(0, offset).split(/\r?\n/);
  const current = lines.pop()!.trimStart().replace(/^\|/, "");
  return lines.reduce(
    (n, row) => n + (row.trim() ? row.trim().replace(/^\||\|$/g, "").split("|").length : 0),
    current.split("|").length - 1,
  );
}

/** Each bar must be explicit. A dangling separator or a line wrapping at
 * the separator is fine. An interior gap must never shift later changes. */
export function readBarList(text: string, start: number, total: number) {
  const values: string[] = [];
  if (!text.trim()) return { values, error: "" };
  for (const row of text.trim().split(/\r?\n/)) {
    if (!row.trim()) continue;
    for (const item of row.trim().replace(/^\||\|$/g, "").split("|")) {
      const field = item.trim();
      const number = start + values.length + 1;
      if (number > total) return { values, error: "This would go past bar " + total + "." };
      if (!field) return { values, error: "Use a dash for no change in bar " + number + "." };
      const { chords, invalid } = parseBarChords(field === "-" ? "" : field);
      if (invalid.length || chords.length > 32 || (!chords.length && field !== "-")) {
        return { values, error: "Check bar " + number + ". Use chord names or a dash." };
      }
      values.push(chords.join(" "));
    }
  }
  return { values, error: "" };
}

export function replaceBarList(doc: ScoreDocument, index: number, text: string) {
  const { values, error } = readBarList(text, index, doc.measures.length);
  if (index < 0 || !Number.isInteger(index) || error) return doc;
  return values.reduce(
    (current, value, i) => replaceBarChords(current, doc.measures[index + i].id, value),
    doc,
  );
}

function span(a: ImageBox, from: number, b: ImageBox, to: number): ImageBox {
  const corners: NonNullable<ImageBox["corners"]> = [
    ...cropPoint(a, from, 0),
    ...cropPoint(b, to, 0),
    ...cropPoint(b, to, 1),
    ...cropPoint(a, from, 1),
  ];
  const xs = [corners[0], corners[2], corners[4], corners[6]];
  const ys = [corners[1], corners[3], corners[5], corners[7]];
  const x = Math.max(0, Math.floor(Math.min(...xs))), y = Math.max(0, Math.floor(Math.min(...ys)));
  const right = Math.min(a.sourceWidth ?? Infinity, Math.ceil(Math.max(...xs)));
  const bottom = Math.min(a.sourceHeight ?? Infinity, Math.ceil(Math.max(...ys)));
  return { ...a, x, y, width: right - x, height: bottom - y, corners };
}

export type BarBoundary = { kind: "split"; fraction: number } | { kind: "join" };

/** Only the two touched boxes change identity. Preserve other edits by id,
 * keep perspective corners, and re-check alignment against the model by line. */
export function editPhotoBoundary(
  scan: ScorePhotoPreprocessingResult,
  doc: ScoreDocument,
  index: number,
  action: BarBoundary,
): ScorePhotoPreprocessingResult {
  const { layout } = scan, bars = layout.measures;
  const left = bars[index], right = bars[index + 1];
  if (!left || scan.usedFallback || scan.caution || doc.measures.length !== bars.length) {
    return scan;
  }
  const split = action.kind === "split";
  if (!split && (!right || right.systemIndex !== left.systemIndex)) return scan;
  const cut = split ? action.fraction : 0;
  if (split && (!Number.isFinite(cut) || Math.min(cut, 1 - cut) * cropSize(left.box).width < 10)) {
    return scan;
  }
  const boxes = split
    ? [span(left.box, 0, left.box, cut), span(left.box, cut, left.box, 1)]
    : [span(left.box, 0, right.box, 1)];
  if (boxes.some((b) => b.width <= 0 || b.height <= 0)) return scan;
  const ids = new Set(bars.map((b) => b.id));
  let serial = bars.length;
  const changed: ScorePhotoMeasureGeometry[] = boxes.map((box, i) => {
    while (ids.has("adjusted-" + serial)) serial++;
    return { ...left, id: "adjusted-" + serial++, writtenIndex: index + i, source: "manual", box };
  });
  const count = split ? 1 : 2;
  const measures = [...bars.slice(0, index), ...changed, ...bars.slice(index + count)]
    .map((b, i) => ({ ...b, writtenIndex: i }));
  const marks: PhotoSymbol[] = [];
  for (let i = 0; i < bars.length; i++) {
    const source = doc.measures[i];
    const touched = i >= index && i < index + count;
    if (touched && source.chordsConfirmed) {
      // Hand-entered changes have no reliable horizontal positions. Keep
      // them in order at the start and ask the player to place them.
      for (const chord of source.harmonies) {
        marks.push({ index, box: boxes[0], raw: chord.raw, review: true });
      }
      if (split) marks.push({ index: index + 1, box: boxes[1], review: true });
      continue;
    }
    for (const symbol of scan.symbols ?? []) {
      if (symbol.index !== i) continue;
      if (!touched) {
        marks.push({ ...symbol, index: i < index ? i : i + (split ? 1 : -1) });
        continue;
      }
      const [x, y] = cropPoint(symbol.box, .5, .5);
      const [ax, ay] = cropPoint(left.box, cut, 0);
      const [bx, by] = cropPoint(left.box, cut, 1);
      const after = (x - ax) * (by - ay) > (y - ay) * (bx - ax);
      if (symbol.checked && !symbol.raw) continue;
      marks.push({
        ...symbol,
        index: split && after ? index + 1 : index,
        review: true,
        checked: false,
      });
    }
  }
  return { ...scan, layout: { ...layout, measures }, symbols: marks };
}
