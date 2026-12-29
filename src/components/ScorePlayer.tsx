import { noteNeedsCheck } from "../lib/score/photoDraft.ts";
import { useMemo, useState } from "react";
import { CircleAlert, Repeat2, Undo2 } from "lucide-react";
import type { CbaMelodyPathStep, ChordDetail, NoteSpelling, ViewMode } from "../types/index.ts";
import type { ScoreDocument } from "../types/score.ts";
import type { EnrichedHarmonyEvent } from "../lib/score/harmony.ts";
import { scoreKeyLabel } from "../lib/score/labels.ts";
import { getPhraseLoopRange, isPacedPhoto } from "../hooks/useScorePlayback.ts";
import { activeNoteIndex, type BarVisit, PlayingBar, type ScoreView } from "./PlayingBar.tsx";
import { ScoreBarEditor } from "./ScoreBarEditor.tsx";
import { ScoreNotation } from "./ScoreNotation.tsx";
import { useSourcePhoto } from "./PhotoSource.tsx";
import { ScoreReviewQueue } from "./ScoreReviewQueue.tsx";
import { type CbaMelodyAssistanceDensity, CbaMelodyMiniMap } from "./CbaMelodyMiniMap.tsx";

interface ScorePlayerProps {
  score: ScoreDocument;
  visits: BarVisit[];
  index: number;
  offset: number;
  progress: number;
  playing: boolean;
  countIn: number;
  looping: boolean;
  blocked: boolean;
  mode: ViewMode;
  spell: NoteSpelling;
  transpose: number;
  harmonies: Map<number, EnrichedHarmonyEvent[]>;
  paths: Map<number, CbaMelodyPathStep[]>;
  onSelectChord?: (chord: ChordDetail | string) => void;
  onUpdate?: (doc: ScoreDocument) => Promise<void>;
  onNext?: () => void;
  onPrevious?: () => void;
  onLoop?: () => void;
  onSeek?: (index: number) => void;
  onPause?: () => void;
  onRelink?: (file: File) => Promise<void>;
}

export function ScorePlayer(
  {
    score,
    visits,
    index,
    offset,
    progress,
    playing,
    countIn,
    looping,
    blocked,
    mode,
    spell,
    transpose,
    harmonies,
    paths,
    onSelectChord,
    onUpdate,
    onNext,
    onPrevious,
    onLoop,
    onSeek,
    onPause,
    onRelink,
  }: ScorePlayerProps,
) {
  const [view, setView] = useState<ScoreView>("learn");
  const [density, setDensity] = useState<CbaMelodyAssistanceDensity>("path");
  const [edit, setEdit] = useState<number>();
  const [page, setPage] = useState(false);
  const [linked, setLinked] = useState<File>();
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<ScoreDocument>();
  const [showMap, setShowMap] = useState(false);
  const source = score.source;
  const { image, missing } = useSourcePhoto(
    linked ?? (source.kind === "photo" ? source.assetId : undefined),
  );
  const paced = useMemo(() => isPacedPhoto(score), [score]);
  const issues = useMemo(() => new Set(score.issues.map((i) => i.measureId).filter(Boolean)), [
    score.issues,
  ]);
  const sequence = useMemo(() => visits.map((v) => v.measure), [visits]);
  const current = visits[index];
  const loop = looping ? getPhraseLoopRange(sequence, index) : null;
  const next = loop && index === loop.end ? loop.start : index + 1;
  const treble = mode === "cba" || mode === "dual";
  const activeSteps = paths.get(index) ?? [];
  const active = current ? activeNoteIndex(current.measure, offset) : -1;
  const singlePage = source.kind === "photo" && score.measures.length === 1 &&
    !score.measures[0].melody.length && !score.measures[0].harmonies.length;
  const review = () => {
    const start = visits.findIndex((v, i) => i >= index && issues.has(v.measure.id));
    const jump = start < 0 ? visits.findIndex((v) => issues.has(v.measure.id)) : start;
    if (jump < 0) return;
    onPause?.();
    onSeek?.(jump);
    setEdit(visits[jump].measure.writtenIndex);
  };
  const change = async (doc: ScoreDocument) => {
    if (!onUpdate) return;
    await onUpdate(doc);
    setUndo(score);
  };
  const go = (i: number) => {
    onPause?.();
    onSeek?.(i);
    setView("learn");
    window.scrollTo(0, 0);
  };
  const playingView = playing && view === "preview" ? "perform" : view;
  const key = scoreKeyLabel(current?.measure.key ?? score.key, spell, transpose);
  const tempo = score.tempoMap[0];
  const renderBar = (i: number, upcoming: boolean) => {
    const visit = visits[i];
    if (!visit) return null;
    // Do not carry a symbol through an unresolved image or an explicit no-chord.
    let previous: EnrichedHarmonyEvent | undefined;
    for (let j = i - 1; j >= 0; j--) {
      if (issues.has(visits[j].measure.id)) break;
      previous = harmonies.get(j)?.at(-1);
      if (previous || score.source.kind === "photo") break;
    }
    return (
      <PlayingBar
        score={score}
        visit={visit}
        image={image}
        next={upcoming}
        issues={issues.has(visit.measure.id)}
        review={issues.size > 0 && (
          <button type="button" className="tray-link text-amber-200" onClick={review}>
            <CircleAlert size={16} />
            {issues.size} to check
          </button>
        )}
        harmonies={harmonies.get(i) ?? []}
        steps={paths.get(i) ?? []}
        offset={upcoming ? 0 : offset}
        transposition={transpose}
        density={density}
        spelling={spell}
        mode={mode}
        view={playingView}
        onSelect={onSelectChord}
        countIn={countIn}
        prior={previous}
        onEdit={() => {
          onPause?.();
          setEdit(visit.measure.writtenIndex);
        }}
        onAdvance={() => {
          if (next <= index) onSeek?.(next);
          else onNext?.();
        }}
      />
    );
  };

  return (
    <section aria-label="Score reader" className="space-y-2.5">
      {blocked
        ? (
          <div className="rounded-xl border border-amber-900 p-3 text-sm text-amber-200">
            <strong>Check the source-only preview</strong>
            <p>
              Generated melody and accordion guidance is hidden until the score has consistent
              timing.
            </p>
            {score.issues.filter((i) => i.blocksGuidance).slice(0, 3).map((i, n) => (
              <p key={n}>{i.message}</p>
            ))}
            <ScoreNotation score={score} index={0} />
          </div>
        )
        : singlePage
        ? <p className="text-sm text-zinc-300">Original page · use pinch zoom to read the print.</p>
        : current && (
          <>
            <div
              className="relative h-1 rounded-full overflow-hidden bg-zinc-800"
              aria-label="Score position"
            >
              <div
                className="h-full bg-amber-300"
                style={{ width: ((index + progress) / visits.length) * 100 + "%" }}
              />
            </div>
            {playingView !== "preview" && (
              <div className="playing-pair grid gap-2 min-[640px]:grid-cols-2 items-start">
                {renderBar(index, false)}
                {renderBar(next, true)}
              </div>
            )}
            {playingView === "preview" && (
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5" aria-label="Jump to bar">
                {visits.map(({ measure, ref }, i) => (
                  <button
                    type="button"
                    className={"tool-button flex-col gap-0.5 py-2 px-1 " +
                      (i === index ? "border-amber-300 text-amber-200" : "")}
                    key={ref.performanceIndex}
                    onClick={() => go(i)}
                  >
                    <span className="text-xs">
                      Bar {measure.printedNumber ?? measure.writtenIndex + 1}
                      {ref.visit > 1 && " · " + ref.visit}
                      {issues.has(measure.id) && " ?"}
                    </span>
                    <span className="max-w-full truncate">
                      {harmonies.get(i)?.map((h) =>
                        h.detail?.soundingChord.raw ?? h.raw
                      ).join(
                        " ",
                      ) || "—"}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-sm text-zinc-300">
              <button
                type="button"
                className="tool-button tabular-nums"
                aria-label="Find a bar"
                onClick={() => {
                  onPause?.();
                  setView(view === "preview" ? "learn" : "preview");
                  window.scrollTo(0, 0);
                }}
              >
                {index + 1} / {visits.length}
              </button>
              <button
                type="button"
                className={"tool-button " + (looping ? "text-emerald-300 border-emerald-500" : "")}
                onClick={onLoop}
                aria-pressed={looping}
              >
                <Repeat2 size={17} />
                {looping ? "Loop on" : "Loop phrase"}
              </button>
            </div>
            {undo && onUpdate && (
              <button
                className="tray-link mr-5"
                type="button"
                onClick={async () => {
                  try {
                    await onUpdate(undo);
                    setUndo(undefined);
                  } catch {
                    setError("Could not undo this edit.");
                  }
                }}
              >
                <Undo2 size={16} /> Undo bar edit
              </button>
            )}
            {treble && playingView === "learn" && activeSteps.length > 0 && (
              <>
                <button
                  className="tray-link"
                  type="button"
                  onClick={() => setShowMap(!showMap)}
                  aria-expanded={showMap}
                >
                  {showMap ? "Hide" : "Show"} right-hand map
                </button>
                {showMap && activeSteps[active] && !activeSteps[active].rest &&
                  !current.measure.melody.some(noteNeedsCheck) &&
                  (
                    <CbaMelodyMiniMap
                      path={activeSteps}
                      activeEventId={activeSteps[active]?.eventId}
                      density={density}
                    />
                  )}
                <p className="text-xs text-zinc-400">
                  C-system · R1 is the outer row. Fingers 1–5 run from thumb to little finger.
                </p>
              </>
            )}
            {treble && current.measure.melody.length > 0 && !activeSteps.length && (
              <p className="text-sm text-amber-200">
                {current.measure.melody.some(noteNeedsCheck)
                  ? "Check the marked notes to see the right-hand guide for this bar."
                  : "No complete right-hand path fits the selected rows. Check the printed notes."}
              </p>
            )}
            <div
              className="flex gap-1 rounded-xl bg-zinc-900 p-1"
              role="group"
              aria-label="Score view"
            >
              {(["preview", "learn", "perform"] as ScoreView[]).map((option) => (
                <button
                  type="button"
                  key={option}
                  className={"min-h-[44px] flex-1 text-sm font-medium cursor-pointer rounded-lg " +
                    (playingView === option ? "bg-zinc-700 text-white" : "text-zinc-400")}
                  aria-pressed={playingView === option}
                  onClick={() => {
                    if (option === "preview") onPause?.();
                    setView(option);
                    window.scrollTo(0, 0);
                  }}
                >
                  {option[0].toUpperCase() + option.slice(1)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-zinc-400">
              {key && <span>Key {key}</span>}
              {paced ? <span>Set seconds per bar or turn with a pedal.</span> : (
                <>
                  <span>
                    {tempo?.source === "explicit" ? "Tempo " : "Practice · Tempo "}
                    {tempo?.bpm ?? 90} BPM
                  </span>
                  <span>Count-in on start</span>
                </>
              )}
              {!!transpose && (
                <span className="text-amber-200">Print as written · buttons transposed</span>
              )}
              {score.source.kind === "photo" && !paced && (
                <span>Estimated notes and rhythm. Check the print.</span>
              )}
            </div>
            {treble && (
              <label className="block text-sm text-zinc-300">
                Right-hand help
                <select
                  className="music-field mt-1"
                  aria-label="Right-hand melody help density"
                  value={density}
                  onChange={(e) => setDensity(e.target.value as CbaMelodyAssistanceDensity)}
                >
                  <option value="path">Row + finger</option>
                  <option value="fingers">Finger</option>
                  <option value="note_names">Row + note names</option>
                  <option value="notation">Notes only</option>
                </select>
              </label>
            )}
            {!onSeek && (
              <div className="flex gap-2">
                <button
                  className="tool-button"
                  type="button"
                  aria-label="Previous measure"
                  onClick={onPrevious}
                  disabled={!onPrevious || index === 0}
                >
                  Previous
                </button>
                <button
                  className="tool-button"
                  type="button"
                  aria-label="Next measure"
                  onClick={onNext}
                  disabled={!onNext || index >= visits.length - 1}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      {image && (
        <>
          {!singlePage && !blocked && (
            <button
              className="tray-link"
              type="button"
              aria-expanded={page}
              onClick={() => setPage(!page)}
            >
              {page ? "Hide full page" : "View full page"}
            </button>
          )}
          {(page || singlePage || blocked) && (
            <img className="block w-full rounded-lg" src={image.src} alt="Original score page" />
          )}
        </>
      )}
      {source.kind === "photo" && (missing || !source.assetId) && (
        <div className="rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-300">
          <p>Original photo is unavailable. Reattach the same page to see the printed bars.</p>
          {onRelink && (
            <label className="tray-link cursor-pointer">
              {source.persistence === "opted_in" ? "Relink saved photo" : "Relink for this session"}
              <input
                hidden
                type="file"
                accept="image/*"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  try {
                    await onRelink(file);
                    setLinked(file);
                    setError("");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not relink photo.");
                  }
                }}
              />
            </label>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {onUpdate && score.issues.length > 0 && (
        <ScoreReviewQueue
          document={score}
          onUpdateDocument={change}
          onInspect={blocked ? undefined : (id) => {
            const i = visits.findIndex((v) => v.measure.id === id);
            if (i < 0) return;
            onPause?.();
            onSeek?.(i);
            setEdit(visits[i].measure.writtenIndex);
          }}
        />
      )}
      {edit !== undefined && onUpdate && (
        <ScoreBarEditor
          score={score}
          index={edit}
          image={image}
          onApply={change}
          onClose={() => {
            setEdit(undefined);
            setView("learn");
            window.scrollTo(0, 0);
          }}
        />
      )}
    </section>
  );
}
