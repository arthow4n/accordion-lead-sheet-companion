import type { PhotoSymbol } from "../../types/score.ts";
import type { PrintedMark } from "./printChords.ts";
import { printDistance } from "./printTemplates.ts";

/** Estimate the position of a line of changes in staff spaces. Several
 * independent reads have to agree before using this to separate headers
 * and the previous line's lyrics from the player's review queue. */
function chordLine(marks: PrintedMark[]) {
  const reads = marks.filter((m) => m.raw);
  const strong = reads.filter((m) => m.best < .125);
  const anchors = new Set(strong.map((m) => m.index)).size >= 3 ? strong : reads;
  if (new Set(anchors.map((m) => m.index)).size < 3) return;
  const sorted = anchors.map((m) => m.baseline).sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)];
  if (sorted.filter((v) => Math.abs(v - middle) <= .58).length >= sorted.length * .75) {
    return middle;
  }
}

/** Appearance is local to one sheet. Link whole symbols only, keeping
 * conflicting spellings apart and limiting the diameter of a group so
 * a chain of smudges cannot link two different chords. */
function matchGroups(marks: PrintedMark[]) {
  const groups: PrintedMark[][] = [];
  // Start with the best legible examples. A blurred first occurrence
  // should not force two separate groups for the same printed type.
  const ordered = [...marks].sort((a, b) => (a.raw ? a.best : 1) - (b.raw ? b.best : 1));
  for (const m of ordered) {
    let distance = 1;
    let found: PrintedMark[] | undefined;
    for (const group of groups) {
      let closest = 1;
      const similar = group.every((other) => {
        if (m.raw && other.raw && m.raw !== other.raw) return false;
        if (m.letter && other.letter && m.letter !== other.letter) return false;
        if (m.direction && other.direction && m.direction !== other.direction) return false;
        if (
          Math.abs(m.baseline - other.baseline) > .6 ||
          Math.abs(Math.log(m.height / other.height)) > .24
        ) return false;
        // Distinct small suffixes are easy to miss on long labels. For
        // compact shapes, allow more print variation if both readings
        // agree, or both are blank and have to be entered by hand.
        const long = Math.max(m.sample.ratio, other.sample.ratio) > 2;
        const d = printDistance(m.sample, other.sample);
        closest = Math.min(closest, d);
        return d < (long ? .1 : m.raw && other.raw ? .19 : .15);
      });
      const limit = m.sample.ratio > 2 ? .066 : m.raw === group[0].raw ? .145 : .105;
      if (similar && closest < limit && closest < distance) {
        distance = closest;
        found = group;
      }
    }
    if (found) found.push(m);
    else groups.push([m]);
  }
  return groups;
}

export function readPageSymbols(marks: PrintedMark[]): PhotoSymbol[] {
  const baseline = chordLine(marks);
  const active = marks.map((m) =>
    baseline !== undefined && m.raw && m.review && Math.abs(m.baseline - baseline) > 1.45
      ? { ...m, raw: undefined, letter: undefined }
      : m
  ).filter((m) => {
    if (m.raw) return true;
    const offset = baseline === undefined ? Infinity : Math.abs(m.baseline - baseline);
    // Worn letters, numbers and dynamic marks can look alike. Restore
    // a check on the chord line, never turn a direction into a chord.
    if (m.direction) return offset < .5 && m.direction.length === 1;
    return baseline === undefined || offset < 1.45 || (!m.atEdge && m.best < .17);
  });
  const result = new Map<PrintedMark, PhotoSymbol>();
  for (const [index, cluster] of matchGroups(active).entries()) {
    const group = cluster.length > 1 ? index + 1 : undefined;
    const clear = cluster.filter((m) => m.raw?.length === 1 && m.best < .125);
    const reference = new Set(clear.map((m) => m.index)).size >= 2 ? clear[0]?.raw : undefined;
    for (const m of cluster) {
      // Two legible copies corroborate a borderline one-letter reading.
      // Never complete a suffix or infer a symbol from its neighbours.
      const supported = !m.direction && reference && m.letter === reference &&
        clear.some((peer) => printDistance(peer.sample, m.sample) < .08);
      const raw = m.raw ?? (supported ? m.letter : undefined);
      result.set(m, { index: m.index, box: m.box, raw, review: m.review || !m.raw, group });
    }
  }
  return active.map((m) => result.get(m)!);
}
