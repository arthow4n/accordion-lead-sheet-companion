import type { ImageBox, PhotoSymbol, ScorePhotoPreprocessingResult } from "../../types/score.ts";
import { MAX_PHOTO_PREPROCESS_LONG_EDGE, preprocessScorePhoto } from "./photoPreprocessing.ts";
import { cropPoint, cropSize, drawPhotoCrop } from "./rectification.ts";

type Scan = ScorePhotoPreprocessingResult;
interface Strip {
  box: ImageBox;
  top: number;
  width: number;
  height: number;
}
const margin = 16;
const limit = MAX_PHOTO_PREPROCESS_LONG_EDGE;

function originalPoint(strip: Strip, x: number, y: number) {
  return cropPoint(strip.box, (x - margin) / strip.width, (y - strip.top) / strip.height);
}

/** Map all four corners through the original tilted staff. The intermediate
 * sheet only exists during recognition and must never become the saved image. */
export function unstack(box: ImageBox, strip: Strip): ImageBox {
  const point = (u: number, v: number) => {
    const [x, y] = cropPoint(box, u, v);
    return originalPoint(strip, x, y);
  };
  const corners: NonNullable<ImageBox["corners"]> = [
    ...point(0, 0),
    ...point(1, 0),
    ...point(1, 1),
    ...point(0, 1),
  ];
  const xs = [corners[0], corners[2], corners[4], corners[6]];
  const ys = [corners[1], corners[3], corners[5], corners[7]];
  const x = Math.max(0, Math.floor(Math.min(...xs))), y = Math.max(0, Math.floor(Math.min(...ys)));
  const { sourceWidth, sourceHeight } = strip.box;
  return {
    x,
    y,
    corners,
    sourceWidth,
    sourceHeight,
    width: Math.max(1, Math.min(sourceWidth ?? Infinity, Math.ceil(Math.max(...xs))) - x),
    height: Math.max(1, Math.min(sourceHeight ?? Infinity, Math.ceil(Math.max(...ys))) - y),
  };
}

function readable(scan: Scan) {
  return (scan.symbols ?? []).filter((m) => m.raw).length;
}

/** A second reading can recover small symbols but is not independent
 * evidence of pitch or harmony. Require agreement on the staff identities.
 * Surface disputed boundaries before any chord or note can be used. */
export function comparePrintPasses(original: Scan, detail: Scan, strips: Strip[]): Scan {
  if (
    detail.caution || detail.usedFallback || detail.systems.length !== strips.length ||
    detail.staves.length !== strips.length ||
    detail.staves.some((s, i) =>
      s.lineYCoordinates.some((y) => y < strips[i].top || y >= strips[i].top + strips[i].height)
    )
  ) return original;
  const previous = original.layout.measures;
  const measures = detail.layout.measures.map((m) => ({
    ...m,
    box: unstack(m.box, strips[m.systemIndex ?? 0]),
  }));
  const conflict = measures.length !== previous.length || measures.some((m, i) => {
    const line = m.systemIndex ?? 0;
    return line !== previous[i].systemIndex ||
      [0, 1].some((edge) =>
        Math.abs(cropPoint(m.box, edge, .6)[0] - cropPoint(previous[i].box, edge, .6)[0]) >
          original.staves[line].lineSpacing * 1.5
      );
  });
  const caution = conflict ? "bar-count" : undefined;
  const preferDetail = readable(detail) > readable(original);
  if (conflict && !preferDetail) return { ...original, caution };
  const unmatched = new Set(original.symbols);
  const disputed = new Set<PhotoSymbol>();
  const symbols: PhotoSymbol[] = (detail.symbols ?? []).map((m) => {
    const line = measures[m.index].systemIndex ?? 0;
    const box = unstack(m.box, strips[line]);
    const [x, y] = cropPoint(box, .5, .5);
    const prior = original.symbols?.find((p) => {
      if (conflict || !unmatched.has(p) || p.index !== m.index) return false;
      const [px, py] = cropPoint(p.box, .5, .5);
      return Math.hypot(px - x, py - y) < original.staves[line].lineSpacing;
    });
    if (prior) unmatched.delete(prior);
    const disagree = prior?.raw && m.raw && prior.raw !== m.raw;
    if (disagree) disputed.add(prior);
    return {
      ...m,
      box,
      raw: disagree ? undefined : m.raw,
      review: !!(m.review || !prior?.raw || prior.review || disagree),
    };
  });
  if (!preferDetail) {
    if (!disputed.size) return original;
    return {
      ...original,
      symbols: original.symbols?.map((m) =>
        disputed.has(m) ? { ...m, raw: undefined, review: true } : m
      ),
    };
  }
  // Never let a missed position silently disappear in a second pass.
  if (!conflict) {
    for (const prior of unmatched) {
      if (symbols.some((m) => m.index === prior.index && !m.raw)) continue;
      symbols.push({ index: prior.index, box: prior.box, review: true });
    }
    symbols.sort((a, b) => a.index - b.index || a.box.x - b.box.x);
  }
  const barlines = !conflict ? original.barlines : detail.barlines.map((line) => {
    const strip = strips[line.systemIndex];
    const [left, topY] = originalPoint(strip, line.x, line.topY);
    const [right, bottomY] = originalPoint(strip, line.x, line.bottomY);
    return { ...line, x: (left + right) / 2, topY, bottomY };
  });
  return {
    ...original,
    barlines,
    symbols,
    caution,
    layout: conflict ? { ...original.layout, measures } : original.layout,
    processingTimeMs: original.processingTimeMs + detail.processingTimeMs,
  };
}

/** Retry small, difficult print at source resolution. Fit just the staff
 * strips into the same 1600 px worker budget. Keep connected systems intact
 * by leaving them on the page path. No upscaling, network or model call. */
export async function readPrintDetail(bitmap: ImageBitmap, scan: Scan, signal: AbortSignal) {
  const { staves } = scan;
  if (
    !staves.length || scan.caution || scan.usedFallback || typeof document === "undefined" ||
    scan.systems.length !== staves.length || !scan.symbols?.some((s) => s.review) ||
    staves.every((s) => s.lineSpacing >= 14)
  ) return scan;
  const sizes = staves.map((s) => cropSize(s.box));
  const scale = Math.min(
    bitmap.width / scan.layout.page.width,
    bitmap.height / scan.layout.page.height,
    (limit - 21 * staves.length) / sizes.reduce((n, s) => n + s.height, 0),
    1400 / Math.max(...sizes.map((s) => s.width)),
  );
  if (scale < 1.35) return scan;
  const canvas = document.createElement("canvas");
  const strip = document.createElement("canvas");
  canvas.width = Math.round(Math.max(...sizes.map((s) => s.width)) * scale) + margin * 2;
  canvas.height = sizes.reduce((n, s) => n + Math.round(s.height * scale) + 20, 0);
  const ctx = canvas.getContext("2d");
  if (!ctx) return scan;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const strips: Strip[] = [];
  let top = 10;
  for (const { box } of staves) {
    signal.throwIfAborted();
    drawPhotoCrop(strip, bitmap, box, scale);
    ctx.drawImage(strip, margin, top);
    strips.push({ box, top, width: strip.width, height: strip.height });
    top += strip.height + 20;
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = strip.width = 1;
  const detail = await preprocessScorePhoto(pixels, { signal });
  return comparePrintPasses(scan, detail, strips);
}
