import React, { useState } from "react";
import { Sparkles, X } from "lucide-react";
import type {
  AccordionSize,
  ChordDetail,
  NoteSpelling,
  StradellaGrooveType,
  ViewMode,
} from "../types/index.ts";
import { enrichChord } from "../lib/parser/tokenizer.ts";
import { respellParsedChord } from "../lib/capo/enharmonics.ts";
import { generateCanonicalRootGrip } from "../lib/cba/grips.ts";
import {
  getLastPersistedGroove,
  getLastPersistedJamFills,
  persistJamFills,
} from "../lib/storage/urlState.ts";
import { StradellaGrid } from "./StradellaGrid.tsx";
import { leftHandAction } from "../lib/stradella/action.ts";
import { CbaGrid } from "./CbaGrid.tsx";

export interface MiniGripDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  chord: ChordDetail | string | null;
  capo?: number;
  score?: boolean;
  viewMode?: ViewMode;
  accordionSize?: AccordionSize;
  noteSpelling?: NoteSpelling;
}

export const MiniGripDrawer: React.FC<MiniGripDrawerProps> = ({
  isOpen,
  onClose,
  chord,
  capo = 0,
  score = false,
  viewMode = "stradella",
  accordionSize = "120-bass",
  noteSpelling = "auto",
}) => {
  const [groove, setGroove] = useState<StradellaGrooveType>(() => getLastPersistedGroove());
  const [jamFills, setJamFills] = useState<boolean>(() => getLastPersistedJamFills());

  React.useEffect(() => {
    const handleGroove = () => setGroove(getLastPersistedGroove());
    const handleJamFills = () => setJamFills(getLastPersistedJamFills());
    if (typeof globalThis.addEventListener === "function") {
      globalThis.addEventListener("grooveChanged", handleGroove);
      globalThis.addEventListener("jamFillsChanged", handleJamFills);
      return () => {
        globalThis.removeEventListener("grooveChanged", handleGroove);
        globalThis.removeEventListener("jamFillsChanged", handleJamFills);
      };
    }
  }, []);

  const dialog = React.useRef<HTMLDialogElement>(null);
  const [side, setSide] = useState<"left" | "right">("left");
  React.useLayoutEffect(() => {
    if (!isOpen) return;
    const target = dialog.current;
    target?.showModal?.();
    setSide("left");
    return () => target?.close?.();
  }, [isOpen]);
  if (!isOpen || !chord) return null;

  // If chord is a plain string, enrich it with current capo
  const chordDetail: ChordDetail = typeof chord === "string"
    ? enrichChord(chord, capo, undefined, noteSpelling)
    : chord;

  const originalChordName = chordDetail.originalChord
    ? respellParsedChord(chordDetail.originalChord, noteSpelling).raw
    : "Chord";
  const soundingChordName = chordDetail.soundingChord
    ? respellParsedChord(chordDetail.soundingChord, noteSpelling).raw
    : originalChordName;
  const isTransposed = originalChordName !== soundingChordName || capo > 0;

  const handleToggleJamFills = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !jamFills;
    setJamFills(next);
    persistJamFills(next);
  };

  const action = leftHandAction(chordDetail, noteSpelling);
  const left = viewMode === "stradella" || viewMode === "dual" && side === "left";
  const right = viewMode === "cba" || viewMode === "dual" && side === "right";
  const unavailable = !chordDetail.soundingChord.root ||
    chordDetail.soundingChord.quality === "unknown";
  return (
    <dialog
      ref={dialog}
      aria-label="Chord buttons"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-x-0 bottom-0 top-auto mx-auto w-full max-w-2xl max-h-[35dvh] rounded-t-2xl bg-zinc-950 text-zinc-100 border-t border-zinc-700 overflow-y-auto overscroll-contain backdrop:bg-black/25"
    >
      <div className="px-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-10 py-1 bg-zinc-950 flex items-center justify-between gap-1">
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight leading-tight">
              {soundingChordName}
              {isTransposed && (
                <span className="text-sm text-zinc-400 ml-1">
                  from {originalChordName}
                  {!score && " · Capo " + capo}
                </span>
              )}
            </h2>
            {!unavailable && left && (
              <p className="text-sm text-sky-200 leading-tight">
                {action.bass}
                {action.button && (action.substitute ? " · Alt. " : " + ")}
                {action.button}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            {viewMode === "dual" &&
              (["left", "right"] as const).map((hand) => (
                <button
                  type="button"
                  className={"tool-square px-1 " +
                    (side === hand ? "text-amber-200 border-amber-300" : "")}
                  key={hand}
                  aria-pressed={side === hand}
                  aria-label={hand === "left" ? "Show left hand" : "Show right hand"}
                  onClick={() => {
                    setSide(hand);
                    dialog.current?.scrollTo(0, 0);
                  }}
                >
                  {hand === "left" ? "LH" : "RH"}
                </button>
              ))}
            <button
              type="button"
              onClick={onClose}
              className="tool-square"
              aria-label="Close Grip Drawer"
            >
              <X size={20} />
            </button>
          </div>
        </div>
        {unavailable ? <p>Unrecognized chord. Check the symbol before playing.</p> : (
          <>
            {left && (
              <section aria-label="Left Hand Stradella Bass">
                {action.substitute && (
                  <p className="text-sm text-amber-200">
                    Optional substitute. Some notes differ from the printed chord.
                  </p>
                )}
                <StradellaGrid
                  className="grip-bass"
                  stradella={chordDetail.stradella}
                  soundingChord={chordDetail.soundingChord}
                  accordionSize={accordionSize}
                  grooveType={groove}
                  noteSpelling={noteSpelling}
                />
              </section>
            )}
            {right && (
              <section aria-label="Right Hand CBA C-System Treble">
                <CbaGrid
                  className="grip-treble"
                  cba={chordDetail.cba || generateCanonicalRootGrip(chordDetail.soundingChord)}
                  soundingChord={chordDetail.soundingChord}
                  jamFillsEnabled={jamFills}
                  noteSpelling={noteSpelling}
                />
                <button
                  type="button"
                  className={"tool-button mt-1 " + (jamFills ? "text-cyan-300" : "")}
                  onClick={handleToggleJamFills}
                  aria-pressed={jamFills}
                >
                  <Sparkles size={16} />Jam Fills · {jamFills ? "On" : "Off"}
                </button>
              </section>
            )}
          </>
        )}
      </div>
    </dialog>
  );
};
