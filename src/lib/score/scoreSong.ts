import type { LeadSheetSong } from "../../types/index.ts";
import type { ScoreDocument } from "../../types/score.ts";

export function scoreSong(doc: ScoreDocument, title: string): LeadSheetSong {
  const now = Date.now();
  return {
    id: doc.source.kind + "_" + now + "_" + Math.random().toString(36).slice(2, 9),
    title,
    capoFret: 0,
    lines: [],
    score: { ...doc, title },
    createdAt: now,
    updatedAt: now,
    rawText: doc.source.kind === "musicxml" ? doc.source.sanitizedXml : "",
  };
}

/** A distinct text-chart export. The structured editor always edits the score. */
export function chordSheetText(doc: ScoreDocument) {
  const rows: string[] = [];
  let index: number | undefined;
  for (const bar of doc.measures) {
    const row = bar.systemIndex ?? Math.floor(bar.writtenIndex / 4);
    if (row !== index) {
      rows.push("");
      index = row;
    }
    // A question mark keeps an uncertain label visible as text. It cannot
    // turn into an unqualified chord button during the chart conversion.
    const names = bar.harmonies.map((h) => (h.needsReview ? "[?" : "[") + h.raw + "]").join(" ");
    rows[rows.length - 1] += names + " | ";
  }
  return rows.map((line) => line.trim()).join("\n");
}
