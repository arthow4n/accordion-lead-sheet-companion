/**
 * Small closed vocabulary for printed lead-sheet labels. Use *whole* shapes
 * including accidentals and slash basses: never salvage just the root from
 * a mark that doesn't fit. All templates come from local browser fonts.
 */
export interface GlyphImage {
  pixels: Uint8Array;
  width: number;
  height: number;
}
export interface GlyphBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Pattern {
  ratio: number;
  values: Uint8Array;
}

const columns = 52;
const rows = 16;

/** Area sampling retains fine strokes even in long symbols. */
function pattern(image: GlyphImage, b: GlyphBounds): Pattern {
  const w = b.right - b.left, h = b.bottom - b.top;
  const values = new Float32Array(columns * rows);
  const sx = columns / w, sy = rows / h;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ink = image.pixels[(b.top + y) * image.width + b.left + x];
      if (ink < 35) continue;
      const startX = x * sx, endX = Math.min(columns, startX + sx);
      const startY = y * sy, endY = Math.min(rows, startY + sy);
      for (let j = Math.floor(startY); j < endY; j++) {
        const weight = ink * (Math.min(j + 1, endY) - Math.max(j, startY));
        for (let i = Math.floor(startX); i < endX; i++) {
          values[j * columns + i] += weight * (Math.min(i + 1, endX) - Math.max(i, startX));
        }
      }
    }
  }
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i] ** 2;
  const norm = Math.sqrt(sum) || 1;
  const scaled = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    scaled[i] = Math.min(255, Math.round(1024 * values[i] / norm));
  }
  return { ratio: w / h, values: scaled };
}

function spellings() {
  // Give directions and numerals a chance to win as *non-chords*. In a
  // forced choice even "Capo" can resemble a printed Caug at phone resolution.
  const names: string[] = [
    "Capo",
    "Coda",
    "Fine",
    "Tempo",
    "Allegro",
    "Alto",
    "Bass",
    "Da",
    "D.C.",
    "D.S.",
    "rit.",
    "rall.",
    "Cres.",
    "N.C.",
    "8va",
    "Solo",
    "Verse",
    "Chorus",
    "Intro",
    "Bridge",
    "to",
    "Andante",
    "Adagio",
    "Moderato",
    "p",
    "mf",
    "ff",
    "mp",
    "pp",
    "f",
    "sfz",
    "dim.",
    "2/4",
    "3/4",
    "4/4",
    "6/8",
    ...Array.from({ length: 100 }, (_, i) => String(i)),
  ];
  const directions = new Set(names);
  const roots = ["C", "D", "E", "F", "G", "A", "B"];
  const accidentals = ["", "#", "b", "♯", "♭"];
  const qualities = [
    "",
    "m",
    "7",
    "m7",
    "maj7",
    "M7",
    "6",
    "9",
    "m6",
    "m9",
    "dim",
    "aug",
    "sus2",
    "sus4",
    "add9",
    "dim7",
    "maj9",
    "m7b5",
  ];
  for (const root of roots) {
    for (const a of accidentals) {
      for (const q of qualities) names.push(root + a + q);
      for (const bass of roots) {
        if (bass !== root) {
          names.push(root + a + "/" + bass);
          if (a) names.push(root + "/" + bass + a, root + "m/" + bass + a, root + "7/" + bass + a);
          else names.push(root + "m/" + bass, root + "7/" + bass);
        }
      }
    }
  }
  return { names, directions };
}

interface Template extends Pattern {
  raw: string;
  direction: boolean;
}

let templates: Template[] | undefined;
function getTemplates(): Template[] {
  if (templates) return templates;
  // Rasterise in batches to avoid a canvas readback for every word.
  const w = 148, h = 42, batch = 128;
  const canvas = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(w, h * batch)
    : typeof document !== "undefined"
    ? document.createElement("canvas")
    : null;
  if (!canvas) return [];
  canvas.width = w;
  canvas.height = h * batch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  const { names, directions } = spellings();
  const patterns: Template[] = [];
  for (
    const font of [
      "28px serif",
      "28px sans-serif",
      "bold 28px serif",
      "bold 28px sans-serif",
      "28px system-ui",
      "bold 28px system-ui",
      "28px monospace",
    ]
  ) {
    ctx.font = font;
    for (let start = 0; start < names.length; start += batch) {
      ctx.clearRect(0, 0, w, h * batch);
      const group = names.slice(start, start + batch);
      for (let i = 0; i < group.length; i++) ctx.fillText(group[i], 3, h * i + 30);
      const data = ctx.getImageData(0, 0, w, h * group.length).data;
      const pixels = new Uint8Array(w * h);
      for (const [index, name] of group.entries()) {
        const b = { left: w, right: 0, top: h, bottom: 0 };
        for (let i = 0; i < w * h; i++) {
          const alpha = data[4 * (w * h * index + i) + 3];
          pixels[i] = alpha;
          if (alpha < 56) continue;
          const x = i % w, y = Math.floor(i / w);
          b.left = Math.min(b.left, x);
          b.right = Math.max(b.right, x + 1);
          b.top = Math.min(b.top, y);
          b.bottom = Math.max(b.bottom, y + 1);
        }
        if (b.right <= b.left || b.right === w) continue;
        const raw = name.replaceAll("♭", "b").replaceAll("♯", "#");
        patterns.push({
          raw,
          direction: directions.has(raw),
          ...pattern({ width: w, height: h, pixels }, b),
        });
      }
    }
  }
  templates = patterns;
  return templates;
}

export function printDistance(a: Pattern, b: Pattern) {
  const stretch = Math.abs(Math.log(a.ratio / b.ratio));
  if (stretch > .34) return 1;
  let dot = 0;
  for (let i = 0; i < a.values.length; i++) dot += a.values[i] * b.values[i];
  return 1 - dot / (1024 * 1024) + .26 * stretch;
}

export function matchPrint(image: GlyphImage, bounds: GlyphBounds) {
  const sample = pattern(image, bounds);
  let best = 1, second = 1, text = "", direction = false;
  let letter = "", letterError = 1;
  for (const template of getTemplates()) {
    const error = printDistance(sample, template);
    if (!template.direction && template.raw.length === 1 && error < letterError) {
      letter = template.raw;
      letterError = error;
    }
    if (error < best) {
      if (text !== template.raw) second = best;
      best = error;
      text = template.raw;
      direction = template.direction;
    } else if (text !== template.raw && error < second) second = error;
  }
  const margin = second - best;
  // These are shape distances, not calibrated probabilities. Abstain on poor
  // fit or near ties and keep borderline matches visibly marked for review.
  const review = best > .115 || margin < .024;
  const accepted = best < .17 && margin > (best > .125 ? .024 : .008);
  return {
    sample,
    best,
    letter: letterError < .175 && letterError < best + .018 ? letter : undefined,
    direction: accepted && direction ? text : undefined,
    raw: accepted && !direction ? text : undefined,
    review: review || !accepted || direction,
  };
}
