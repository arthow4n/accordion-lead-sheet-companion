import React, { useLayoutEffect, useRef } from "react";
import type {
  AccordionSize,
  NoteSpelling,
  ParsedChord,
  StradellaGroovePattern,
  StradellaGrooveType,
  StradellaVoicing,
} from "../types/index.ts";
import {
  ACCORDION_SIZE_BOUNDS,
  getBassNoteForColumn,
  getCounterBassNoteForColumn,
  isColumnOutOfRange,
} from "../lib/stradella/layout.ts";
import { solveStradellaGroove } from "../lib/stradella/grooves.ts";
import { respellNoteLabel, respellNoteText } from "../lib/capo/enharmonics.ts";

export interface StradellaGridProps {
  stradella?: StradellaVoicing;
  soundingChord?: ParsedChord;
  accordionSize?: AccordionSize;
  grooveType?: StradellaGrooveType;
  groovePattern?: StradellaGroovePattern | null;
  className?: string;
  noteSpelling?: NoteSpelling;
}

export const StradellaGrid: React.FC<StradellaGridProps> = ({
  stradella,
  soundingChord,
  accordionSize = "120-bass",
  grooveType = "boom_chick",
  groovePattern,
  className = "",
  noteSpelling = "auto",
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const activeAnchorRef = useRef<HTMLDivElement>(null);

  const targetCol = stradella?.columnOffset ?? 0;
  const isOutOfRange = stradella?.isOutOfRange ?? isColumnOutOfRange(targetCol, accordionSize);

  // Compute active groove pattern if not provided
  const activeGroove = groovePattern !== undefined
    ? groovePattern
    : solveStradellaGroove(soundingChord, stradella, grooveType, accordionSize);

  // Active buttons tracking
  const activeCols: number[] = [];
  if (typeof stradella?.rootButton?.column === "number") {
    activeCols.push(stradella.rootButton.column);
  }
  if (typeof stradella?.chordButton?.column === "number") {
    activeCols.push(stradella.chordButton.column);
  }
  if (typeof stradella?.columnOffset === "number" && activeCols.length === 0) {
    activeCols.push(stradella.columnOffset);
  }
  if (activeCols.length === 0) {
    activeCols.push(0);
  }

  const centerCol = Math.round(activeCols.reduce((a, b) => a + b, 0) / activeCols.length);

  // Keep the visible fifths window inside the instrument's physical keyboard.
  const { minCol, maxCol } = ACCORDION_SIZE_BOUNDS[accordionSize];
  const startCol = Math.max(minCol, Math.min(centerCol - 7, maxCol - 14));
  const endCol = Math.min(maxCol, startCol + 14);
  const columns: number[] = [];
  for (let c = startCol; c <= endCol; c++) {
    columns.push(c);
  }

  const activeBassLabel = stradella?.primaryBass || soundingChord?.root || "";
  const activeChordLabel = stradella?.chordButton?.label?.toLowerCase() || "";
  const isCounterBassActive = Boolean(stradella?.isCounterBass || activeBassLabel.endsWith("_"));

  // Standard two-bass-row layout: each successive row steps right toward the
  // chord side. A 16px offset at 40px button pitch preserves the physical slant.
  const rows = [
    { key: "counter", rowIndex: 0, xOffset: 0 },
    { key: "bass", rowIndex: 1, xOffset: 16 },
    { key: "major", rowIndex: 2, xOffset: 32 },
    { key: "minor", rowIndex: 3, xOffset: 48 },
    { key: "seventh", rowIndex: 4, xOffset: 64 },
    { key: "dim", rowIndex: 5, xOffset: 80 },
  ];

  // Instant layout jump to centered position before browser paint (no animated glide)
  useLayoutEffect(() => {
    if (activeAnchorRef.current && scrollContainerRef.current) {
      const container = scrollContainerRef.current;
      const activeEl = activeAnchorRef.current;
      const center = () => {
        const containerWidth = container.clientWidth;
        if (!containerWidth) return;
        const activeRect = activeEl.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        container.scrollLeft += activeRect.left - containerRect.left -
          (containerWidth - activeRect.width) / 2;
      };
      center();
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(center);
      observer.observe(container);
      return () => observer.disconnect();
    }
  }, [stradella, targetCol, accordionSize]);

  return (
    <div
      className={`flex flex-col min-w-0 bg-zinc-900 border border-zinc-800 rounded-xl p-3 ${className}`}
    >
      {/* Clean Single-Line Recipe Header without Clutter */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-zinc-800/80 font-mono">
        <span className="text-sm sm:text-base font-bold text-blue-400">
          {respellNoteText(
            stradella?.explanation || `${activeBassLabel} Bass + ${activeChordLabel || "Chord"}`,
            noteSpelling,
          )}
        </span>
      </div>

      {/* Out of Range Warning */}
      {isOutOfRange && (
        <div className="mb-2 px-2.5 py-1 rounded-lg bg-amber-950/80 border border-amber-600/70 text-amber-300 text-xs font-semibold flex items-center justify-between">
          <span>⚠️ Chord column {targetCol} is out of {accordionSize} standard range</span>
          <span className="text-[10px] text-amber-400">Transposition recommended</span>
        </div>
      )}

      {/* Strategy C: Visual Rhythmic Pulse Ribbon */}
      {activeGroove && activeGroove.steps.length > 0 && (
        <div className="order-last mt-2 p-1.5 bg-zinc-950/90 rounded-lg border border-zinc-800 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono">
          <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
            {activeGroove.name} ({activeGroove.timeSignature}):
          </span>
          <div className="flex items-center gap-1 shrink-0 overflow-x-auto">
            {activeGroove.steps.map((step, sIdx) => (
              <div
                key={`pulse-${sIdx}`}
                className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${
                  step.type === "bass"
                    ? "bg-emerald-950 border border-emerald-500/60 text-emerald-300"
                    : step.type === "alt_bass"
                    ? "bg-cyan-950 border border-cyan-500/60 text-cyan-300 ring-1 ring-cyan-400/50"
                    : step.type === "chord"
                    ? "bg-blue-950 border border-blue-500/60 text-blue-300"
                    : "bg-zinc-900 border border-zinc-800 text-zinc-400"
                }`}
                title={`Beat ${step.beat}: ${step.label} (${
                  respellNoteLabel(step.buttonName, noteSpelling)
                })`}
              >
                <span className="opacity-70">{step.beat}:</span>
                <span>{respellNoteLabel(step.buttonName, noteSpelling)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scrollable Stradella Diagonal Button Keyboard instantly centered on active chord */}
      <div
        ref={scrollContainerRef || undefined}
        className="overflow-x-auto pb-1"
        style={{ scrollbarWidth: "thin" }}
      >
        <div className="py-1 space-y-1.5 min-w-max px-4">
          {rows.map((rowInfo) => (
            <div
              key={`strad-row-${rowInfo.key}`}
              data-stradella-row={rowInfo.key}
              className="flex items-center gap-2"
              style={{ marginLeft: `${rowInfo.xOffset}px` }}
            >
              {columns.map((col) => {
                const bassNote = getBassNoteForColumn(col);
                const counterNote = getCounterBassNoteForColumn(col);
                const displayBassNote = respellNoteLabel(bassNote, noteSpelling);
                const displayCounterNote = respellNoteLabel(counterNote, noteSpelling);

                let buttonLabel = "";
                let isCounter = false;
                let isActive = false;

                if (rowInfo.rowIndex === 0) {
                  // Counter-Bass (Capitalized with _ suffix, e.g. E_, B_, F#_)
                  buttonLabel = `${displayCounterNote}_`;
                  isCounter = true;
                  if (
                    stradella?.rootButton
                      ? stradella.rootButton.row === "counter-bass" &&
                        stradella.rootButton.column === col
                      : (isCounterBassActive && col === targetCol &&
                        activeBassLabel.toLowerCase().replace(/_/g, "") ===
                          counterNote.toLowerCase())
                  ) {
                    isActive = true;
                  }
                } else if (rowInfo.rowIndex === 1) {
                  // Fundamental Bass (Capitalized, e.g. C, G, D, B)
                  buttonLabel = displayBassNote;
                  if (
                    stradella?.rootButton
                      ? stradella.rootButton.row === "bass" &&
                        stradella.rootButton.column === col
                      : (!isCounterBassActive && col === targetCol &&
                        activeBassLabel.toLowerCase() === bassNote.toLowerCase())
                  ) {
                    isActive = true;
                  }
                } else if (rowInfo.rowIndex === 2) {
                  // Major Triad (Capitalized, e.g. C, G, D, B)
                  buttonLabel = displayBassNote;
                  if (
                    stradella?.chordButton
                      ? (stradella.chordButton.row === "major" &&
                        stradella.chordButton.column === col) ||
                        (stradella.chordButton.label.toLowerCase() === bassNote.toLowerCase() &&
                          col === stradella.chordButton.column)
                      : (col === targetCol && (activeChordLabel === bassNote.toLowerCase() ||
                        (activeChordLabel.endsWith("m") === false &&
                          activeChordLabel === bassNote.toLowerCase())))
                  ) {
                    isActive = true;
                  }
                } else if (rowInfo.rowIndex === 3) {
                  // Minor Triad (Proper Casing: Bm, Em, Cm, Gm, Dm)
                  buttonLabel = `${displayBassNote}m`;
                  if (
                    stradella?.chordButton
                      ? (stradella.chordButton.row === "minor" &&
                        stradella.chordButton.column === col) ||
                        (stradella.chordButton.label.toLowerCase() ===
                            `${bassNote.toLowerCase()}m` &&
                          col === stradella.chordButton.column)
                      : (col === targetCol && activeChordLabel === `${bassNote.toLowerCase()}m`)
                  ) {
                    isActive = true;
                  }
                } else if (rowInfo.rowIndex === 4) {
                  // 7th Chord (Proper Casing: B7, E7, C7, G7, F#7)
                  buttonLabel = `${displayBassNote}7`;
                  if (
                    stradella?.chordButton
                      ? (stradella.chordButton.row === "seventh" &&
                        stradella.chordButton.column === col) ||
                        (stradella.chordButton.label.toLowerCase() ===
                            `${bassNote.toLowerCase()}7` &&
                          col === stradella.chordButton.column)
                      : (col === targetCol && activeChordLabel === `${bassNote.toLowerCase()}7`)
                  ) {
                    isActive = true;
                  }
                } else if (rowInfo.rowIndex === 5) {
                  // Diminished (Proper Casing: Bd, Ed, Cd, Gd, F#d)
                  buttonLabel = `${displayBassNote}d`;
                  if (
                    stradella?.chordButton
                      ? (stradella.chordButton.row === "diminished" &&
                        stradella.chordButton.column === col) ||
                        (stradella.chordButton.label.toLowerCase() ===
                            `${bassNote.toLowerCase()}d` &&
                          col === stradella.chordButton.column) ||
                        (stradella.chordButton.label.toLowerCase() ===
                            `${bassNote.toLowerCase()}dim` &&
                          col === stradella.chordButton.column)
                      : (col === targetCol && (activeChordLabel === `${bassNote.toLowerCase()}d` ||
                        activeChordLabel === `${bassNote.toLowerCase()}dim`))
                  ) {
                    isActive = true;
                  }
                }

                // Check for Alternating Bass highlight
                const isAltBass = Boolean(
                  !isActive &&
                    activeGroove?.altBassButton &&
                    rowInfo.rowIndex === 1 &&
                    col === activeGroove.altBassButton.column,
                );

                // Distinct color scheme based on button type
                let btnClass =
                  "bg-zinc-900/90 border border-zinc-800 text-zinc-400 hover:border-zinc-700";
                if (isActive) {
                  if (isCounter) {
                    btnClass =
                      "bg-amber-400 border-2 border-amber-200 text-zinc-950 font-black shadow-[0_0_10px_rgba(251,191,36,0.9)] ring-2 ring-amber-400/60 scale-105";
                  } else if (rowInfo.rowIndex === 1) {
                    btnClass =
                      "bg-emerald-400 border-2 border-emerald-200 text-zinc-950 font-black shadow-[0_0_10px_rgba(52,211,153,0.9)] ring-2 ring-emerald-400/60 scale-105";
                  } else {
                    btnClass =
                      "bg-blue-500 border-2 border-blue-200 text-white font-black shadow-[0_0_10px_rgba(59,130,246,0.9)] ring-2 ring-blue-400/60 scale-105";
                  }
                } else if (isAltBass) {
                  btnClass =
                    "bg-cyan-950/80 border-2 border-dashed border-cyan-400 text-cyan-200 font-bold shadow-[0_0_8px_rgba(6,182,212,0.6)]";
                }

                // Use the active button or center column as the anchor for auto-centering
                const isAnchor = isActive && (rowInfo.rowIndex === 1 || isCounter);

                return (
                  <div
                    key={`strad-btn-${rowInfo.key}-${col}`}
                    data-stradella-column={col}
                    ref={isAnchor && activeAnchorRef ? activeAnchorRef : undefined}
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-mono select-none shrink-0 transition-all ${btnClass}`}
                    title={isAltBass
                      ? `5th Alt Bass (Col ${col}: ${buttonLabel})`
                      : `Col ${col}: ${buttonLabel}`}
                  >
                    {buttonLabel}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
