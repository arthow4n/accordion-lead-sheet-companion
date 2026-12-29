import { camera, changes, printStudy } from "../fixtures/score/printStudy.ts";
import { preprocessScorePhoto } from "../../src/lib/score/photoPreprocessing.ts";
import { buildPhotoDraft } from "../../src/lib/score/photoDraft.ts";
import { validateScoreDocument } from "../../src/lib/score/validation.ts";
import { cropSize } from "../../src/lib/score/rectification.ts";
import { OpenSheetMusicDisplay } from "opensheetmusicdisplay";

export async function renderBridge() {
  const xml = await (await fetch("/src/assets/bridge.musicxml")).text();
  const element = document.createElement("div");
  element.style.width = "940px";
  document.body.appendChild(element);
  const score = new OpenSheetMusicDisplay(element, {
    backend: "svg",
    drawTitle: true,
    autoResize: false,
    newSystemFromXML: true,
    drawMeasureNumbers: false,
    drawPartNames: false,
  });
  await score.load(xml);
  score.render();
  const svg = element.querySelector("svg")!;
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth * 2;
  canvas.height = image.naturalHeight * 2;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  element.remove();
  return canvas.toDataURL();
}

const views = {
  clean: null,
  shadow: { shade: .64, noise: 10, quality: .68 },
  left: { degrees: -7, shade: .55, noise: 15 },
  right: { degrees: 12, shade: .25 },
  perspective: { degrees: 4, perspective: .16, tilt: -.12, shade: .39, quality: .75 },
  steep: { degrees: -12, perspective: -.19, tilt: .12, shade: .55, noise: 12 },
  soft: { size: .54, shade: .45, quality: .68, noise: 8, blur: .45 },
  tiny: { size: .41, shade: .65, noise: 13, blur: .6, quality: .55, degrees: -3 },
  blurred: { size: .74, blur: 2.1, quality: .5 },
};

export async function photoCases() {
  const bridge = ["D", "G/B", "Em7", "A7", "Bbm", "F7", "F7", "Cmaj7", "Gm7", "D/F#", "Am", "C"]
    .map((s) => [s]);
  const suffixes = [["Bm7"], ["Bb7"], ["D7/F#"], ["Fm/Ab"], ...changes.slice(4)];
  const pages = [
    { name: "Bridge", src: await renderBridge(), truth: bridge, staves: 3 },
    { name: "Harbour", src: printStudy(), truth: changes, staves: 4 },
    { name: "Paired", src: printStudy({ grand: true }), truth: changes, staves: 8 },
    {
      name: "Double bars",
      src: printStudy({ boundaries: true, labels: suffixes }),
      truth: suffixes,
      staves: 4,
    },
    {
      name: "Lyrics only",
      src: printStudy({ empty: true, lyrics: true }),
      truth: changes.map(() => []),
      staves: 4,
    },
    {
      name: "Directions",
      src: printStudy({
        labels: [
          "word",
          "Doll",
          "Alto",
          "to",
          "Bass",
          "Da",
          "Capo",
          "Cres.",
          "Coda",
          "Foo",
          "12",
          "1.",
          "33",
          "8va",
          "6/8",
          "N.C.",
        ].map((s) => [s]),
      }),
      truth: changes.map(() => []),
      staves: 4,
    },
  ];
  const stats = [];
  for (const page of pages) {
    for (const [view, pose] of Object.entries(views)) {
      if (!page.truth[0].length && pose) continue;
      if (page.truth === suffixes && pose && view !== "perspective") continue;
      const src = pose ? await camera(page.src, pose) : page.src;
      const bitmap = await createImageBitmap(await (await fetch(src)).blob());
      const scan = await preprocessScorePhoto(bitmap);
      bitmap.close();
      const doc = buildPhotoDraft(scan, page.name);
      if (!validateScoreDocument(doc).valid) throw new Error("Unsaveable draft for " + page.name);
      const layout = scan.staves.length === page.staves &&
        scan.systems.length === page.truth.length / 4 &&
        doc.measures.length === page.truth.length &&
        doc.measures.every((bar, i) =>
          bar.systemIndex === Math.floor(i / 4) && !!bar.sourceBox &&
          cropSize(bar.sourceBox).width > 40
        );
      const total = page.truth.flat().length;
      let correct = 0, falseReads = 0, missedBars = 0, unflagged = 0;
      const review = new Set(doc.issues.map((i) => i.measureId).filter(Boolean));
      for (const [index, bar] of doc.measures.entries()) {
        const remaining = layout ? [...page.truth[index]] : [];
        // A whole-page warning and an unmarked gap in a playable line have
        // different consequences. Check the actual per-bar review queue.
        if (bar.harmonies.length < remaining.length) {
          missedBars++;
          if (!review.has(bar.id)) unflagged++;
        }
        for (const candidate of bar.harmonies) {
          const i = remaining.indexOf(candidate.raw);
          if (i < 0) falseReads++;
          else {
            correct++;
            remaining.splice(0, i + 1);
          }
        }
      }
      stats.push({
        page: page.name,
        view,
        layout,
        warning: scan.usedFallback || !!scan.caution,
        correct,
        total,
        missed: total - correct,
        falseReads,
        missedBars,
        unflagged,
        review: review.size,
        ms: scan.processingTimeMs,
      });
    }
  }
  return stats;
}
