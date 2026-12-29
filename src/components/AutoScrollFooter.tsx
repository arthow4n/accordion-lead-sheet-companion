import React from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
} from "lucide-react";

import { DEFAULT_BAR_SECONDS } from "../hooks/useScorePlayback.ts";
export interface AutoScrollFooterProps {
  onPrevious?: () => void;
  onNext?: () => void;
  hasPrevious?: boolean;
  hasNext?: boolean;
  paced?: boolean;
  isPlaying: boolean;
  isTouchPaused: boolean;
  speed: number;
  onTogglePlay: () => void;
  onChangeSpeed: (speed: number) => void;
  onScrollToTop: () => void;
  onScrollToBottom?: () => void;
  fontSizeClass?: string;
  onChangeFontSize?: (sizeClass: string) => void;
  mode?: "scroll" | "score";
  disabled?: boolean;
  className?: string;
}

const SPEED_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];
const FONT_SIZES = [
  { label: "S", class: "text-sm" },
  { label: "M", class: "text-base" },
  { label: "L", class: "text-lg" },
  { label: "XL", class: "text-xl" },
  { label: "2XL", class: "text-2xl" },
];

export const AutoScrollFooter: React.FC<AutoScrollFooterProps> = ({
  onPrevious,
  onNext,
  hasPrevious = true,
  hasNext = true,
  paced = false,
  isPlaying,
  isTouchPaused,
  speed,
  onTogglePlay,
  onChangeSpeed,
  onScrollToTop,
  onScrollToBottom,
  fontSizeClass = "text-base",
  onChangeFontSize,
  mode = "scroll",
  disabled = false,
  className = "",
}) => {
  const score = mode === "score";
  const currentFont = Math.max(0, FONT_SIZES.findIndex((f) => f.class === fontSizeClass));
  const startLabel = score ? "Start Score Playback" : "Start Auto-Scroll";
  const pauseLabel = score ? "Pause Score Playback" : "Pause Auto-Scroll";
  const speedLabel = (multiplier: number) =>
    paced ? Number((DEFAULT_BAR_SECONDS / multiplier).toFixed(1)) + "s/bar" : multiplier + "x";

  return (
    <footer
      className={"fixed bottom-0 inset-x-0 z-30 border-t border-zinc-800 bg-zinc-950 px-2 pt-2 " +
        className}
      style={{ paddingBottom: "max(.5rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex max-w-xl items-center gap-1.5">
        <button
          className="tool-square"
          type="button"
          onClick={onScrollToTop}
          aria-label={score ? "Reset Score" : "Scroll to Top"}
          title={score ? "First bar" : "Scroll to Top"}
        >
          {score ? <RotateCcw size={19} /> : <ArrowUp size={19} />}
        </button>
        {score && (
          <button
            className="tool-square"
            type="button"
            onClick={onPrevious}
            disabled={!hasPrevious}
            aria-label="Previous measure"
          >
            <ChevronLeft size={25} />
          </button>
        )}
        <button
          type="button"
          className={"main-action flex-1 px-1 text-base " +
            (isPlaying ? "bg-emerald-300 border-emerald-300 hover:bg-emerald-200" : "")}
          onClick={onTogglePlay}
          disabled={disabled}
          aria-label={isPlaying ? pauseLabel : startLabel}
        >
          {isPlaying
            ? <Pause size={17} fill="currentColor" />
            : <Play size={17} fill="currentColor" />}
          {isPlaying
            ? isTouchPaused
              ? (
                <>
                  <span className="text-sm">3.5s</span>
                  <span className="sr-only">Paused (3.5s)</span>
                </>
              )
              : "Pause"
            : score
            ? "Play"
            : "Scroll"}
        </button>
        {score && (
          <button
            className="tool-square"
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            aria-label="Next measure"
          >
            <ChevronRight size={25} />
          </button>
        )}
        <label className="relative min-w-[60px]">
          <select
            className="h-11 w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-900 pl-2 pr-5 text-sm font-medium tabular-nums cursor-pointer"
            aria-label={paced ? "Seconds per bar" : score ? "Playback speed" : "Scroll speed"}
            disabled={disabled}
            value={speed}
            onChange={(event) => onChangeSpeed(Number(event.currentTarget.value))}
          >
            {SPEED_STEPS.map((value) => (
              <option key={value} value={value}>{speedLabel(value)}</option>
            ))}
          </select>
          <ChevronDown
            size={14}
            className="absolute right-1 top-4 text-zinc-400 pointer-events-none"
          />
        </label>
        {!score && onChangeFontSize && (
          <button
            type="button"
            className="tool-square px-1 text-xs"
            onClick={() =>
              onChangeFontSize(FONT_SIZES[(currentFont + 1) % FONT_SIZES.length].class)}
            title="Cycle Font Size"
            aria-label="Cycle Font Size"
          >
            <ZoomIn size={17} />
            {FONT_SIZES[currentFont].label}
          </button>
        )}
        {!score && onScrollToBottom && (
          <button
            className="tool-square"
            type="button"
            aria-label="Scroll to Bottom"
            title="Scroll to Bottom"
            onClick={onScrollToBottom}
          >
            <ArrowDown size={19} />
          </button>
        )}
      </div>
    </footer>
  );
};
