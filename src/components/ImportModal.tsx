import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  ChevronRight,
  Clipboard,
  FileMusic,
  Image,
  Keyboard,
  Link2,
  Loader2,
  Play,
  Search,
  X,
} from "lucide-react";
import exercise from "../assets/bridge.musicxml?raw";
import type { LeadSheetLine, LeadSheetSong, TabImportResponse } from "../types/index.ts";
import { ALLOWED_SCAN_IMAGE_MIME_TYPES, MAX_SCAN_IMAGE_SIZE_BYTES } from "../types/scan.ts";
import { parseLeadSheetText } from "../lib/parser/tokenizer.ts";
import { scoreSong } from "../lib/score/scoreSong.ts";
import { validateScoreDocument } from "../lib/score/validation.ts";
import { getApiBaseUrl } from "../lib/api/config.ts";
import { PhotoImport } from "./PhotoImport.tsx";
import { ChordLookup } from "./ImportExtras.tsx";

export interface ImportModalProps {
  isOpen: boolean;
  onOpenSongs?: () => void;
  storageWarning?: boolean;
  onClose: () => void;
  onSaveSong: (song: LeadSheetSong) => void | Promise<void>;
  onLookupChord?: (chord: string) => void;
  onPreview?: (song: LeadSheetSong) => void;
}

type Step = "start" | "text" | "link" | "lookup" | "score" | "photo";
const stepTitle: Record<Step, string> = {
  start: "Add music",
  text: "Chords & lyrics",
  link: "Import a link",
  lookup: "Chord lookup",
  score: "MusicXML",
  photo: "Review photo",
};

function textSong(text: string, meta?: TabImportResponse): LeadSheetSong {
  const sheet = parseLeadSheetText(text, meta?.capoFret, meta?.originalKey);
  return {
    ...sheet,
    viewMode: undefined,
    title: meta?.title || sheet.title,
    artist: meta?.artist || sheet.artist,
    youtubeUrl: meta?.youtubeUrl || sheet.youtubeUrl,
    source: meta?.source,
    sourceUrl: meta?.sourceUrl,
  };
}

export function ImportModal(props: ImportModalProps) {
  return props.isOpen ? <ImportSession {...props} /> : null;
}

/** One source at a time. Unmounting discards this session and its requests. */
function ImportSession(
  { onClose, onSaveSong, onLookupChord, onPreview, onOpenSongs, storageWarning }: ImportModalProps,
) {
  const [step, setStep] = useState<Step>("start");
  const [file, setFile] = useState<File>();
  const [text, setText] = useState("");
  const [title, setTitle] = useState<string>();
  const [url, setUrl] = useState("");
  const [meta, setMeta] = useState<TabImportResponse>();
  const [score, setScore] = useState<LeadSheetSong>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null),
    xml = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const modal = dialog.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modal?.showModal?.();
    return () => {
      request.current?.abort();
      modal?.close?.();
      document.body.style.overflow = previous;
    };
  }, []);
  const back = () => {
    request.current?.abort();
    setStep("start");
    setWorking(false);
    setError("");
    setTitle(undefined);
    setText("");
    setFile(undefined);
    setMeta(undefined);
    setScore(undefined);
  };
  const loadText = (value: string, name?: string, response?: TabImportResponse) => {
    setText(value);
    setTitle(name);
    setMeta(response);
    setError("");
    setStep("text");
  };
  const run = async (task: (signal: AbortSignal) => Promise<void>) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setWorking(true);
    setError("");
    try {
      await task(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Could not open this music.");
      }
    } finally {
      if (!controller.signal.aborted) setWorking(false);
    }
  };
  const paste = () =>
    run(async (signal) => {
      loadText("");
      let pasted = "";
      try {
        pasted = await navigator.clipboard.readText();
      } catch { /* manual paste remains available */ }
      if (signal.aborted) return;
      if (!pasted.trim()) {
        throw new Error(
          "Paste into the text box. Clipboard access was unavailable or empty.",
        );
      }
      loadText(pasted);
    });
  const fetchLink = () =>
    run(async (signal) => {
      const link = url.trim();
      const response = await fetch(
        getApiBaseUrl() + "/api/import?url=" + encodeURIComponent(link),
        { signal },
      );
      const result: TabImportResponse = await response.json();
      if (signal.aborted) return;
      if (!response.ok || !result.success || !result.rawContent) {
        throw new Error(result.error || "Could not import that page. Try pasting the chords.");
      }
      loadText(result.rawContent, result.title, { ...result, sourceUrl: link });
    });
  const choose = (input: HTMLInputElement, kind: "score" | "photo") => {
    const selected = input.files?.[0];
    input.value = "";
    if (!selected) return;
    setError("");
    if (!selected.size || selected.size > MAX_SCAN_IMAGE_SIZE_BYTES) {
      setError("Choose a non-empty file up to 10 MiB.");
      return;
    }
    if (kind === "photo") {
      if (
        !ALLOWED_SCAN_IMAGE_MIME_TYPES.some((type) => type === selected.type) &&
        (selected.type || !/\.(jpe?g|png|heic|heif|webp)$/i.test(selected.name))
      ) {
        setError("Choose a JPEG, PNG, WebP, HEIC or HEIF photo.");
        return;
      }
      setFile(selected);
      setStep("photo");
      return;
    }
    setStep("score");
    void run(async (signal) => {
      const compressed = /\.mxl$/i.test(selected.name) ||
        selected.type === "application/vnd.recordare.musicxml";
      const bytes = new Uint8Array(await selected.arrayBuffer());
      const result = compressed
        ? (await import("../lib/score/mxl.ts")).parseMxl(bytes)
        : (await import("../lib/score/musicxml.ts")).parseMusicXml(
          new TextDecoder("utf-8", { fatal: true }).decode(bytes),
        );
      if (signal.aborted) return;
      if (!result.document) {
        throw new Error(result.issues[0]?.message || "Choose a MusicXML or MXL file.");
      }
      const validation = validateScoreDocument(result.document);
      if (!validation.valid) {
        throw new Error(
          validation.issues.find((i) => i.blocksGuidance)?.message ||
            "The notation could not be verified.",
        );
      }
      const name = result.document.title || selected.name.replace(/\.(musicxml|mxl|xml)$/i, "") ||
        "Imported score";
      setScore(scoreSong(result.document, name));
      setTitle(name);
    });
  };
  const practice = () =>
    run(async (signal) => {
      const { parseMusicXml } = await import("../lib/score/musicxml.ts");
      if (signal.aborted || !onPreview) return;
      const result = parseMusicXml(exercise);
      if (!result.document) throw new Error("Could not open the practice sheet.");
      onPreview(scoreSong(result.document, "Bridge study"));
      onClose();
    });
  const parsed = useMemo(() => {
    if (step !== "text" || !text.trim()) return;
    try {
      return textSong(text, meta);
    } catch {
      return;
    }
  }, [step, text, meta]);
  const changes =
    (parsed?.lines as LeadSheetLine[] | undefined)?.flatMap((l) =>
      l.segments?.flatMap((s) => s.chord ? [s.chord] : []) ?? []
    ) ?? [];
  const song = step === "text" ? parsed : score;
  const save = async (sheet: LeadSheetSong) => {
    await onSaveSong(sheet);
    onClose();
  };
  const saveCurrent = () =>
    run(async () => {
      if (!song) return;
      const name = title?.trim() || song.title;
      await save({
        ...song,
        title: name,
        score: song.score ? { ...song.score, title: name } : undefined,
      });
    });
  return (
    <dialog
      ref={dialog}
      aria-label="Add music"
      onCancel={(e) => {
        e.preventDefault();
        if (step === "start") (onOpenSongs ?? onClose)();
        else back();
      }}
      className="music-dialog m-auto w-full max-w-xl max-h-none max-sm:h-dvh sm:rounded-2xl bg-zinc-950 text-zinc-100 backdrop:bg-black/80"
    >
      <div className="flex h-dvh max-h-dvh min-w-0 flex-col sm:h-auto sm:max-h-[90dvh] sm:min-h-[26rem]">
        <header className="flex shrink-0 items-center gap-2 px-4 py-2 border-b border-zinc-800">
          {step !== "start" && (
            <button
              className="tool-square border-0 bg-transparent"
              type="button"
              aria-label="Back to sources"
              onClick={back}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <h2 className="flex-1 text-xl tracking-tight font-bold">
            {step === "start" && onOpenSongs ? "Accordion companion" : stepTitle[step]}
          </h2>
          {onOpenSongs && step === "start"
            ? (
              <button
                type="button"
                className="tool-button"
                aria-label="Open Songbook"
                onClick={onOpenSongs}
              >
                <BookOpen size={18} />Songs
              </button>
            )
            : !onOpenSongs &&
              (
                <button
                  className="tool-square border-0 bg-transparent"
                  onClick={onClose}
                  aria-label="Close Import Modal"
                  type="button"
                >
                  <X size={21} />
                </button>
              )}
        </header>
        <input
          hidden
          ref={camera}
          aria-label="Take photo"
          type="file"
          capture="environment"
          accept="image/*"
          onChange={(e) => choose(e.currentTarget, "photo")}
        />
        <input
          hidden
          ref={gallery}
          aria-label="Choose photo"
          type="file"
          accept={ALLOWED_SCAN_IMAGE_MIME_TYPES.join(",")}
          onChange={(e) => choose(e.currentTarget, "photo")}
        />
        <input
          hidden
          ref={xml}
          aria-label="Choose MusicXML or MXL"
          type="file"
          accept=".xml,.musicxml,.mxl,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml"
          onChange={(e) => choose(e.currentTarget, "score")}
        />
        {step === "start" && (
          <div className="tray-body space-y-4">
            {storageWarning && (
              <p role="alert" className="text-amber-200">
                Couldn’t open your songbook. Check browser storage before saving.
              </p>
            )}
            {onOpenSongs && (
              <h3 className="text-2xl tracking-tight font-bold">Start with your music</h3>
            )}
            <p className="text-sm text-zinc-300">
              For printed music, fill the frame with one page. Include the chords above the staff.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button className="add-option" type="button" onClick={() => camera.current?.click()}>
                <Camera />Take photo
              </button>
              <button className="add-option" type="button" onClick={() => gallery.current?.click()}>
                <Image />Choose photo
              </button>
              <button className="add-option" type="button" onClick={paste}>
                <Clipboard />Paste text
              </button>
              <button className="add-option" type="button" onClick={() => xml.current?.click()}>
                <FileMusic />MusicXML / MXL
              </button>
            </div>
            {onPreview && (
              <button
                type="button"
                className="tool-button w-full text-amber-200"
                onClick={practice}
                disabled={working}
              >
                <Play size={16} />Try a 12-bar practice sheet
              </button>
            )}
            <div className="divide-y divide-zinc-800">
              <button className="source-row" onClick={() => loadText("")} type="button">
                <Keyboard size={20} />Type chords or lyrics<ChevronRight />
              </button>
              <button
                className="source-row"
                onClick={() => {
                  setStep("lookup");
                  setError("");
                }}
                type="button"
              >
                <Search size={20} />Chord lookup<ChevronRight />
              </button>
              <button
                className="source-row"
                onClick={() => {
                  setStep("link");
                  setError("");
                }}
                type="button"
              >
                <Link2 size={20} />Import a link<ChevronRight />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              Photo recognition runs on this device unless you choose an online service. Use
              MusicXML for the most reliable notes and timing.
            </p>
          </div>
        )}
        {step === "photo" && file && (
          <PhotoImport
            file={file}
            onSave={save}
            onRetake={back}
            onText={loadText}
            onLookupChord={onLookupChord}
            onPreview={onPreview
              ? (s) => {
                onPreview(s);
                onClose();
              }
              : undefined}
          />
        )}
        {step === "lookup" && <ChordLookup onLookupChord={onLookupChord} />}
        {step === "link" && (
          <div className="tray-body space-y-3">
            <label className="block text-sm">
              Sheet URL
              <input
                type="url"
                className="music-field mt-1"
                placeholder="https://…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            <p className="text-sm text-zinc-400">
              Supports Ultimate Guitar, Chordie, E-Chords and Cifra Club. Only import music you have
              permission to use.
            </p>
            <button
              type="button"
              className="main-action w-full"
              disabled={working || !url.trim()}
              onClick={fetchLink}
            >
              {working ? "Fetching…" : "Fetch"}
            </button>
          </div>
        )}
        {(step === "text" || step === "score") && (
          <div className="tray-body space-y-3">
            {working && !song && (
              <p className="flex items-center gap-2" role="status">
                <Loader2 size={18} className="animate-spin" />Opening…
              </p>
            )}
            {(step === "text" || song) && (
              <label className="block text-sm text-zinc-300">
                Title
                <input
                  className="music-field mt-1"
                  placeholder="Name this chart"
                  value={title ?? (song?.title === "Untitled Lead Sheet" ? "" : song?.title ?? "")}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
            )}
            {step === "text" && (
              <>
                <label className="block text-sm text-zinc-300">
                  Chords, lyrics or ChordPro
                  <textarea
                    className="music-field mt-1 font-mono leading-relaxed min-h-44 max-h-[50dvh]"
                    rows={8}
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    value={text}
                    placeholder={"C  |  G/B  |  Am  |  F\nOr place [C]chords [F]inside lyrics."}
                    onChange={(e) => {
                      setText(e.target.value);
                      setError("");
                    }}
                  />
                </label>
                {text.trim() && (
                  <div className="text-sm text-zinc-300" role="status">
                    {changes.length
                      ? (
                        <>
                          <p>
                            {changes.length}{" "}
                            chord changes{parsed?.capoFret ? " · capo " + parsed.capoFret : ""}
                          </p>
                          <p className="mt-1 font-mono text-lg text-amber-200 break-words">
                            {changes.slice(0, 20).join("  ")}
                            {changes.length > 20 ? " …" : ""}
                          </p>
                        </>
                      )
                      : parsed
                      ? "No chords found. You can still open this as text."
                      : "Couldn’t read this text. Check the formatting."}
                  </div>
                )}
              </>
            )}
            {step === "score" && score?.score && (
              <>
                <p className="text-lg font-medium">
                  {score.score.measures.length} bars ·{" "}
                  {score.score.measures.reduce((n, m) => n + m.harmonies.length, 0)} chord changes
                </p>
                <p className="text-zinc-300">
                  Check the printed part and first changes in the player.
                </p>
                {score.score.issues.slice(0, 5).map((issue, i) => (
                  <p key={i} className="text-sm text-amber-200">{issue.message}</p>
                ))}
              </>
            )}
          </div>
        )}
        {error && (
          <p
            role="alert"
            className="mx-4 my-2 max-h-24 overflow-auto text-sm text-red-300 break-words"
          >
            {error}
          </p>
        )}
        {(step === "text" || step === "score") && (
          <footer className="tray-footer">
            <button type="button" className="tool-button" onClick={back}>Cancel</button>
            <button
              type="button"
              className="main-action flex-1"
              disabled={working || !song}
              onClick={saveCurrent}
            >
              Save & play <ChevronRight size={18} />
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
