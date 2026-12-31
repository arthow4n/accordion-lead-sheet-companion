import { Check, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import type { ScoreDocument, ScoreMeasure } from "../types/score.ts";
import { parseBarChords } from "../lib/score/photoDraft.ts";
import { PhotoCrop } from "./PhotoSource.tsx";

export const chordText = (m: ScoreMeasure) => m.harmonies.map((h) => h.raw).join(" ");
export function barInputError(value: string, fullPage = false) {
  if (!fullPage && /[|\n]/.test(value)) return "One bar here. Separate changes with spaces.";
  const { chords, invalid } = parseBarChords(value);
  if (invalid.length) return "Check " + invalid.join(", ") + ". Separate chords with spaces.";
  if (chords.length > 32) return "Use at most 32 changes in a bar.";
  return "";
}

export function BarEditor(
  {
    score,
    index,
    value,
    image,
    onChange,
    onPasteBars,
    onSelect,
    onConfirm,
    label = "Confirm",
    showImage = true,
    notes,
  }: {
    score: ScoreDocument;
    index: number;
    value: string;
    image?: HTMLImageElement;
    onChange: (value: string) => void;
    onPasteBars?: (text: string) => void;
    onSelect?: (index: number) => void;
    onConfirm: () => void;
    label?: string;
    showImage?: boolean;
    notes?: React.ReactNode;
  },
) {
  const m = score.measures[index], total = score.measures.length;
  if (!m) return null;
  const error = barInputError(value);
  const issues = score.issues.filter((i) => i.measureId === m.id);
  return (
    <div className="space-y-2.5">
      {onSelect && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="tool-square"
            aria-label="Previous printed bar"
            disabled={!!error || index === 0}
            onClick={() => onSelect(index - 1)}
          >
            <ChevronLeft size={22} />
          </button>
          <span className="font-semibold tabular-nums">
            Bar {index + 1} <span className="text-zinc-400 font-normal">of {total}</span>
          </span>
          <button
            type="button"
            className="tool-square"
            aria-label="Next printed bar"
            disabled={!!error || index + 1 === total}
            onClick={() => onSelect(index + 1)}
          >
            <ChevronRight size={22} />
          </button>
        </div>
      )}
      {showImage && image && m.sourceBox && (
        <PhotoCrop image={image} box={m.sourceBox} label={"Printed bar " + (index + 1)} />
      )}
      {issues.map((issue, i) => (
        <div key={i} className="flex items-start gap-2 text-sm text-amber-200">
          <CircleAlert size={17} className="mt-0.5 shrink-0" />
          <span>{issue.message}</span>
        </div>
      ))}
      {notes}
      <label className="block text-sm font-medium text-zinc-300" htmlFor="edit-bar">
        Chords in bar {index + 1}
      </label>
      <div className="flex gap-2">
        <input
          id="edit-bar"
          className="music-field flex-1 text-lg font-mono"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text/plain");
            if (onPasteBars && /[|\n]/.test(text.trim())) {
              e.preventDefault();
              onPasteBars(text);
            }
          }}
          placeholder="No change"
          aria-invalid={!!error}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !error && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onConfirm();
            }
          }}
        />
        <button className="tool-button" type="button" disabled={!!error} onClick={onConfirm}>
          <Check size={17} />
          {label}
        </button>
      </div>
      {error
        ? <p className="text-sm text-red-300 break-words" role="alert">{error}</p>
        : (
          <p className="text-xs leading-relaxed text-zinc-400">
            Space between chords. Blank for no change.
          </p>
        )}
    </div>
  );
}
