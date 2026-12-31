import { noteNeedsCheck } from "../lib/score/photoDraft.ts";
import { CircleAlert, Pencil } from "lucide-react";
import type { CbaMelodyPathStep, ChordDetail, NoteSpelling, ViewMode } from "../types/index.ts";
import type { PerformanceMeasureRef, ScoreDocument, ScoreMeasure } from "../types/score.ts";
import type { EnrichedHarmonyEvent } from "../lib/score/harmony.ts";
import { rationalToNumber } from "../lib/score/rational.ts";
import { scorePitchLabel } from "../lib/score/labels.ts";
import { formatStradellaTransition } from "../lib/stradella/transitions.ts";
import { leftHandAction } from "../lib/stradella/action.ts";
import { respellParsedChord } from "../lib/capo/enharmonics.ts";
import { PhotoCrop } from "./PhotoSource.tsx";
import { ScoreNotation } from "./ScoreNotation.tsx";
import type { CbaMelodyAssistanceDensity } from "./CbaMelodyMiniMap.tsx";

export type BarVisit = { ref: PerformanceMeasureRef; measure: ScoreMeasure };
export type ScoreView = "preview" | "learn" | "perform";
interface PlayingBarProps {
  score: ScoreDocument;
  visit: BarVisit;
  image?: HTMLImageElement;
  next?: boolean;
  issues: boolean;
  harmonies: EnrichedHarmonyEvent[];
  steps: CbaMelodyPathStep[];
  offset: number;
  transposition: number;
  density: CbaMelodyAssistanceDensity;
  spelling: NoteSpelling;
  mode: ViewMode;
  view: ScoreView;
  onSelect?: (chord: ChordDetail | string) => void;
  onEdit?: () => void;
  onAdvance?: () => void;
  countIn?: number;
  review?: React.ReactNode;
  prior?: EnrichedHarmonyEvent;
}

function eventAt(events: { offset: { numerator: number; denominator: number } }[], offset: number) {
  return events.findLastIndex((e) => rationalToNumber(e.offset) <= offset);
}
export function activeNoteIndex(measure: ScoreMeasure, offset: number) {
  const i = eventAt(measure.melody, offset);
  const event = measure.melody[i];
  return event && offset < rationalToNumber(event.offset) + rationalToNumber(event.duration)
    ? i
    : -1;
}

function HarmonyCue({ event, active, compact, multiple, melody, mode, spelling, onSelect, beat }: {
  event: EnrichedHarmonyEvent;
  active: boolean;
  compact: boolean;
  multiple: boolean;
  melody: boolean;
  mode: ViewMode;
  spelling: NoteSpelling;
  onSelect?: PlayingBarProps["onSelect"];
  beat?: number;
}) {
  const detail = event.detail;
  if (!detail) return <span className="text-sm text-amber-200">{event.raw} · check</span>;
  const lhs = leftHandAction(detail, spelling);
  const chord =
    respellParsedChord(mode === "guitar" ? detail.originalChord : detail.soundingChord, spelling)
      .raw;
  const move = formatStradellaTransition(event.stradellaTransition);
  const showLeft = mode === "stradella" || mode === "dual";
  const direction = showLeft && move && move !== "0" && (
    <span className="ml-1 text-sm font-bold text-sky-300 tabular-nums">{move}</span>
  );
  return (
    <button
      type="button"
      aria-label={"Show buttons for " + chord}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(detail);
      }}
      aria-current={active ? "step" : undefined}
      className={"min-w-[44px] min-h-[44px] max-w-full items-center rounded-lg text-left cursor-pointer hover:bg-white/5 " +
        (multiple
          ? "grid grid-cols-[fit-content(52%)_1fr] gap-x-1 [overflow-wrap:anywhere] "
          : "inline-flex gap-2 ") +
        (active ? "text-amber-200" : "text-zinc-100")}
    >
      <span className="flex flex-col">
        {beat !== undefined && <span className="text-[11px] text-zinc-400">Beat {beat}</span>}
        <strong className={compact ? "text-xl" : "text-3xl tracking-tight"}>{chord}</strong>
      </span>
      {showLeft && (
        <span
          className={"font-medium leading-tight text-zinc-100 " +
            (multiple ? "text-[13px] min-[900px]:text-base" : "text-base")}
        >
          <span className={lhs.counter ? "text-amber-200" : "text-zinc-200"}>{lhs.bass}</span>
          {multiple && direction}
          {lhs.button && (
            <span className="block text-sky-200">
              {lhs.substitute ? "Alt. " : "+ "}
              {lhs.button}
            </span>
          )}
        </span>
      )}
      {!multiple && direction}
      {!melody && (mode === "cba" || mode === "dual") && (
        <span
          className={"flex flex-col text-sm text-emerald-200 " +
            (multiple && showLeft ? "col-span-2" : "")}
        >
          <span>{detail.cba.notes.join(" ")}</span>
          {!compact && <span className="text-zinc-300">{detail.cba.fingeringPattern}</span>}
        </span>
      )}
    </button>
  );
}

export function PlayingBar(
  {
    score,
    visit: { ref, measure },
    image,
    next = false,
    issues,
    harmonies,
    steps,
    offset,
    transposition,
    density,
    spelling,
    mode,
    view,
    onSelect,
    onEdit,
    onAdvance,
    countIn,
    review,
    prior,
  }: PlayingBarProps,
) {
  const number = measure.printedNumber ?? measure.writtenIndex + 1;
  const compact = next || harmonies.length > 1;
  const current = measure.untimedChords ? -1 : eventAt(harmonies, offset);
  const note = activeNoteIndex(measure, offset);
  const treble = (mode === "cba" || mode === "dual") && density !== "notation";
  const detailed = !next && view === "learn";
  const showNotes = measure.melody.length > 0 &&
    (!next || !image && score.source.kind !== "musicxml");
  const sourceClass = next ? "next-notation" : "now-notation";
  return (
    <article
      data-score-performance-index={ref.performanceIndex}
      aria-current={next ? undefined : "step"}
      className={"playing-bar min-w-0 overflow-hidden rounded-2xl border px-3 pb-2 " +
        (next ? "border-zinc-800 bg-zinc-950" : "border-zinc-700 bg-zinc-900/80")}
    >
      <div className="flex min-h-[44px] items-center justify-between gap-1 flex-wrap">
        <div className="flex flex-col">
          <span
            className={"inline-flex items-center gap-1.5 text-sm font-semibold " +
              (next ? "text-sky-200" : "text-zinc-200")}
          >
            {next ? "Next · " : ""}Measure {number}
            {ref.visit > 1 && " · pass " + ref.visit}
            {measure.time && (
              <span className="text-xs font-normal text-zinc-400">
                {measure.time.beats}/{measure.time.beatType}
              </span>
            )}
          </span>
          {showNotes && !next && score.source.kind === "photo" && (
            <span className="text-xs text-amber-200">Estimated notes</span>
          )}
        </div>
        {!next && !countIn && review}
        {!next && !!countIn
          ? <span role="status" className="text-2xl font-bold text-amber-200">In {countIn}</span>
          : next
          ? (
            <button
              type="button"
              className="tray-link min-w-[44px]"
              aria-label="Advance to next bar"
              onClick={onAdvance}
            >
              {issues && <CircleAlert size={16} className="text-amber-300" />}Next →
            </button>
          )
          : (
            <button
              type="button"
              onClick={onEdit}
              aria-label={"Edit measure " + number}
              className={"min-h-[44px] min-w-[44px] flex items-center justify-end gap-1.5 cursor-pointer text-sm font-semibold " +
                (issues ? "text-amber-200" : "text-zinc-300")}
            >
              {issues ? <CircleAlert size={16} /> : <Pencil size={15} />}
              {issues ? "Check" : "Edit"}
            </button>
          )}
      </div>
      {image && (measure.sourceBox || score.photoLayout?.measures[measure.writtenIndex]) && (
        <PhotoCrop
          image={image}
          box={measure.sourceBox ?? score.photoLayout!.measures[measure.writtenIndex].box}
          label={"Printed bar " + number}
          className={"score-paper " + sourceClass}
        />
      )}
      {score.source.kind === "musicxml" && (
        <ScoreNotation
          score={score}
          index={measure.writtenIndex}
          className={"score-paper " + sourceClass}
        />
      )}
      <div
        className={"min-h-[44px] items-center py-1 " +
          (harmonies.length > 1
            ? "grid gap-1 " + (harmonies.length === 2 ? "grid-cols-2" : "grid-cols-3")
            : "flex flex-wrap justify-start gap-x-4 gap-y-1")}
        aria-label="Measure harmony"
      >
        {harmonies.map((h, i) => (
          <HarmonyCue
            key={h.id}
            event={h}
            mode={mode}
            spelling={spelling}
            active={!next && (current === i || measure.untimedChords === true)}
            compact={compact}
            multiple={harmonies.length > 1}
            melody={measure.melody.length > 0}
            onSelect={onSelect}
            beat={harmonies.length > 1 && !measure.untimedChords
              ? Number(
                (1 + rationalToNumber(h.offset) * (measure.time?.beatType ?? 4) / 4).toFixed(2),
              )
              : undefined}
          />
        ))}
        {!harmonies.length && (issues
          ? <span className="text-sm text-amber-200">Check the print</span>
          : prior?.detail
          ? (
            <span className="text-sm text-zinc-300">
              {score.source.kind === "photo" ? "Previous" : "Continue"} ·{" "}
              {prior.detail.soundingChord.raw}
            </span>
          )
          : <span className="text-sm text-zinc-400">No chord symbol</span>)}
      </div>
      {showNotes && (
        <div className="flex flex-wrap gap-1 pb-1" aria-label="Measure melody">
          {measure.melody.map((event, i) => {
            const pitch = event.pitch ? scorePitchLabel(event.pitch, spelling, transposition) : "–";
            const step = steps[i];
            const doubtful = noteNeedsCheck(event);
            const active = !next && i === note;
            const label = event.rest ? "Rest" : pitch;
            return (
              <span
                key={event.id}
                title={"Beat " + (1 + rationalToNumber(event.offset)) + " · " + label}
                aria-current={active ? "step" : undefined}
                data-event={event.id}
                className={"min-w-10 flex-1 text-center rounded-lg border px-1 py-1 font-mono leading-tight " +
                  (active
                    ? "border-amber-200 bg-amber-200 text-zinc-950"
                    : doubtful
                    ? "border-amber-500 text-amber-200"
                    : "border-zinc-700 bg-zinc-950 text-zinc-200")}
              >
                <span className="text-base font-bold">{label}{doubtful ? "?" : ""}</span>
                {treble && detailed && step?.location && !doubtful && (
                  <span className="block text-xs">
                    {density === "path"
                      ? "R" + step.location.row + " · " + step.finger
                      : density === "fingers"
                      ? "Finger " + step.finger
                      : "R" + step.location.row}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      )}
    </article>
  );
}
