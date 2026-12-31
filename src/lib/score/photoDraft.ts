import type {
  HarmonyEvent,
  MelodyEvent,
  ScoreDocument,
  ScoreIssue,
  ScoreMeasure,
  ScorePhotoPreprocessingResult,
} from "../../types/score.ts";
import { normalizeChordLookupCandidates } from "../lookup/lookupParser.ts";
import { RATIONAL_ZERO } from "./rational.ts";
import { validateScoreDocument } from "./validation.ts";
import { createInitialPhotoLayout } from "./photoGuidance.ts";

function normalized(raw: string) {
  return normalizeChordLookupCandidates([raw]).chords[0];
}

export function noteNeedsCheck(event: MelodyEvent) {
  return !!event.needsReview || (event.confidence ?? 1) < .85;
}

/** Optical accidentals outside the reported signature deserve a glance,
 * including a possible cancellation. Keep the read pitch exactly as is. */
function checkAccidental(event: MelodyEvent, fifths = 0) {
  if (!event.pitch || event.rest) return false;
  const order = fifths > 0 ? "FCGDAEB" : "BEADGCF";
  const expected = order.slice(0, Math.abs(fifths)).includes(event.pitch.step)
    ? Math.sign(fifths)
    : 0;
  return event.pitch.alter !== expected;
}

/** Decoder scores apply to individual cells. A confidently mistaken key can
 * affect the whole page. A real modulation is possible, so offer inspection
 * without ever choosing the most frequent key or inserting accidentals. */
export function melodyCaution(scan: ScorePhotoPreprocessingResult, model: ScoreDocument) {
  const keys = new Set(model.measures.flatMap((m) => m.key ? [m.key.fifths] : []));
  if (keys.size > 1) return "The reader found different key signatures across the page.";
  if (scan.staves.some((staff) => staff.lineSpacing < 7.5)) {
    return "The print is too small to trust individual pitches.";
  }
  const blocked = new Set(model.issues.filter((i) => i.blocksGuidance).map((i) => i.measureId));
  const unclear = model.measures.filter((m) => blocked.has(m.id)).length;
  if (model.measures.length >= 4 && unclear * 2 >= model.measures.length) {
    return "The rhythm failed checks in " + unclear + " of " + model.measures.length + " bars.";
  }
  return "";
}

/** After the player checks small print or disputed boundaries, keep the
 * crops available. No chord reading from that page is auto-confirmed. */
export function reviewSmallPrint(
  scan: ScorePhotoPreprocessingResult,
): ScorePhotoPreprocessingResult {
  if (
    scan.usedFallback || (scan.caution !== "small-print" && scan.caution !== "bar-count") ||
    scan.layout.measures.length < 2
  ) {
    return scan;
  }
  return {
    ...scan,
    caution: undefined,
    symbols: scan.symbols?.map((mark) => ({ ...mark, review: true })),
  };
}

/** A photograph is useful even if very little can be read. The page supplies
 * bar identity, the print pass supplies chord changes, and the optional model
 * can add a melody, rhythm and a second reading of the printed changes. */
export function buildPhotoDraft(
  scan: ScorePhotoPreprocessingResult,
  title: string,
  model?: ScoreDocument,
  previous?: ScoreDocument,
  inspectEstimates = false,
  noteEdits?: ReadonlyMap<string, MelodyEvent>,
): ScoreDocument {
  const caution = model && melodyCaution(scan, model);
  if (caution && !inspectEstimates) {
    return buildPhotoDraft(scan, title, undefined, previous);
  }
  const page = scan.layout.page;
  const sourceOnly = scan.usedFallback || !!scan.caution;
  const layout = sourceOnly ? createInitialPhotoLayout(page.width, page.height) : scan.layout;
  const issues: ScoreIssue[] = [];
  const measures: ScoreMeasure[] = [];
  const reported = new Set<number>();
  const modelBars = new Map<number, ScoreMeasure[]>();
  for (const measure of model?.measures ?? []) {
    const index = measure.systemIndex ?? 0;
    const group = modelBars.get(index) ?? [];
    group.push(measure);
    modelBars.set(index, group);
  }
  const systemCounts = new Map<number, number>();
  for (const m of layout.measures) {
    const index = m.systemIndex ?? 0;
    systemCounts.set(index, (systemCounts.get(index) ?? 0) + 1);
  }
  const visits = new Map<number, number>();
  for (const geometry of layout.measures) {
    const { id, writtenIndex, box } = geometry;
    const system = geometry.systemIndex ?? 0;
    const bar = visits.get(system) ?? 0;
    visits.set(system, bar + 1);
    const group = modelBars.get(system);
    const aligned = group?.length === systemCounts.get(system);
    const candidate = aligned ? group?.[bar] : undefined;
    const report = (code: string, message: string, blocksGuidance = false) => {
      issues.push({
        code,
        message,
        severity: "warning",
        measureId: id,
        sourceBox: box,
        blocksGuidance,
      });
    };
    const measure: ScoreMeasure = {
      id,
      writtenIndex,
      systemIndex: system,
      sourceBox: box,
      phraseId: "system-" + system,
      melody: [],
      harmonies: [],
      navigation: [],
      manualHold: true,
      untimedChords: true,
    };
    measures.push(measure);
    if (sourceOnly) continue;
    if (model && !aligned && !reported.has(system)) {
      report(
        "unmatched_system",
        "The note reader found a different number of bars on this line. Follow the print.",
        true,
      );
      reported.add(system);
    }

    const invalid = candidate &&
      model?.issues.some((i) => i.measureId === candidate.id && i.blocksGuidance);
    const unreliable = candidate?.melody.some((e) => (e.confidence ?? 1) < .45);
    if (candidate && (invalid || unreliable)) {
      report("unreadable_rhythm", "Notes or rhythm unclear. Follow the print for this bar.", true);
    } else if (candidate?.melody.length) {
      measure.time = caution ? undefined : candidate.time;
      measure.key = caution ? undefined : candidate.key;
      measure.melody = candidate.melody.map((event, i) => {
        const noteId = id + "-note-" + i;
        // Corrections belong to this crop and this original event only.
        // Rechecking the meter must not overwrite a player's decision.
        const edited = noteEdits?.get(noteId);
        return {
          ...event,
          ...edited && { pitch: edited.pitch, rest: edited.rest, confidence: 1 },
          needsReview: !edited &&
              (caution || event.needsReview || checkAccidental(event, candidate.key?.fifths))
            ? true
            : undefined,
          id: noteId,
          sourceBox: box,
        };
      });
      measure.manualHold = !measure.time;
      if (measure.melody.some(noteNeedsCheck)) {
        report(
          "low_melody_confidence",
          caution
            ? "Verify every pitch and accidental before using the button guide."
            : measure.melody.some((n) => n.needsReview)
            ? "Check the marked accidental or natural against the print."
            : "Check the marked notes against the print.",
        );
      }
      if (!caution && candidate.navigation.length) {
        measure.navigation = candidate.navigation;
        report("ambiguous_navigation", "Check the repeat or ending here.");
      }
    }

    const marks = (scan.symbols ?? []).filter((s) => s.index === writtenIndex);
    const visible: HarmonyEvent[] = [];
    for (const mark of marks) {
      const raw = mark.raw && normalized(mark.raw);
      if (raw) {
        visible.push({
          id: id + "-chord-" + visible.length,
          raw,
          offset: RATIONAL_ZERO,
          sourceBox: mark.box,
          provenance: mark.checked ? "photo-manual" : "photo-omr",
          needsReview: !mark.checked && mark.review || undefined,
        });
      }
    }
    const original = previous?.measures.find((m) => m.id === id);
    const manual = original?.chordsConfirmed;
    const verified = marks.length > 0 && marks.every((mark) => mark.checked);
    const choices = manual ? original.harmonies : visible;
    const changes = candidate?.harmonies ?? [];
    const predicted = caution || invalid || unreliable || changes.some((c) =>
        c.needsReview || (c.confidence ?? 1) < .85
      )
      ? []
      : changes;
    const sameCount = predicted.length === choices.length;
    const agrees = sameCount && predicted.every((c, i) => normalized(c.raw) === choices[i].raw);
    // A group crop may contain only a fermata or direction, hiding a
    // separate chord above it. Rejecting every detected mark in the group
    // cannot confirm that the entire bar has no change.
    if (!manual && verified && !visible.length) {
      report("unreadable_chord", "Check the full bar for a chord near the ignored marks.");
    } else if (!manual && !verified) {
      if (predicted.length && !agrees) {
        const alternative = predicted.map((h) => normalized(h.raw)).filter(Boolean).join(" ");
        report(
          "chord_disagreement",
          alternative && visible.length
            ? "The note reader suggests " + alternative + ". Check the printed chord."
            : "The two readings disagree. Check the printed chord.",
        );
      } else if (marks.filter((s) => !s.checked || s.raw).length !== visible.length) {
        report("unreadable_chord", "A mark above the staff was unclear. Check this bar.");
      } else if (marks.some((s) => s.review) && !(agrees && predicted.length)) {
        report("low_chord_confidence", "Check the printed chord or bass note.");
      }
    }
    measure.chordsConfirmed = manual;
    const timed = agrees && !!measure.melody.length;
    measure.untimedChords = !timed;
    measure.harmonies = choices.map((event, i) => ({
      ...event,
      needsReview: event.provenance !== "photo-manual" && !agrees &&
          (event.needsReview || !!predicted.length) || undefined,
      offset: timed ? predicted[i].offset : RATIONAL_ZERO,
      duration: undefined,
      confidence: manual || event.provenance === "photo-manual" ? 1 : undefined,
    }));
  }
  const allTimed = measures.every((m) => !m.manualHold);
  const draft: ScoreDocument = {
    schemaVersion: 1,
    title,
    source: { kind: "photo", persistence: "ephemeral" },
    time: allTimed ? measures[0].time : undefined,
    key: measures[0]?.key,
    tempoMap: allTimed ? (model?.tempoMap ?? []).filter((t) => t.source === "explicit") : [],
    sections: [],
    measures,
    photoLayout: layout,
    issues,
  };
  if (model && !validateScoreDocument(draft).valid) {
    // The local songbook validates on reload. Never save a model result that
    // will disappear on restart. The independent printed draft stays usable.
    const safe = buildPhotoDraft(scan, title, undefined, previous);
    safe.issues.push({
      code: "unreadable_rhythm",
      message: "Timing was inconsistent. Use the printed bars.",
      severity: "warning",
      blocksGuidance: true,
    });
    return safe;
  }
  return draft;
}

/** Preserve repeated symbols and their order. A blank entry confirms there
 * is no new change in this bar. Never distribute one list across a page. */
export function parseBarChords(text: string) {
  const chords: string[] = [], invalid: string[] = [];
  for (const item of text.split(/[\s,|]+/).filter(Boolean)) {
    const chord = normalized(item);
    if (chord) chords.push(chord);
    else invalid.push(item);
  }
  return { chords, invalid };
}

export const chordIssues = new Set([
  "chord_disagreement",
  "unreadable_chord",
  "low_chord_confidence",
  "unsupported_harmony",
]);

export function replaceBarChords(
  doc: ScoreDocument,
  measureId: string,
  text: string,
): ScoreDocument {
  const { chords, invalid } = parseBarChords(text);
  if (invalid.length || chords.length > 32) return doc;
  const target = doc.measures.find((m) => m.id === measureId);
  if (!target) return doc;
  // Do not guess onset beats after adding or removing a change. If only
  // spellings changed, retain source onsets (including offbeat changes).
  const sameCount = chords.length === target.harmonies.length;
  const updated: ScoreMeasure = {
    ...target,
    chordsConfirmed: true,
    untimedChords: !sameCount || target.untimedChords,
    harmonies: chords.map((raw, i) => {
      const original = sameCount ? target.harmonies[i] : undefined;
      return {
        ...original,
        id: original?.id ?? target.id + "-edit-" + i,
        raw,
        offset: original?.offset ?? RATIONAL_ZERO,
        sourceBox: original?.sourceBox ?? target.sourceBox,
        unsupported: false,
        needsReview: undefined,
        confidence: 1,
        provenance: "photo-manual",
      };
    }),
  };
  return {
    ...doc,
    measures: doc.measures.map((m) => m.id === measureId ? updated : m),
    issues: doc.issues.filter((i) => i.measureId !== measureId || !chordIssues.has(i.code)),
  };
}
