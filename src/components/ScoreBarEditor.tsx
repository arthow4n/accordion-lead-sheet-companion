import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { PitchStep, ScoreDocument, SpelledPitch } from "../types/score.ts";
import { noteNeedsCheck, replaceBarChords } from "../lib/score/photoDraft.ts";
import { scorePitchLabel } from "../lib/score/labels.ts";
import { validateScoreDocument } from "../lib/score/validation.ts";
import { BarEditor, barInputError, chordText } from "./BarEditor.tsx";
import { ScoreNotation } from "./ScoreNotation.tsx";
import { PhotoCrop } from "./PhotoSource.tsx";

export function ScoreBarEditor({ score, index, image, onClose, onApply, notesOnly }: {
  score: ScoreDocument;
  index: number;
  image?: HTMLImageElement;
  onClose: () => void;
  onApply: (next: ScoreDocument) => Promise<void>;
  notesOnly?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const measure = score.measures[index];
  const [chords, setChords] = useState(chordText(measure));
  const [notes, setNotes] = useState(measure.melody);
  const [selected, setSelected] = useState(
    Math.max(0, measure.melody.findIndex(noteNeedsCheck)),
  );
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const el = dialog.current;
    el?.showModal?.();
    return () => el?.close?.();
  }, []);
  const note = notes[selected];
  const pitch = note?.pitch;
  const amend = (updated: SpelledPitch | undefined) =>
    setNotes(
      notes.map((n, i) =>
        i === selected
          ? { ...n, pitch: updated, rest: !updated, needsReview: undefined, confidence: 1 }
          : n
      ),
    );
  const save = async () => {
    if (working || barInputError(chords)) return;
    const updated = notesOnly ? score : replaceBarChords(score, measure.id, chords);
    const draft: ScoreDocument = {
      ...updated,
      measures: updated.measures.map((m, i) => i === index ? { ...m, melody: notes } : m),
      issues: updated.issues.filter((i) =>
        i.measureId !== measure.id || i.code !== "low_melody_confidence" ||
        notes.some(noteNeedsCheck)
      ),
    };
    const result = validateScoreDocument(draft);
    if (!result.valid) {
      setError(result.issues[0]?.message || "Check this bar.");
      return;
    }
    setWorking(true);
    try {
      await onApply(draft);
      onClose();
    } catch {
      setError("Could not save this correction. The original is unchanged.");
      setWorking(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="music-dialog m-auto w-full max-h-[94dvh] rounded-2xl bg-zinc-950 text-zinc-100 border border-zinc-700 backdrop:bg-black/80"
    >
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Edit bar {index + 1}</h2>
          <button
            type="button"
            className="tool-square"
            onClick={onClose}
            aria-label="Close bar editor"
          >
            <X size={20} />
          </button>
        </div>
        {score.source.kind === "musicxml" && <ScoreNotation score={score} index={index} />}
        <p className="text-sm text-zinc-400">
          Edit as written. The original notation stays unchanged.
        </p>
        {notesOnly
          ? image && measure.sourceBox && (
            <PhotoCrop
              image={image}
              box={measure.sourceBox}
              label={"Printed notes in bar " + (index + 1)}
            />
          )
          : (
            <BarEditor
              score={score}
              index={index}
              value={chords}
              image={image}
              onChange={setChords}
              onConfirm={save}
              label="Save"
            />
          )}
        {note && (
          <details
            className="space-y-2 border-t border-zinc-800"
            open={notesOnly || measure.melody.some(noteNeedsCheck) || undefined}
          >
            <summary className="font-semibold cursor-pointer py-3">
              Edit melody · {notes.length} events
            </summary>
            <div className="flex flex-wrap gap-1">
              {notes.map((n, i) => (
                <button
                  type="button"
                  key={n.id}
                  aria-pressed={i === selected}
                  className={"tool-square px-2 " +
                    (i === selected ? "border-amber-300 text-amber-200" : "")}
                  onClick={() => setSelected(i)}
                >
                  {n.pitch ? scorePitchLabel(n.pitch, "auto") : "Rest"}
                  {noteNeedsCheck(n) ? "?" : ""}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {(["C", "D", "E", "F", "G", "A", "B"] as PitchStep[]).map((step) => (
                <button
                  type="button"
                  key={step}
                  aria-label={"Pitch " + step}
                  aria-pressed={pitch?.step === step}
                  className={"tool-square " + (pitch?.step === step ? "text-amber-200" : "")}
                  onClick={() =>
                    amend({ step, alter: pitch?.alter ?? 0, octave: pitch?.octave ?? 4 })}
                >
                  {step}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {[-1, 0, 1].map((alter, i) => (
                <button
                  type="button"
                  key={alter}
                  disabled={!pitch}
                  onClick={() => pitch && amend({ ...pitch, alter })}
                  aria-label={["Flat", "Natural", "Sharp"][i]}
                  aria-pressed={pitch?.alter === alter}
                  className={"tool-square text-xl " +
                    (pitch?.alter === alter ? "text-amber-200" : "")}
                >
                  {["♭", "♮", "♯"][i]}
                </button>
              ))}
              <button
                type="button"
                className="tool-square"
                aria-label="Octave down"
                disabled={!pitch || pitch.octave <= 0}
                onClick={() => pitch && amend({ ...pitch, octave: pitch.octave - 1 })}
              >
                −8
              </button>
              <button
                type="button"
                className="tool-square"
                aria-label="Octave up"
                disabled={!pitch || pitch.octave >= 9}
                onClick={() => pitch && amend({ ...pitch, octave: pitch.octave + 1 })}
              >
                +8
              </button>
              <button
                type="button"
                className="tool-button"
                disabled={!pitch}
                onClick={() => amend(undefined)}
              >
                Rest
              </button>
            </div>
            {notes.filter(noteNeedsCheck).length > 1 && (
              <button
                type="button"
                className="tool-button w-full"
                onClick={() =>
                  setNotes(notes.map((n) => ({ ...n, needsReview: undefined, confidence: 1 })))}
              >
                I checked all notes in this bar
              </button>
            )}
            {noteNeedsCheck(note) && (
              <button
                type="button"
                className="tool-button w-full"
                onClick={() => amend(note.pitch)}
              >
                Confirm this {note.rest ? "rest" : "note"}
              </button>
            )}
            <button
              type="button"
              className="main-action w-full"
              disabled={working || !!barInputError(chords)}
              onClick={save}
            >
              Save bar
            </button>
          </details>
        )}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </div>
    </dialog>
  );
}
