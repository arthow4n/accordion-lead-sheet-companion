import { useState } from "react";
import { Pencil } from "lucide-react";
import type { MelodyEvent, ScoreDocument } from "../types/score.ts";
import { scorePitchLabel } from "../lib/score/labels.ts";
import { noteNeedsCheck } from "../lib/score/photoDraft.ts";
import { ScoreBarEditor } from "./ScoreBarEditor.tsx";

const name = (note: MelodyEvent) => note.pitch ? scorePitchLabel(note.pitch, "auto") : "Rest";

export function PhotoNotes({ score, index, image, onCheck }: {
  score: ScoreDocument;
  index: number;
  image?: HTMLImageElement;
  onCheck: (notes: MelodyEvent[]) => void;
}) {
  const [edit, setEdit] = useState(false);
  const notes = score.measures[index].melody;
  const pending = notes.filter(noteNeedsCheck);
  if (!notes.length) return null;
  return (
    <div className="flex items-center flex-wrap gap-1.5">
      <button
        type="button"
        className="tool-button flex-wrap flex-auto"
        aria-label={"Edit melody in bar " + (index + 1)}
        onClick={() => setEdit(true)}
      >
        {notes.map((note) => (
          <span key={note.id} className={noteNeedsCheck(note) ? "text-amber-200" : ""}>
            {name(note)}
            {noteNeedsCheck(note) ? "?" : ""}
          </span>
        ))}
        <Pencil size={15} />
      </button>
      {pending.length === 1 && (
        <button
          type="button"
          className="tool-button"
          onClick={() => onCheck(pending)}
        >
          Confirm {name(pending[0])}
        </button>
      )}
      {edit && (
        <ScoreBarEditor
          score={score}
          index={index}
          image={image}
          notesOnly
          onClose={() => setEdit(false)}
          onApply={async (changed) =>
            onCheck(changed.measures[index].melody.filter((note, i) => notes[i] !== note))}
        />
      )}
    </div>
  );
}
