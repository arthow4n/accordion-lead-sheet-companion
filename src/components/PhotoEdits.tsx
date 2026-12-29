import { useRef, useState } from "react";
import type { ScoreDocument } from "../types/score.ts";
import { barAtCaret, type BarBoundary, readBarList } from "../lib/score/photoEdits.ts";
import { cropSize } from "../lib/score/rectification.ts";
import { PhotoCrop } from "./PhotoSource.tsx";

export type PhotoTool = "names" | "boxes";
export function PhotoEdits({ tool, score, index, image, onCancel, onList, onBoundary, initial }: {
  tool: PhotoTool;
  score: ScoreDocument;
  index: number;
  image?: HTMLImageElement;
  initial?: string;
  onCancel: () => void;
  onList: (text: string) => void;
  onBoundary: (action: BarBoundary) => void;
}) {
  const [text, setText] = useState(initial ?? "");
  const [percent, setPercent] = useState(50);
  const input = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const entry = index + barAtCaret(text, caret);
  const currentBox = score.measures[entry]?.sourceBox;
  const fieldHasText = Boolean(
    text.slice(0, caret).split(/[|\n]/).at(-1)?.trim() ||
      text.slice(caret).split(/[|\n]/)[0].trim(),
  );
  const insert = (value: string) => {
    const field = input.current;
    if (!field) return;
    const start = field.selectionStart;
    const newText = text.slice(0, start) + value + text.slice(field.selectionEnd);
    setText(newText);
    setCaret(start + value.length);
    field.focus();
    requestAnimationFrame(() =>
      field.setSelectionRange(start + value.length, start + value.length)
    );
  };
  const { values, error } = readBarList(text, index, score.measures.length);
  const m = score.measures[index], next = score.measures[index + 1], box = m.sourceBox;
  const join = next && m.systemIndex === next.systemIndex;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <strong>
          {tool === "names" ? "Enter several bars" : "Fix barlines"} · bar {index + 1}
        </strong>
        <button type="button" className="tray-link" onClick={onCancel}>Cancel</button>
      </div>
      {tool === "names"
        ? (
          <>
            <label className="text-sm block text-zinc-300" htmlFor="edit-range">
              Start at bar{" "}
              {index + 1}. Separate bars with | or a new line. A dash means no new chord.
            </label>
            {currentBox && image && (
              <div>
                <p className="text-sm text-sky-200">Bar {entry + 1}</p>
                <PhotoCrop
                  image={image}
                  box={currentBox}
                  label={"Entry bar " + (entry + 1)}
                  className="block rounded-lg w-full max-h-28 object-contain bg-white"
                />
              </div>
            )}
            <textarea
              ref={input}
              className="music-field font-mono"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Am D7 | G | - | C/E"
              id="edit-range"
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setCaret(e.target.selectionStart);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            />
            <div className="flex gap-2">
              <button
                type="button"
                className="tool-button flex-1"
                disabled={!fieldHasText || entry + 1 >= score.measures.length}
                onClick={() => insert(" | ")}
              >
                Barline |
              </button>
              <button
                type="button"
                className="tool-button flex-1"
                disabled={fieldHasText || !currentBox}
                onClick={() => insert("-")}
              >
                No change −
              </button>
            </div>
            {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
            <button
              type="button"
              className="main-action w-full"
              disabled={!!error || !values.length}
              onClick={() => onList(text)}
            >
              {values.length > 1 && !error
                ? "Apply to bars " + (index + 1) + "–" + (index + values.length)
                : "Apply changes"}
            </button>
          </>
        )
        : box && (
          <>
            <p className="text-sm text-zinc-300">
              Move the line to a missing barline. Join with the next bar to remove a false division.
            </p>
            {image && (
              <div className="relative">
                <PhotoCrop
                  image={image}
                  box={box}
                  label="Bar to divide"
                  className="block rounded-lg w-full bg-white"
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-red-600"
                  style={{ left: percent + "%" }}
                />
              </div>
            )}
            <input
              type="range"
              min={10}
              max={90}
              step={1}
              value={percent}
              aria-label="Split position"
              className="w-full min-h-[44px] accent-amber-300"
              onChange={(e) => setPercent(Number(e.target.value))}
            />
            <div className="grid gap-2 grid-cols-2">
              <button
                type="button"
                className="main-action"
                disabled={cropSize(box).width * Math.min(percent, 100 - percent) < 1000}
                onClick={() => onBoundary({ kind: "split", fraction: percent / 100 })}
              >
                Split here
              </button>
              <button
                type="button"
                className="tool-button"
                disabled={!join}
                onClick={() => onBoundary({ kind: "join" })}
              >
                Join next
              </button>
            </div>
            {m.chordsConfirmed && m.harmonies.length > 0 && (
              <p className="text-sm text-amber-200">
                Typed changes stay with the first half after a split. Check their placement.
              </p>
            )}
            {image && join && next.sourceBox && (
              <>
                <p className="text-sm text-zinc-300">Next · bar {index + 2}</p>
                <PhotoCrop image={image} box={next.sourceBox} label="Bar to join" />
              </>
            )}
          </>
        )}
    </div>
  );
}
