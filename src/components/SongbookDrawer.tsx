import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Download, FilePlus, RotateCcw, Trash2, Upload, X } from "lucide-react";
import type { LeadSheetSong } from "../types/index.ts";
import { COMMIT_HASH, COMMIT_URL } from "../version.ts";

type Action = () => void | Promise<void>;
export interface SongbookDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  songs: LeadSheetSong[];
  activeSongId?: string;
  onSelectSong: (song: LeadSheetSong) => void;
  onDeleteSong: (id: string) => void | Promise<void>;
  onResetPresets: Action;
  onExportSongbook: Action;
  onImportSongbook: (json: string) => void | Promise<void>;
  onNewSong: () => void;
}

function sourceSummary(song: LeadSheetSong) {
  if (!song.score) {
    return [
      song.artist,
      song.originalKey && "Key " + song.originalKey,
      (song.capoFret ?? song.capo) ? "Capo " + (song.capoFret ?? song.capo) : "",
    ].filter(Boolean).join(" · ") || "Chords & lyrics";
  }
  const score = song.score;
  const source = score.source.kind === "photo" ? "Photo" : "MusicXML";
  const count = new Set(score.issues.map((i) => i.measureId).filter(Boolean)).size;
  return [source, score.measures.length + " bars", count && count + " to check"].filter(Boolean)
    .join(" · ");
}

export function SongbookDrawer(props: SongbookDrawerProps) {
  return props.isOpen ? <Songbook {...props} /> : null;
}

function Songbook(
  {
    songs,
    activeSongId,
    onClose,
    onSelectSong,
    onDeleteSong,
    onResetPresets,
    onExportSongbook,
    onImportSongbook,
    onNewSong,
  }: SongbookDrawerProps,
) {
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<string>();
  const [restore, setRestore] = useState(false);
  const [raw, setRaw] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const filtered = useMemo(() => {
    const key = query.toLocaleLowerCase().trim();
    return songs.filter((song) =>
      (song.title + " " + (song.artist ?? "")).toLocaleLowerCase().includes(key)
    );
  }, [query, songs]);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal?.();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      el?.close?.();
      document.body.style.overflow = previous;
    };
  }, []);
  const run = async (action: Action, success: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await action();
      setFeedback(success);
      setConfirm(undefined);
      setRestore(false);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Couldn’t update your songbook.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      aria-label="Offline Songbook"
      className="fixed inset-y-0 right-0 left-auto w-full max-w-md h-dvh max-h-dvh bg-zinc-950 text-zinc-100 backdrop:bg-black/70"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex flex-col h-full">
        <header className="flex shrink-0 items-center gap-2 border-b border-zinc-800 px-3 py-2">
          <BookOpen className="text-amber-300" size={20} />
          <h2 className="flex-1 text-lg font-bold">
            Songbook <span className="text-sm text-zinc-400">{songs.length}</span>
          </h2>
          <button
            type="button"
            className="tool-square"
            onClick={onClose}
            aria-label="Close Songbook"
          >
            <X size={20} />
          </button>
        </header>
        <div className="px-3 py-3 flex gap-2">
          <input
            aria-label="Search songbook"
            type="search"
            value={query}
            className="music-field flex-1"
            onChange={(e) => {
              setQuery(e.target.value);
              setConfirm(undefined);
            }}
            placeholder="Title or artist"
          />
          <button type="button" className="main-action" onClick={onNewSong}>
            <FilePlus size={18} />Add
          </button>
        </div>
        {feedback && <p role="status" className="px-4 pb-2 text-sm text-amber-200">{feedback}</p>}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-3">
          {!filtered.length && (
            <p className="py-4 text-zinc-300 text-center">
              {query ? "No matching sheets." : "Add your first sheet."}
            </p>
          )}
          {filtered.map((song) => (
            <div
              key={song.id}
              className={"flex items-center px-2 py-1 border-b border-zinc-800 " +
                (song.id === activeSongId ? "rounded-xl bg-zinc-900 text-amber-200" : "")}
            >
              <button
                type="button"
                className="min-w-0 flex-1 py-2 pr-2 text-left cursor-pointer"
                aria-current={song.id === activeSongId ? "true" : undefined}
                onClick={() => {
                  onSelectSong(song);
                  onClose();
                }}
              >
                <span className="block font-semibold truncate">
                  {song.title || "Untitled sheet"}
                </span>
                <span className="block truncate text-sm text-zinc-400">{sourceSummary(song)}</span>
              </button>
              {confirm === song.id
                ? (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      className="tool-button bg-rose-950 text-rose-200"
                      onClick={() => void run(() => onDeleteSong(song.id), "Sheet deleted.")}
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      className="tool-square"
                      aria-label="Keep sheet"
                      onClick={() => setConfirm(undefined)}
                    >
                      <X size={18} />
                    </button>
                  </div>
                )
                : (
                  <button
                    type="button"
                    title="Delete Song"
                    aria-label={"Delete " + song.title}
                    className="tool-square border-0 bg-transparent text-zinc-400"
                    onClick={() => setConfirm(song.id)}
                  >
                    <Trash2 size={17} />
                  </button>
                )}
            </div>
          ))}
        </div>
        <details className="shrink-0 max-h-[58dvh] overflow-y-auto border-t border-zinc-700 bg-zinc-900/80 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <summary className="py-3 text-sm text-zinc-200 cursor-pointer">
            Back up or restore songbook
          </summary>
          <div className="space-y-3 pb-1 text-sm">
            <p className="text-zinc-300">
              Backups include scores and corrections. Original photos stay on this device. Matching
              IDs will be replaced on import.
            </p>
            <div className="flex gap-2 flex-wrap">
              <button
                type="button"
                title="Export JSON"
                className="tool-button"
                disabled={busy}
                onClick={() => void run(onExportSongbook, "Backup download started.")}
              >
                <Download size={17} />Export JSON
              </button>
              <label className="tool-button">
                <Upload size={17} />Open JSON
                <input
                  aria-label="Choose songbook backup"
                  className="sr-only"
                  type="file"
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > 10 * 1024 * 1024) {
                      setFeedback("Choose a backup up to 10 MiB.");
                      return;
                    }
                    try {
                      setRaw(await file.text());
                    } catch {
                      setFeedback("Couldn’t read this file.");
                    }
                  }}
                />
              </label>
            </div>
            <textarea
              aria-label="Songbook JSON"
              className="music-field font-mono"
              rows={2}
              value={raw}
              placeholder="Or paste a JSON backup"
              onChange={(e) => setRaw(e.target.value)}
            />
            <button
              type="button"
              className="main-action w-full"
              disabled={busy || !raw.trim()}
              onClick={() =>
                void run(async () => {
                  await onImportSongbook(raw);
                  setRaw("");
                  setQuery("");
                }, "Backup imported.")}
            >
              Import JSON
            </button>
            <button
              type="button"
              className="tray-link"
              disabled={busy}
              title="Restore Built-in Presets"
              onClick={() => {
                if (restore) void run(onResetPresets, "Presets restored.");
                else setRestore(true);
              }}
            >
              <RotateCcw size={16} />
              {restore ? "Confirm replacing built-in presets" : "Restore built-in presets"}
            </button>
            <a
              className="block text-zinc-400"
              href={COMMIT_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Build {COMMIT_HASH}
            </a>
          </div>
        </details>
      </div>
    </dialog>
  );
}
