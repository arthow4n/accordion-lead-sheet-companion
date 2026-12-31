import { useRef, useState } from "react";
import { Check, Square } from "lucide-react";
import type { PhotoSymbol, ScoreDocument } from "../types/score.ts";
import { parseBarChords } from "../lib/score/photoDraft.ts";
import { PhotoCrop } from "./PhotoSource.tsx";

interface PhotoMatchesProps {
  groups: PhotoSymbol[][];
  image: HTMLImageElement;
  score: ScoreDocument;
  onFinish: (changes: ReadonlyMap<PhotoSymbol, string>) => void;
  onCancel: () => void;
}

/** One explicit decision per group, with every occurrence visible.
 * The player's reading is scoped to the selected ink on this page. */
export function PhotoMatches({ groups, score, image, onFinish, onCancel }: PhotoMatchesProps) {
  const [page, setPage] = useState(0);
  const [changes, setChanges] = useState(new Map<PhotoSymbol, string>());
  const [excluded, setExcluded] = useState(new Set<PhotoSymbol>());
  const [input, setInput] = useState<string>();
  const [focus, setFocus] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const marks = groups[page];
  const selected = marks.filter((m) => !excluded.has(m));
  const consensus = selected[0]?.raw;
  const text = input ??
    (consensus && selected.every((mark) => mark.raw === consensus) ? consensus : "");
  const parsed = parseBarChords(text);
  const chord = !parsed.invalid.length && parsed.chords.length === 1 ? parsed.chords[0] : "";
  const bar = marks[focus].index;
  const box = score.measures[bar].sourceBox;
  const advance = (replacement?: string) => {
    const updated = new Map(changes);
    if (replacement !== undefined) {
      for (const mark of selected) updated.set(mark, replacement);
    }
    if (page + 1 === groups.length) {
      if (updated.size) onFinish(updated);
      else onCancel();
      return;
    }
    setChanges(updated);
    setPage(page + 1);
    setInput(undefined);
    setExcluded(new Set());
    setFocus(0);
    panel.current?.scrollTo(0, 0);
  };
  return (
    <div ref={panel} className="tray-body space-y-3">
      <div className="flex items-center justify-between gap-2">
        <strong aria-live="polite">Match {page + 1} of {groups.length}</strong>
        <button type="button" className="tray-link min-w-12" onClick={onCancel}>Cancel all</button>
      </div>
      <p className="text-sm text-zinc-300">
        Compare each symbol. Tap any different one to leave it for individual review. If ignoring
        marks leaves a bar empty, check the full bar next.
      </p>
      <div className="grid grid-cols-4 gap-1.5" aria-label="Matching symbols">
        {marks.map((mark, i) => {
          const included = !excluded.has(mark);
          return (
            <button
              key={i}
              type="button"
              aria-pressed={included}
              aria-label={"Include symbol " + (i + 1) + " in bar " + (mark.index + 1)}
              className={"min-w-0 rounded-lg border p-1 text-xs font-semibold cursor-pointer " +
                (included
                  ? "bg-amber-300/10 border-amber-300 text-amber-200"
                  : "border-zinc-600 text-zinc-400")}
              onClick={() => {
                const changed = new Set(excluded);
                if (included) changed.add(mark);
                else changed.delete(mark);
                setExcluded(changed);
                setFocus(i);
              }}
            >
              <PhotoCrop
                image={image}
                box={mark.box}
                label={"Symbol in bar " + (mark.index + 1)}
                className="w-full h-11 object-contain rounded bg-white p-1"
              />
              <span className="flex items-center justify-center gap-1 mt-1">
                {included ? <Check size={14} /> : <Square size={12} />}Bar {mark.index + 1}
              </span>
            </button>
          );
        })}
      </div>
      {box && (
        <div>
          <p className="text-xs mb-1 text-zinc-400">Bar {bar + 1}</p>
          <PhotoCrop
            image={image}
            box={box}
            label={"Source bar " + (bar + 1)}
            className="w-full max-h-24 bg-white rounded-lg object-contain"
          />
        </div>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (chord && selected.length) advance(chord);
        }}
      >
        <label className="text-sm block font-medium" htmlFor="match-label">
          Chord for selected symbols
        </label>
        <input
          className="music-field font-mono"
          id="match-label"
          value={text}
          placeholder="One chord, e.g. Am7"
          onChange={(event) => setInput(event.currentTarget.value)}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={32}
        />
        {text && !chord && (
          <p role="alert" className="text-sm text-amber-200">Enter one chord name.</p>
        )}
        <button type="submit" disabled={!chord || !selected.length} className="main-action w-full">
          {chord ? "Use " + chord + " for " + selected.length + " selected" : "Apply chord"}
        </button>
      </form>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="tray-link"
          disabled={!selected.length}
          onClick={() => advance("")}
        >
          Ignore selected marks
        </button>
        <button type="button" className="tool-button" onClick={() => advance()}>Skip</button>
      </div>
    </div>
  );
}
