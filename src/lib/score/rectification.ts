import type { ImageBox } from "../../types/score.ts";

/** Distance along the printed paper, not the larger bounding box of a tilted bar. */
export function cropSize(box: ImageBox) {
  if (!box.corners) return { width: box.width, height: box.height };
  const [a, b, c, d, e, f, g, h] = box.corners;
  return {
    width: (Math.hypot(c - a, d - b) + Math.hypot(e - g, f - h)) / 2,
    height: (Math.hypot(g - a, h - b) + Math.hypot(e - c, f - d)) / 2,
  };
}

/** Bilinear map from the upright crop back to the full photograph.
 * Used by both the melody model and the player so they see the same source. */
export function cropPoint(box: ImageBox, u: number, v: number): [number, number] {
  if (!box.corners) return [box.x + box.width * u, box.y + box.height * v];
  const [a, b, c, d, e, f, g, h] = box.corners;
  return [
    (a + (c - a) * u) * (1 - v) + (g + (e - g) * u) * v,
    (b + (d - b) * u) * (1 - v) + (h + (f - h) * u) * v,
  ];
}

/** Deskew a source crop in small affine strips, never reading back an entire
 * full-resolution phone photograph into JavaScript memory. */
export function drawPhotoCrop(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement | ImageBitmap,
  box: ImageBox,
  maxScale = Infinity,
) {
  const size = cropSize(box);
  const width = "naturalWidth" in image ? image.naturalWidth : image.width;
  const height = "naturalHeight" in image ? image.naturalHeight : image.height;
  const sx = width / (box.sourceWidth || width);
  const sy = height / (box.sourceHeight || height);
  const scale = Math.min(
    maxScale,
    sx,
    sy,
    1400 / Math.max(1, size.width),
    1200 / Math.max(1, size.height),
  );
  const w = Math.max(1, Math.round(size.width * scale));
  const h = Math.max(1, Math.round(size.height * scale));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, w, h);
  const step = box.corners ? Math.max(16, Math.ceil(w / 32)) : w;
  for (let x = 0; x < w; x += step) {
    const length = Math.min(w - x, step);
    const mid = (x + length / 2) / w;
    const [tx, ty] = cropPoint(box, mid, 0);
    const [bx, by] = cropPoint(box, mid, 1);
    const [lx, ly] = cropPoint(box, x / w, .5);
    const [rx, ry] = cropPoint(box, (x + length) / w, .5);
    const a = (rx - lx) * sx / length, b = (ry - ly) * sy / length;
    const c = (bx - tx) * sx / h, d = (by - ty) * sy / h;
    const det = a * d - b * c;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-8) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, length, h);
    ctx.clip();
    ctx.translate(x + length / 2, 0);
    ctx.transform(d / det, -b / det, -c / det, a / det, 0, 0);
    ctx.drawImage(image, -tx * sx, -ty * sy);
    ctx.restore();
  }
}
