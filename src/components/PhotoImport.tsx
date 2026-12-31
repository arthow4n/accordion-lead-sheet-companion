import { useEffect, useRef, useState } from "react";
import { ChevronRight, Loader2, Music2, ScanLine } from "lucide-react";
import type { LeadSheetSong } from "../types/index.ts";
import type {
  MelodyEvent,
  ScoreDocument,
  ScorePhotoLayout,
  ScorePhotoPreprocessingResult,
} from "../types/score.ts";
import { areOmrModelsReady } from "../lib/score/omrClient.ts";
import {
  buildPhotoDraft,
  melodyCaution,
  replaceBarChords,
  reviewSmallPrint,
} from "../lib/score/photoDraft.ts";
import { chordSheetText, scoreSong } from "../lib/score/scoreSong.ts";
import { validateScoreDocument } from "../lib/score/validation.ts";
import {
  deleteScoreAsset,
  registerEphemeralScoreAsset,
  saveScoreAsset,
} from "../lib/storage/songbook.ts";
import { BarEditor, barInputError, chordText } from "./BarEditor.tsx";
import { PhotoEdits, type PhotoTool } from "./PhotoEdits.tsx";
import {
  applySymbolLabels,
  editPhotoBoundary,
  matchingSymbols,
  replaceBarList,
} from "../lib/score/photoEdits.ts";
import { PhotoMatches } from "./PhotoMatches.tsx";
import { PhotoRhythm } from "./PhotoRhythm.tsx";
import { PhotoNotes } from "./PhotoNotes.tsx";
import { useSourcePhoto } from "./PhotoSource.tsx";
import { GuidedPhotoPreview } from "./GuidedPhotoPreview.tsx";
import { OmrDownloadModal } from "./OmrDownloadModal.tsx";
import { OnlineOptions } from "./ImportExtras.tsx";

interface PhotoImportProps {
  file: File;
  onSave: (song: LeadSheetSong) => void | Promise<void>;
  onRetake: () => void;
  onText: (text: string, title: string) => void;
  onLookupChord?: (chord: string) => void;
  onPreview?: (song: LeadSheetSong) => void;
}

const problem = (err: unknown) =>
  err instanceof Error ? err.message : "Could not read the selected page.";
function pendingBars(score: ScoreDocument) {
  const ids = new Set(score.issues.map((i) => i.measureId));
  return score.measures.flatMap((m, i) => ids.has(m.id) ? [i] : []);
}

export function PhotoImport(
  { file, onSave, onRetake, onText, onLookupChord, onPreview }: PhotoImportProps,
) {
  const [scan, setScan] = useState<ScorePhotoPreprocessingResult>();
  const [doc, setDoc] = useState<ScoreDocument>();
  const [busy, setBusy] = useState("Reading printed chords…");
  const [error, setError] = useState("");
  const [download, setDownload] = useState(false);
  const [reading, setReading] = useState<ScoreDocument>();
  const [original, setOriginal] = useState<ScoreDocument>();
  const [inspect, setInspect] = useState(false);
  const [title, setTitle] = useState(() => file.name.replace(/\.[^.]+$/, "") || "Score photo");
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState<string | null>(null);
  const [keep, setKeep] = useState(false);
  const [saving, setSaving] = useState(false);
  const [overview, setOverview] = useState(false);
  const [tool, setTool] = useState<PhotoTool>();
  const [matching, setMatching] = useState(false);
  const [noteEdits, setNoteEdits] = useState(new Map<string, MelodyEvent>());
  const [paste, setPaste] = useState("");
  const [undo, setUndo] = useState<
    {
      scan: ScorePhotoPreprocessingResult;
      doc: ScoreDocument;
      index: number;
      noteEdits?: Map<string, MelodyEvent>;
    }
  >();
  const controller = useRef<AbortController | null>(null);
  const { image } = useSourcePhoto(file);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    void (async () => {
      try {
        const { readPrintedPage } = await import("../lib/score/readPhoto.ts");
        const result = await readPrintedPage(file, request.signal);
        if (request.signal.aborted) return;
        const draft = buildPhotoDraft(result, title);
        setScan(result);
        setDoc(draft);
        setIndex(pendingBars(draft)[0] ?? 0);
      } catch (err) {
        if (!request.signal.aborted) setError(problem(err) + " Try a JPEG or PNG of one page.");
      } finally {
        if (!request.signal.aborted) setBusy("");
      }
    })();
    return () => {
      request.abort();
      controller.current?.abort();
    };
  }, [file]);

  const cancel = () => {
    controller.current?.abort();
    setBusy("");
    setDownload(false);
  };
  if (!scan || !doc) {
    return (
      <div className="tray-body space-y-4">
        {busy && (
          <div role="status" className="flex items-center gap-2 text-sm">
            <Loader2 className="animate-spin" size={18} />
            {busy}
          </div>
        )}
        {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
        {image && (
          <img
            className="block max-h-[50dvh] w-full rounded-lg object-contain"
            src={image.src}
            alt="Selected score page"
          />
        )}
        <p className="text-sm text-zinc-400">
          Local processing. For a clearer reading, fill the frame with one page and avoid glare.
        </p>
        <button type="button" className="tool-button w-full" onClick={onRetake}>
          Choose another photo
        </button>
        {!busy && <OnlineOptions file={file} onText={onText} onLookupChord={onLookupChord} />}
      </div>
    );
  }

  const sourceOnly = scan.usedFallback || !!scan.caution;
  const canCheckLayout = (scan.caution === "small-print" || scan.caution === "bar-count") &&
    !scan.usedFallback &&
    scan.layout.measures.length > 1;
  const input = value ?? chordText(doc.measures[index]);
  const invalid = !!barInputError(input, sourceOnly);
  const draft = value === null || invalid
    ? doc
    : replaceBarChords(doc, doc.measures[index].id, value);
  const checks = pendingBars(doc);
  const groups = sourceOnly ? [] : matchingSymbols(scan, draft);
  const count = draft.measures.reduce((n, m) => n + m.harmonies.length, 0);
  const notes = draft.measures.reduce((n, m) => n + m.melody.length, 0);
  const needsPhoto = !count && !notes;
  const caution = reading && melodyCaution(scan, reading);
  const previewOnly = needsPhoto && !keep;
  const select = (next: number, confirmed = false) => {
    if (invalid) return;
    if (confirmed || value !== null) setUndo(undefined);
    const updated = confirmed ? replaceBarChords(doc, doc.measures[index].id, input) : draft;
    setDoc(updated);
    setValue(null);
    setIndex(next);
    const grid = panel.current?.querySelector("[aria-label='All printed bars']");
    const button = grid?.children[next] as HTMLElement | undefined;
    if (grid && button) {
      const area = grid.getBoundingClientRect();
      const bounds = button.getBoundingClientRect();
      if (bounds.top < area.top) grid.scrollTop += bounds.top - area.top;
      if (bounds.bottom > area.bottom) grid.scrollTop += bounds.bottom - area.bottom;
    }
    if (panel.current && panel.current.scrollTop > 80) panel.current.scrollTop = 0;
  };
  const confirm = () =>
    select(
      checks.find((i) => i > index) ?? checks.find((i) => i !== index) ??
        Math.min(index + 1, doc.measures.length - 1),
      true,
    );
  const reviewBoxes = (choice?: number) => {
    if (!canCheckLayout || input.trim()) return;
    const checked = reviewSmallPrint(scan);
    const updated = buildPhotoDraft(checked, title);
    setScan(checked);
    setDoc(updated);
    setIndex(choice ?? pendingBars(updated)[0] ?? 0);
    setValue(null);
    panel.current?.scrollTo(0, 0);
  };
  const adjust = (layout: ScorePhotoLayout) => {
    setUndo(undefined);
    const measures = draft.measures.map((m, i) => ({ ...m, sourceBox: layout.measures[i].box }));
    setScan({ ...scan, layout });
    setDoc({ ...draft, photoLayout: layout, measures });
    setValue(null);
  };
  const updateReading = (model?: ScoreDocument, show = false) => {
    const updated = buildPhotoDraft(scan, title, model, draft, show, noteEdits);
    setUndo(undefined);
    setDoc(updated);
    setReading(model);
    setValue(null);
    setInspect(show);
    setIndex(pendingBars(updated)[0] ?? 0);
    panel.current?.scrollTo(0, 0);
  };
  const checkNotes = (notes: MelodyEvent[]) => {
    if (!notes.length || invalid) return;
    const changes = new Map(noteEdits);
    for (const note of notes) changes.set(note.id, note);
    const updated = buildPhotoDraft(scan, title, reading, draft, inspect, changes);
    setUndo({ scan, doc: draft, index, noteEdits });
    setNoteEdits(changes);
    setDoc(updated);
    setValue(null);
  };
  const melody = async () => {
    if (original) return updateReading(original);
    setDownload(false);
    setError("");
    setBusy("Preparing melody reader…");
    const request = new AbortController();
    controller.current = request;
    try {
      const cached = await areOmrModelsReady();
      if (request.signal.aborted) return;
      if (!cached) {
        setDownload(true);
        return;
      }
      const { addPhotoMelody } = await import("../lib/score/readPhoto.ts");
      const model = await addPhotoMelody(file, scan, request.signal, setBusy);
      if (request.signal.aborted) return;
      setOriginal(model);
      updateReading(model);
    } catch (err) {
      if (!request.signal.aborted) {
        setError(problem(err) + " The printed draft is still available.");
      }
    } finally {
      if (!request.signal.aborted) setBusy("");
    }
  };
  const save = async () => {
    if (saving || invalid) return;
    setSaving(true);
    setError("");
    const song = scoreSong(draft, title.trim() || "Score photo");
    const assetId = "asset_" + song.id;
    try {
      if (!validateScoreDocument(draft).valid) {
        throw new Error("Check this page before saving. Its timing could not be verified.");
      }
      if (keep) await saveScoreAsset(assetId, file);
      else registerEphemeralScoreAsset(assetId, file);
      song.score = {
        ...song.score!,
        source: { kind: "photo", assetId, persistence: keep ? "opted_in" : "ephemeral" },
      };
      if (previewOnly && onPreview) onPreview(song);
      else await onSave(song);
    } catch (err) {
      await deleteScoreAsset(assetId).catch(() => {});
      setError(problem(err));
    } finally {
      setSaving(false);
    }
  };
  const openTool = (next: PhotoTool, initial = "") => {
    setPaste(initial);
    setOverview(false);
    setTool(next);
  };
  if (matching && image && groups.length) {
    return (
      <PhotoMatches
        image={image}
        groups={groups}
        score={draft}
        onCancel={() => setMatching(false)}
        onFinish={(edits) => {
          const next = applySymbolLabels(scan, draft, edits);
          const revised = buildPhotoDraft(next, title, reading, draft, inspect, noteEdits);
          setUndo({ scan, doc: draft, index });
          setScan(next);
          setDoc(revised);
          setIndex(pendingBars(revised)[0] ?? index);
          setValue(null);
          setMatching(false);
        }}
      />
    );
  }
  if (tool) {
    const finish = (revised: ScoreDocument, layout: ScorePhotoPreprocessingResult) => {
      setUndo({ scan, doc: draft, index });
      setDoc(revised);
      setValue(null);
      setScan(layout);
      setTool(undefined);
    };
    return (
      <div className="tray-body">
        <PhotoEdits
          tool={tool}
          score={draft}
          index={index}
          image={image}
          initial={paste}
          onCancel={() => setTool(undefined)}
          onList={(text) => finish(replaceBarList(draft, index, text), scan)}
          onBoundary={(action) => {
            const next = editPhotoBoundary(scan, draft, index, action);
            finish(buildPhotoDraft(next, title, reading, draft, inspect, noteEdits), next);
          }}
        />
      </div>
    );
  }
  return (
    <>
      <div className="tray-body space-y-3" ref={panel}>
        {sourceOnly
          ? (
            <>
              <p role="status" className="text-amber-200 font-semibold">
                {scan.caution ? "The page may be incomplete." : "No clear staff lines found."}
              </p>
              <p className="text-sm text-zinc-300">
                {scan.caution === "bar-count"
                  ? "Two readings found different barlines. Compare the outlines with the print before using these bars."
                  : canCheckLayout
                  ? "Small print. Check that the boxes cover every bar, or retake a closer photo."
                  : "Try a closer, sharper photo. You can also play from this page or enter the changes below."}
              </p>
              {canCheckLayout && (
                <button
                  className="tool-button w-full"
                  type="button"
                  disabled={!!input.trim()}
                  onClick={() => reviewBoxes()}
                >
                  Review {scan.layout.measures.length} detected bars
                </button>
              )}
              <GuidedPhotoPreview
                file={file}
                layout={canCheckLayout ? scan.layout : draft.photoLayout}
                image={image}
                showMeasureBoxes={canCheckLayout && !input.trim()}
                onSelect={reviewBoxes}
              />
              <button className="tool-button w-full" onClick={onRetake}>
                Retake or choose another
              </button>
              <label className="block text-sm">
                Chords from left to right
                <textarea
                  className="music-field mt-1 font-mono"
                  autoCapitalize="off"
                  spellCheck={false}
                  rows={2}
                  value={input}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="Enter only what you see"
                />
              </label>
              {invalid && (
                <p role="alert" className="text-sm text-red-300">{barInputError(input, true)}</p>
              )}
            </>
          )
          : (
            <>
              {reading && original && (
                <PhotoRhythm
                  model={original}
                  active={reading}
                  image={image}
                  first={draft.measures[0]?.sourceBox}
                  caution={caution}
                  inspect={inspect}
                  disabled={invalid || !!busy || saving}
                  onChange={updateReading}
                />
              )}
              <div className="flex justify-between items-center gap-2 text-sm">
                <span className="font-medium tabular-nums">
                  {doc.measures.length} bars · {count}{" "}
                  chords{notes > 0 ? " · " + notes + " notes" : ""}
                </span>
                <span className={checks.length ? "text-amber-200" : "text-zinc-400"}>
                  {checks.length ? checks.length + " to check" : "Local draft"}
                </span>
              </div>
              <fieldset className="min-w-0" disabled={!!busy || saving}>
                {image && groups.length > 0 && (
                  <button
                    type="button"
                    className="tool-button w-full mb-2 text-amber-200"
                    onClick={() => setMatching(true)}
                    disabled={invalid}
                  >
                    <ScanLine size={17} />
                    Check matching symbols · {groups.length}{" "}
                    {groups.length === 1 ? "group" : "groups"}
                  </button>
                )}
                <BarEditor
                  score={doc}
                  notes={!invalid && (
                    <PhotoNotes score={draft} index={index} image={image} onCheck={checkNotes} />
                  )}
                  index={index}
                  value={input}
                  image={image}
                  onChange={(v) => {
                    setUndo(undefined);
                    setValue(v);
                  }}
                  onPasteBars={(text) => openTool("names", text)}
                  onSelect={select}
                  onConfirm={confirm}
                  label={checks.length > 1
                    ? "Next check"
                    : doc.measures[index].melody.length
                    ? "Set chords"
                    : "Confirm"}
                />
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    className="tray-link"
                    onClick={() => openTool("names", invalid ? input : "")}
                  >
                    Enter several bars
                  </button>
                  <button
                    type="button"
                    className="tray-link"
                    disabled={invalid}
                    onClick={() => openTool("boxes")}
                  >
                    Fix barlines
                  </button>
                  {undo && (
                    <button
                      type="button"
                      className="tray-link text-amber-200"
                      onClick={() => {
                        setDoc(undo.doc);
                        if (undo.noteEdits) setNoteEdits(undo.noteEdits);
                        setScan(undo.scan);
                        setIndex(undo.index);
                        setValue(null);
                        setUndo(undefined);
                      }}
                    >
                      Undo change
                    </button>
                  )}
                </div>
                <div
                  className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 max-h-[150px] overflow-y-auto"
                  aria-label="All printed bars"
                >
                  {doc.measures.map((bar, i) => {
                    const check = checks.includes(i);
                    const name = chordText(draft.measures[i]);
                    return (
                      <button
                        type="button"
                        key={bar.id}
                        onClick={() => select(i)}
                        disabled={invalid}
                        aria-label={"Bar " + (i + 1) + (name ? ", " + name : "") +
                          (check ? ", check" : "")}
                        aria-current={index === i ? "step" : undefined}
                        className={"min-h-[44px] min-w-[44px] rounded-lg border px-1 text-center " +
                          (index === i
                            ? "border-amber-300 bg-amber-300/10"
                            : check
                            ? "border-amber-300/50"
                            : "border-zinc-800 bg-zinc-900")}
                      >
                        <span
                          className={"block text-xs tabular-nums " +
                            (check ? "text-amber-200" : "text-zinc-400")}
                        >
                          {i + 1}
                          {check ? " ?" : ""}
                        </span>
                        <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-sm font-bold">
                          {name || (check ? "Check" : "—")}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-between items-center gap-2">
                  <button
                    type="button"
                    className="tray-link"
                    disabled={invalid}
                    onClick={() => setOverview(!overview)}
                    aria-expanded={overview}
                  >
                    <ScanLine size={16} />
                    {overview ? "Hide page" : "Check page"}
                  </button>
                  <button className="tray-link" type="button" onClick={onRetake}>Retake</button>
                </div>
                {overview && (
                  <GuidedPhotoPreview
                    file={file}
                    image={image}
                    layout={draft.photoLayout}
                    onLayoutChange={adjust}
                    index={index}
                    onSelect={select}
                  />
                )}
              </fieldset>
              {!busy && !reading && (
                <button
                  className="tool-button w-full"
                  type="button"
                  disabled={invalid}
                  onClick={melody}
                >
                  <Music2 size={17} />
                  {original ? "Review note estimates" : "Read melody & rhythm"}
                  <ChevronRight size={17} />
                </button>
              )}
              <p className="text-xs leading-relaxed text-zinc-400">
                {reading
                  ? "Model estimates. Check the notes, repeats and timing against the printed music."
                  : "Chords are in reading order. Optional melody recognition reads the upper staff on this device."}
              </p>
            </>
          )}
        <label className="block text-sm text-zinc-300">
          Title
          <input
            aria-label="Photo title"
            className="music-field mt-1"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {!busy && (
          <div className="border-t border-zinc-800">
            <button
              type="button"
              className="tray-link disabled:opacity-40"
              disabled={!count || invalid}
              onClick={() => onText(chordSheetText(draft), title)}
            >
              Use chords only
            </button>
            <OnlineOptions file={file} onText={onText} onLookupChord={onLookupChord} />
          </div>
        )}
      </div>
      {error && <p role="alert" className="px-4 py-2 text-sm text-red-300">{error}</p>}
      {!busy && (
        <label className="flex min-h-[48px] gap-3 px-4 bg-zinc-950 border-t border-zinc-800 items-center text-sm text-zinc-200 cursor-pointer">
          <input
            type="checkbox"
            className="w-5 h-5 shrink-0 accent-amber-300"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
          />
          <span>
            Keep the photo on this device<span className="block mt-0.5 text-xs text-zinc-400">
              {keep
                ? "Reopens with the song. Excluded from exports."
                : needsPhoto
                ? "Opens for this session only."
                : "Otherwise only the reading is saved."}
            </span>
          </span>
        </label>
      )}
      <div className="tray-footer">
        {busy
          ? (
            <>
              <p role="status" className="flex flex-1 items-center gap-2 text-sm">
                <Loader2 className="animate-spin" size={18} />
                {busy}
              </p>
              <button type="button" className="tool-button" onClick={cancel}>Stop</button>
            </>
          )
          : (
            <button
              type="button"
              className="main-action w-full"
              disabled={invalid || saving || (!onPreview && previewOnly)}
              onClick={save}
            >
              {saving ? "Opening…" : previewOnly ? "Play photo this session" : "Save & play"}{" "}
              <ChevronRight size={18} />
            </button>
          )}
      </div>
      {download && <OmrDownloadModal isOpen onClose={cancel} onSuccess={melody} />}
    </>
  );
}
