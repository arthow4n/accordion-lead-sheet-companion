import type { PhotoSymbol } from "../../types/score.ts";
import { gapAt, type InkPage } from "./staffLines.ts";
import { project, region, type StaffFrame } from "./staffGeometry.ts";
import { matchPrint } from "./printTemplates.ts";

interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Band extends InkPage {
  spacing: number;
  top: number;
}

function readBand(page: InkPage, frame: StaffFrame, top: number): Band {
  const width = frame.right - frame.left + 1;
  const spacing = gapAt(frame, (frame.left + frame.right) / 2);
  const height = Math.ceil((-1.65 - top) * spacing);
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [px, py] = project(frame, frame.left + x, top + y / spacing);
      if (px < 0 || py < 0 || px >= page.width - 1 || py >= page.height - 1) continue;
      const col = Math.floor(px), row = Math.floor(py), p = row * page.width + col;
      const dx = px - col, dy = py - row;
      const upper = page.pixels[p] * (1 - dx) + page.pixels[p + 1] * dx;
      const lower = page.pixels[p + page.width] * (1 - dx) + page.pixels[p + page.width + 1] * dx;
      pixels[y * width + x] = Math.round(upper * (1 - dy) + lower * dy);
    }
  }
  return { pixels, spacing, width, height, top };
}

/** Mask anything joined to the staff (notes, stems, clefs and braces).
 * Keep disconnected dots for glyphs such as the j in maj7. */
function marks(band: Band): Bounds[] {
  const { pixels, width, height, spacing, top } = band;
  const checked = new Uint8Array(pixels.length);
  const stack: number[] = [];
  const components: Bounds[] = [];
  for (let i = 0; i < pixels.length; i++) {
    if (checked[i] || pixels[i] < 56) continue;
    checked[i] = 1;
    stack.push(i);
    const members: number[] = [];
    const b = { left: width, right: 0, top: height, bottom: 0 };
    while (stack.length) {
      const pos = stack.pop()!;
      members.push(pos);
      const x = pos % width, y = Math.floor(pos / width);
      b.left = Math.min(b.left, x);
      b.right = Math.max(b.right, x + 1);
      b.top = Math.min(b.top, y);
      b.bottom = Math.max(b.bottom, y + 1);
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const n = row * width + col;
          if (!checked[n] && pixels[n] >= 56) {
            checked[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    if (
      b.bottom >= (-1.95 - top) * spacing || b.top === 0 || members.length < 2 ||
      b.bottom - b.top > spacing * 3.8 || b.right - b.left > spacing * 13
    ) {
      for (const pos of members) pixels[pos] = 0;
    } else components.push(b);
  }
  const groups: Bounds[] = [];
  for (const b of components.sort((a, b) => a.left - b.left)) {
    // Staff fragments and rhythm dots can fall horizontally between the
    // root and its suffix. Keep looking on the same baseline past them.
    let prev: Bounds | undefined;
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      if (b.left - g.left > spacing * 14) break;
      // Two entire letters on separate baselines can touch horizontally,
      // e.g. a caption directly above the chord. Still keep small dots.
      if (
        Math.min(b.bottom - b.top, g.bottom - g.top) > spacing * .65 &&
        (b.top >= g.bottom || g.top >= b.bottom)
      ) continue;
      if (
        b.left - g.right <= spacing * .53 && b.top <= g.bottom + spacing * .28 &&
        b.bottom >= g.top - spacing * .28
      ) {
        prev = g;
        break;
      }
    }
    if (prev) {
      prev.right = Math.max(b.right, prev.right);
      prev.top = Math.min(b.top, prev.top);
      prev.bottom = Math.max(b.bottom, prev.bottom);
    } else groups.push({ ...b });
  }
  return groups.filter((b) =>
    b.right - b.left >= spacing * .4 && b.right - b.left < spacing * 13 &&
    b.bottom - b.top >= spacing * .72 && b.bottom - b.top <= spacing * 3.65
  );
}

export type PrintedMark = PhotoSymbol & ReturnType<typeof matchPrint> & {
  baseline: number;
  height: number;
  atEdge: boolean;
};

export function printChords(
  page: InkPage,
  frame: StaffFrame,
  headroom: number,
  baseIndex: number,
): PrintedMark[] {
  const band = readBand(page, frame, -2 - headroom);
  const groups = marks(band);
  if (groups.length > 40) return [];
  return groups.flatMap((bounds) => {
    const match = matchPrint(band, bounds);
    const { left, right, top, bottom } = bounds;
    const x = frame.left + left;
    const index = baseIndex + frame.bars.filter((bar) => bar < x + band.spacing * .4).length;
    const box = region(
      page,
      frame,
      x,
      frame.left + right,
      band.top + top / band.spacing,
      band.top + bottom / band.spacing,
    );
    return [{
      index,
      box,
      baseline: -2 - band.top - bottom / band.spacing,
      height: (bottom - top) / band.spacing,
      atEdge: top < band.spacing * .24,
      ...match,
    }];
  });
}
