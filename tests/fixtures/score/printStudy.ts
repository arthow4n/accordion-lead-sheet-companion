/** Original synthetic print study. See fixture-manifest.json. No photo leaves this browser. */
export const changes = [
  ["Am", "Dm"],
  ["E7"],
  ["Am"],
  ["A/C#", "D"],
  ["F#m7"],
  ["Bb"],
  ["Ebmaj7"],
  ["E/G#"],
  ["Fm6"],
  ["Gm", "C7"],
  ["F"],
  ["G7/B"],
  ["Csus4"],
  ["D7"],
  ["Ab"],
  ["Gm7", "C"],
];

export function printStudy(
  {
    font = "bold 30px sans-serif",
    grand = false,
    empty = false,
    labels,
    lyrics = false,
    boundaries = false,
  }: {
    font?: string;
    grand?: boolean;
    empty?: boolean;
    lyrics?: boolean;
    boundaries?: boolean;
    labels?: string[][];
  } = {},
) {
  const rowGap = grand ? 390 : 260;
  const canvas = document.createElement("canvas");
  canvas.width = 1560;
  canvas.height = 120 + rowGap * 4;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "black";
  ctx.font = "36px serif";
  ctx.fillText("Harbour exercise", 660, 48);
  const gap = 16;
  for (let row = 0; row < 4; row++) {
    let y0 = 170 + rowGap * row;
    for (let stave = 0; stave < (grand ? 2 : 1); stave++) {
      const y = y0 + stave * 163;
      for (let i = 0; i < 5; i++) ctx.fillRect(60, y + i * gap, 1442, 1.65);
      for (let bar = 0; bar <= 4; bar++) {
        const x = 60 + bar * 360;
        if (bar || grand) ctx.fillRect(x, y0, 2, (grand ? 163 : 0) + gap * 4 + 1);
        if (boundaries && bar === 2) ctx.fillRect(x + 9, y0, 2, gap * 4 + 1);
        if (bar === 4) break;
        const index = row * 4 + bar;
        const notes = [1, 4, 0, 2, 6, 3, 7, 5, 8, 2, 3, 6, 8, 5, 6, 3];
        if (boundaries) {
          // A hollow note whose stem spans all four spaces.
          ctx.beginPath();
          ctx.ellipse(x + 46, y + 56, 10, 6, -.35, 0, Math.PI * 2);
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillRect(x + 55, y, 2, 55);
          // A detached dot below the label must not separate its suffix.
          ctx.beginPath();
          ctx.arc(x + 63, y - 7, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let n = 0; n < 4; n++) {
          if (boundaries && n < 2) continue;
          const pitch = notes[(index * 3 + n + stave) % 16],
            py = y + pitch * gap / 2,
            nx = x + 55 + n * 82;
          ctx.beginPath();
          ctx.ellipse(nx, py, 10, 7, -.35, 0, 2 * Math.PI);
          ctx.fill();
          if (pitch > 3) ctx.fillRect(nx + 8, py - 55, 2, 54);
          else ctx.fillRect(nx - 10, py, 2, 55);
          if (lyrics && stave === 0) {
            ctx.font = "italic 22px serif";
            ctx.fillText(["step", "and", "hold", "here"][n], nx - 20, py - pitch * gap / 2 + 116);
          }
        }
        if (!empty && !stave) {
          ctx.font = font;
          const names = labels ? labels[index] : changes[index];
          names.forEach((name, n) => ctx.fillText(name, x + 30 + 164 * n, y - 32));
        }
      }
    }
  }
  return canvas.toDataURL();
}

/** Inverse project a printed page under a repeatable camera pose, shadow and sensor noise. */
export async function camera(
  src: string,
  {
    degrees = 0,
    perspective = 0,
    tilt = 0,
    shade = 0,
    noise = 0,
    blur = 0,
    quality = .83,
    size = 1,
    margin = 18,
  } = {},
) {
  const img = await createImageBitmap(await (await fetch(src)).blob());
  const w = Math.round(img.width * size), h = Math.round(img.height * size);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, w, h);
  ctx.filter = "blur(" + blur + "px)";
  ctx.drawImage(img, 0, 0, w, h);
  img.close();
  const data = ctx.getImageData(0, 0, w, h).data;
  const a = degrees * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2]].map(
    ([x, y]) => {
      const z = 1 + perspective * x / w + tilt * y / h;
      return [(cos * x - sin * y) / z, (sin * x + cos * y) / z];
    },
  );
  const ox = margin - Math.floor(Math.min(...corners.map((p) => p[0]))),
    oy = margin - Math.floor(Math.min(...corners.map((p) => p[1])));
  c.width = ox + margin + Math.ceil(Math.max(...corners.map((p) => p[0])));
  c.height = oy + margin + Math.ceil(Math.max(...corners.map((p) => p[1])));
  const output = ctx.createImageData(c.width, c.height);
  let seed = 47;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const u = (x - ox) * cos + (y - oy) * sin,
        v = -(x - ox) * sin + (y - oy) * cos,
        z = 1 - perspective * u / w - tilt * v / h;
      const px = u / z + w / 2, py = v / z + h / 2;
      const ix = Math.floor(px),
        iy = Math.floor(py),
        dy = py - iy,
        dx = px - ix,
        p = 4 * (iy * w + ix);
      const val = px >= 0 && px < w - 1 && py >= 0 && py < h - 1
        ? (1 - dy) * ((1 - dx) * data[p] + dx * data[p + 4]) +
          dy * ((1 - dx) * data[p + w * 4] + dx * data[p + w * 4 + 4])
        : 86;
      const shadeFactor = 1 -
        shade * (.3 + .3 * px / w + .37 * (.5 + .5 * Math.tanh((.28 + .5 * py / h - px / w) * 10)));
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const tone = val * shadeFactor + noise * (seed / 4294967296 - .5), j = 4 * (y * c.width + x);
      output.data[j] = output.data[j + 1] = output.data[j + 2] = tone;
      output.data[j + 3] = 255;
    }
  }
  ctx.putImageData(output, 0, 0);
  return c.toDataURL("image/jpeg", quality);
}
