import type { RawImageData } from "./photoPreprocessing.ts";

/** Local contrast on white, even under a shadow. Empty pixels have intensity zero. */
export interface InkPage {
  pixels: Uint8Array;
  width: number;
  height: number;
}

export function asInk({ width, height, data }: RawImageData): InkPage {
  const pixels = new Uint8Array(width * height);
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0, i = 0; y < height; y++) {
    let sum = 0;
    for (let x = 0; x < width; x++, i++) {
      const luma = (data[4 * i] + 2 * data[4 * i + 1] + data[4 * i + 2]) / 4;
      const gray = 255 - (255 - luma) * data[4 * i + 3] / 255;
      pixels[i] = Math.round(gray);
      sum += pixels[i];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + sum;
    }
  }

  const r = Math.max(10, Math.round(width / 70));
  for (let y = 0, i = 0; y < height; y++) {
    const top = Math.max(0, y - r);
    const bottom = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++, i++) {
      const left = Math.max(0, x - r);
      const right = Math.min(width, x + r + 1);
      const sum = integral[bottom * stride + right] - integral[bottom * stride + left] -
        integral[top * stride + right] + integral[top * stride + left];
      const mean = sum / ((right - left) * (bottom - top));
      pixels[i] = Math.max(0, Math.round((mean - pixels[i]) * 255 / Math.max(60, mean)));
    }
  }
  return { width, height, pixels };
}

interface Segment {
  x: number;
  y: number;
  gap: number;
  slope: number;
  score: number;
}

interface Peak {
  y: number;
  strength: number;
}

/**
 * Find five regularly spaced, parallel lines in one vertical slice of the page.
 * In each slope projection a staff line becomes a peak. Keep the strongest
 * five-line fit, so stems, lyrics, page edges and isolated rules do not vote.
 */
function sliceSegments(page: InkPage, left: number, width: number, maxSlope: number) {
  const { pixels, width: stride, height } = page;
  const mid = Math.floor(width / 2);
  const counts = new Int16Array(height);
  const byColumn: number[][] = [];
  for (let x = 0; x < width; x += 2) {
    const ink: number[] = [];
    for (let y = 0; y < height; y++) if (pixels[y * stride + left + x] >= 38) ink.push(y);
    byColumn.push(ink);
  }
  const candidates: Segment[] = [];
  const n = Math.round(maxSlope * width);
  const maxGap = Math.min(stride / 12, height / 7, 68);
  for (let step = -n; step <= n; step++) {
    const slope = step / width;
    counts.fill(0);
    for (let x = 0; x < byColumn.length; x++) {
      const dy = Math.round((x * 2 - mid) * slope);
      for (const y of byColumn[x]) {
        const row = y - dy;
        if (row >= 0 && row < height) counts[row]++;
      }
    }
    const peaks: Peak[] = [];
    const threshold = byColumn.length * .43;
    for (let y = 0; y < height; y++) {
      if (counts[y] < threshold) continue;
      const start = y;
      let total = 0, moment = 0, best = 0;
      while (y < height && counts[y] >= threshold) {
        const value = counts[y] / byColumn.length;
        moment += y * value;
        total += value;
        best = Math.max(value, best);
        y++;
      }
      if (y - start < maxGap / 2) peaks.push({ y: moment / total, strength: best });
    }
    for (let i = 0; i + 4 < peaks.length; i++) {
      const first = peaks[i];
      for (let k = i + 4; k < peaks.length; k++) {
        const gap = (peaks[k].y - first.y) / 4;
        if (gap > maxGap || k > i + 7) break;
        if (gap < 3.8) continue;
        let score = first.strength + peaks[k].strength - (k - i - 4) * .3;
        let j = i + 1;
        for (let line = 1; line <= 3; line++) {
          const y = first.y + line * gap;
          while (j + 1 < k && Math.abs(peaks[j + 1].y - y) < Math.abs(peaks[j].y - y)) j++;
          const diff = Math.abs(peaks[j].y - y);
          if (diff > Math.max(1, gap * .16)) {
            score = 0;
            break;
          }
          score += peaks[j].strength - diff / gap;
        }
        if (score > 2.95) {
          candidates.push({ x: left + mid, y: first.y + 2 * gap, gap, slope, score });
        }
      }
    }
  }
  const selected: Segment[] = [];
  for (const segment of candidates.sort((a, b) => b.score - a.score)) {
    if (!selected.some((s) => Math.abs(s.y - segment.y) < (s.gap + segment.gap) * 1.8)) {
      selected.push(segment);
    }
  }
  return selected;
}

export interface StaffLineFit {
  left: number;
  right: number;
  /** Intercept of the middle line at camera x=0, measured in pixels. */
  intercept: number;
  slope: number;
  /** Perspective can change the spacing between lines from left to right. */
  spacing: number;
  spacingSlope: number;
}

function fit(segments: Segment[]): StaffLineFit {
  const count = segments.length;
  const center = segments.reduce((t, s) => t + s.x, 0) / count;
  let xx = 0, xy = 0, xg = 0, y = 0, g = 0;
  for (const seg of segments) {
    const dx = seg.x - center;
    xx += dx * dx;
    xy += dx * seg.y;
    xg += dx * seg.gap;
    y += seg.y;
    g += seg.gap;
  }
  const slope = xy / xx;
  const spacingSlope = xg / xx;
  return {
    left: segments[0].x,
    right: segments[count - 1].x,
    intercept: y / count - center * slope,
    slope,
    spacing: g / count - center * spacingSlope,
    spacingSlope,
  };
}

export const gapAt = (line: StaffLineFit, x: number) => line.spacing + line.spacingSlope * x;
export const centerAt = (line: StaffLineFit, x: number) => line.intercept + line.slope * x;

/** Extend a central fit only while most of the five lines are still present. */
function endpoints(page: InkPage, line: StaffLineFit) {
  const { pixels, width, height } = page;
  const supported = (x: number) => {
    const gap = gapAt(line, x);
    const center = centerAt(line, x);
    const radius = Math.max(1, Math.round(gap * .1));
    let found = 0;
    for (let j = -2; j <= 2; j++) {
      const y = Math.round(center + j * gap);
      for (let yi = Math.max(0, y - radius); yi <= Math.min(height - 1, y + radius); yi++) {
        if (pixels[yi * width + x] >= 42) {
          found++;
          break;
        }
      }
    }
    return found >= 4;
  };
  function extend(start: number, direction: number) {
    let end = start;
    const maxMiss = Math.ceil(gapAt(line, start) * 1.2);
    for (let x = start; x >= 0 && x < width && Math.abs(x - end) < maxMiss; x += direction) {
      if (supported(x)) end = x;
    }
    return end;
  }
  line.left = extend(line.left, -1);
  line.right = extend(line.right, 1);
}

/** Join compatible local peaks, independently fitting the tilt of each system. */
export function findStaffLines(page: InkPage, maxDegrees = 18): StaffLineFit[] {
  const tracks: Segment[][] = [];
  const count = Math.max(4, Math.min(18, Math.round(page.width / 80)));
  const span = Math.floor(page.width / count);
  if (span < 12 || page.height < 20) return [];
  const maxSlope = Math.tan(Math.min(25, Math.abs(maxDegrees)) * Math.PI / 180);
  for (let tile = 0; tile < count; tile++) {
    const candidates = sliceSegments(page, tile * span, span, maxSlope);
    for (const s of candidates) {
      const track = tracks.find((list) => {
        const last = list[list.length - 1];
        const dx = s.x - last.x;
        return dx > 0 && dx <= span * 3 &&
          Math.abs(s.gap - last.gap) < Math.max(1.2, s.gap * .16) &&
          Math.abs(s.slope - last.slope) < .09 &&
          Math.abs(last.y + (last.slope + s.slope) * dx / 2 - s.y) <
            Math.max(3, s.gap * .47, dx * .026);
      });
      if (track) track.push(s);
      else tracks.push([s]);
    }
  }
  const fits: StaffLineFit[] = [];
  for (const track of tracks.sort((a, b) => b.length - a.length)) {
    if (track.length < Math.max(3, Math.floor(count * .24))) break;
    const line = fit(track);
    if (track.some((s) => Math.abs(s.y - centerAt(line, s.x)) > Math.max(2, s.gap * .28))) continue;
    endpoints(page, line);
    if (
      line.right - line.left < page.width * .22 || gapAt(line, line.left) < 3 ||
      gapAt(line, line.right) < 3
    ) continue;
    if (
      fits.some((other) => {
        const x = (line.left + line.right) / 2;
        return other.left < line.right && other.right > line.left &&
          Math.abs(centerAt(line, x) - centerAt(other, x)) < gapAt(line, x) * 3;
      })
    ) continue;
    fits.push(line);
  }
  return fits.sort((a, b) => centerAt(a, page.width / 2) - centerAt(b, page.width / 2));
}
