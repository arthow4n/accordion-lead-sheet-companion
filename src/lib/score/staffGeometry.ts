import type { ImageBox } from "../../types/score.ts";
import { centerAt, gapAt, type InkPage, type StaffLineFit } from "./staffLines.ts";

interface Stroke {
  x: number;
  shear: number;
  score: number;
}

export interface StaffFrame extends StaffLineFit {
  leftShear: number;
  rightShear: number;
  bars: number[];
}

/** Follow a stroke through the four spaces. Neighbour ink from noteheads and
 * extensions beyond the two outer lines distinguish stems from barlines. */
function verticalStrokes(page: InkPage, line: StaffLineFit, joinsBelow: boolean): Stroke[] {
  const { pixels, width, height } = page;
  const strokes: Stroke[] = [];
  for (let x = line.left; x <= line.right; x++) {
    const gap = gapAt(line, x);
    const middle = centerAt(line, x);
    const ink = (dx: number, dy: number) => {
      const col = Math.round(x + dx), row = Math.round(middle + dy);
      return col >= 0 && col < width && row >= 0 && row < height ? pixels[row * width + col] : 0;
    };
    let best: Stroke | undefined;
    const search = Math.ceil(gap * .64);
    for (let i = -search; i <= search; i++) {
      const shear = -line.slope + i / (gap * 3);
      const step = gap / (1 - shear * line.slope);
      // Sample near the middle of each space before checking the whole stroke.
      const hit = (space: number) => {
        const dy = space * step;
        return Math.max(ink(dy * shear - .48, dy), ink(dy * shear + .48, dy));
      };
      if (hit(-.5) < 38 || hit(.5) < 38 || hit(-1.5) < 38 || hit(1.5) < 38) continue;
      let hits = 0, darkness = 0, neighbours = 0;
      for (let j = 0; j < 20; j++) {
        const space = (j - 9.5) / 5;
        const val = hit(space);
        if (val >= 38) hits++;
        darkness += val;
        if (j % 5 === 0 || j % 5 === 4) continue;
        const dy = space * step;
        for (const side of [-.32, .32]) {
          if (ink(dy * shear + gap * side, dy + gap * side * line.slope) >= 60) neighbours++;
        }
      }
      if (hits < 19) continue;
      if ((!joinsBelow && hit(2.23) > 50 && hit(2.4) > 50) || (hit(-2.23) > 50 && hit(-2.4) > 50)) {
        continue;
      }
      // A narrow double bar has a second stroke consistently spanning all
      // four spaces. It should not be mistaken for an attached notehead.
      const sideInk = (side: number, space: number) => {
        const dy = space * step;
        return ink(dy * shear + gap * side, dy + gap * side * line.slope);
      };
      // A note on either outside line or space can look exactly like a
      // four-space stroke. Include the far rim of a hollow notehead.
      let head = 0, near = false;
      for (const end of [-1, 1]) {
        for (const offset of [1.24, 1.48, 1.73, 1.82, 2.26, 2.48]) {
          // A sample within a pixel and a half of a rule can just be a
          // blurred staff line at low resolution.
          if (Math.min(Math.abs(2 - offset), offset - 1) * gap < 1.5) continue;
          for (const dx of [-1.06, -.87, -.65, -.4, .4, .65, .87, 1.06]) {
            if (sideInk(dx, end * offset) > 62) {
              head++;
              if (Math.abs(dx) <= .65) near = true;
            }
          }
        }
      }
      if ((near && head >= 3) || neighbours > 1) {
        const parallel = (side: number) => {
          let spaces = 0, separation = 0;
          for (let j = 0; j < 20; j++) {
            const y = (j - 9.5) / 5;
            if (Math.max(sideInk(side - .48 / gap, y), sideInk(side + .48 / gap, y)) >= 55) {
              spaces++;
            }
            if (sideInk(side / 2, y) < 38) separation++;
          }
          return spaces >= 19 && separation >= 9;
        };
        if (![-.72, -.55, -.4, .4, .55, .72].some(parallel)) continue;
      }
      const score = hits + darkness / 1000 - neighbours - Math.abs(i) / search * .5;
      if (!best || score > best.score) best = { x, shear, score };
    }
    if (!best) continue;
    const last = strokes.at(-1);
    if (!last || x - last.x > gap * 1.6) strokes.push(best);
    else if (best.score > last.score) strokes[strokes.length - 1] = best;
  }
  return strokes;
}

/** Fit local vertical direction as well as horizontal perspective. */
export function frameStaff(page: InkPage, line: StaffLineFit, joinsBelow = false): StaffFrame {
  const strokes = verticalStrokes(page, line, joinsBelow);
  const x0 = (line.left + line.right) / 2;
  const mean = strokes.length
    ? strokes.reduce((v, s) => v + s.shear, 0) / strokes.length
    : -line.slope;
  const origin = strokes.length ? strokes.reduce((v, s) => v + s.x, 0) / strokes.length : x0;
  let xx = 0, xy = 0;
  for (const s of strokes) {
    xx += (s.x - origin) ** 2;
    xy += (s.x - origin) * (s.shear - mean);
  }
  const tilt = xx > 0 && strokes.length >= 2 ? Math.min(.00038, Math.max(-.00038, xy / xx)) : 0;
  const bars = strokes.map((s) => s.x).filter((x) =>
    x - line.left > gapAt(line, x) * 3 && line.right - x > gapAt(line, x) * 2.4
  );
  return {
    ...line,
    leftShear: mean + (line.left - origin) * tilt,
    rightShear: mean + (line.right - origin) * tilt,
    bars,
  };
}

export function project(frame: StaffFrame, x: number, spaces: number): [number, number] {
  const shear = frame.leftShear +
    (frame.rightShear - frame.leftShear) * (x - frame.left) / (frame.right - frame.left);
  const dy = gapAt(frame, x) * spaces / (1 - (frame.slope + frame.spacingSlope * spaces) * shear);
  return [x + shear * dy, centerAt(frame, x) + dy];
}

export function region(
  page: InkPage,
  frame: StaffFrame,
  left: number,
  right: number,
  top: number,
  bottom: number,
): ImageBox {
  const corners: NonNullable<ImageBox["corners"]> = [
    ...project(frame, left, top),
    ...project(frame, right, top),
    ...project(frame, right, bottom),
    ...project(frame, left, bottom),
  ];
  const xs = [corners[0], corners[2], corners[4], corners[6]];
  const ys = [corners[1], corners[3], corners[5], corners[7]];
  const x = Math.max(0, Math.floor(Math.min(...xs))), y = Math.max(0, Math.floor(Math.min(...ys)));
  return {
    x,
    y,
    width: Math.max(1, Math.min(page.width, Math.ceil(Math.max(...xs))) - x),
    height: Math.max(1, Math.min(page.height, Math.ceil(Math.max(...ys))) - y),
    sourceWidth: page.width,
    sourceHeight: page.height,
    corners,
  };
}

/** Treat a brace/connected pair as a single system. Similar line spacing alone
 * would incorrectly merge consecutive rows of a lead sheet. */
export function connectedStaves(page: InkPage, top: StaffFrame, bottom: StaffFrame): boolean {
  const x0 = page.width / 2;
  const gap = gapAt(top, x0);
  const distance = (centerAt(bottom, x0) - centerAt(top, x0)) / gap;
  if (distance < 5 || distance > 22) return false;
  const connected = (topX: number, bottomX: number) => {
    const [xa, ya] = project(top, topX, 2.1);
    const [xb, yb] = project(bottom, bottomX, -2.1);
    const steps = Math.ceil(yb - ya);
    if (steps <= 0 || Math.abs(xb - xa) > .75 * steps) return false;
    const radius = Math.ceil(gap * .27);
    let count = 0;
    for (let i = 0; i < steps; i++) {
      const x = Math.round(xa + (xb - xa) * i / steps), y = Math.round(ya + i);
      for (let col = Math.max(0, x - radius); col <= Math.min(page.width - 1, x + radius); col++) {
        if (page.pixels[y * page.width + col] > 45) {
          count++;
          break;
        }
      }
    }
    return count / steps > .88;
  };
  return connected(top.left, bottom.left) || connected(top.right, bottom.right);
}
