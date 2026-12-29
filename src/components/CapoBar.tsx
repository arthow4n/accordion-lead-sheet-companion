import React from "react";
import { BookOpen, ChevronDown, Plus, Sun, SunMedium } from "lucide-react";
import type { ViewMode } from "../types/index.ts";

export interface CapoBarProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  capo?: number;
  onChangeCapo?: (capo: number) => void;
  originalKey?: string;
  soundingKey?: string;
  onOpenSongbook?: () => void;
  onOpenImport?: () => void;
  wakeLockActive?: boolean;
  onToggleWakeLock?: () => void;
  className?: string;
}

export const CapoBar: React.FC<CapoBarProps> = ({
  viewMode,
  onChangeViewMode,
  onOpenSongbook,
  onOpenImport,
  wakeLockActive = false,
  onToggleWakeLock,
  className = "",
}) => {
  return (
    <header
      className={"sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950 px-2 py-1.5 sm:px-4 " +
        className}
    >
      <div className="mx-auto flex max-w-4xl items-center gap-1.5">
        {onOpenSongbook && (
          <button
            className="tool-button border-0 bg-transparent px-2"
            onClick={onOpenSongbook}
            type="button"
            aria-label="Open Songbook"
            title="Open Songbook Drawer"
          >
            <BookOpen size={19} /> Songs
          </button>
        )}
        <label className="relative min-w-0 flex-1">
          <select
            aria-label="Playing view"
            value={viewMode}
            onChange={(e) => onChangeViewMode(e.target.value as ViewMode)}
            className="min-h-[44px] w-full min-w-0 appearance-none cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 pl-2.5 pr-5 text-sm font-medium"
          >
            <option value="stradella">Left hand</option>
            <option value="cba">Right hand</option>
            <option value="dual">Dual view</option>
            <option value="guitar">As written</option>
          </select>
          <ChevronDown
            size={16}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400"
          />
        </label>
        {onToggleWakeLock && (
          <button
            type="button"
            className={"tool-square border-0 bg-transparent " +
              (wakeLockActive ? "text-amber-300" : "text-zinc-400")}
            aria-pressed={wakeLockActive}
            title={wakeLockActive ? "Keep screen awake is on" : "Keep screen awake"}
            aria-label="Toggle Wake Lock"
            onClick={onToggleWakeLock}
          >
            {wakeLockActive ? <Sun size={21} /> : <SunMedium size={21} />}
          </button>
        )}
        {onOpenImport && (
          <button
            type="button"
            className="main-action px-2.5"
            title="Add music"
            aria-label="Import New Lead Sheet"
            onClick={onOpenImport}
          >
            <Plus size={18} strokeWidth={2.5} />{" "}
            <span className="hidden min-[340px]:inline">Add</span>
          </button>
        )}
      </div>
    </header>
  );
};
