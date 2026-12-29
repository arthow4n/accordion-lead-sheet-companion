import { useEffect, useRef, useState } from "react";
import { Cloud, Loader2 } from "lucide-react";
import type { ScanChordsResponse } from "../types/scan.ts";
import { parseChordLookupInput } from "../lib/lookup/lookupParser.ts";
import { getApiBaseUrl } from "../lib/api/config.ts";
import { GeminiPhotoImport } from "./GeminiPhotoImport.tsx";

export function LookupChips(
  { chords, onLookupChord }: { chords: string[]; onLookupChord?: (chord: string) => void },
) {
  if (!chords.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm text-zinc-300">Found chords ({chords.length})</h3>
      <div className="flex flex-wrap gap-2">
        {chords.map((chord) => (
          <button
            type="button"
            className="tool-button min-h-[44px] min-w-[44px] font-mono text-lg text-amber-200"
            key={chord}
            aria-label={"View grip for " + chord}
            onClick={(e) => {
              e.stopPropagation();
              onLookupChord?.(chord);
            }}
          >
            {chord}
          </button>
        ))}
      </div>
    </section>
  );
}

export function ChordLookup({ onLookupChord }: { onLookupChord?: (chord: string) => void }) {
  const [text, setText] = useState("");
  const { chords, invalid } = parseChordLookupInput(text.replace(/\s+/g, ","));
  return (
    <div className="tray-body space-y-4">
      <label className="block space-y-2">
        <span className="text-sm text-zinc-300">
          Enter chords, then tap one to see its buttons.
        </span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="music-field font-mono"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="C  Bb  G/B  Dm7"
        />
      </label>
      <LookupChips chords={chords} onLookupChord={onLookupChord} />
      {!!invalid.length && (
        <p className="break-words text-sm text-amber-200">Couldn’t read {invalid.join(", ")}.</p>
      )}
      <p className="text-sm text-zinc-400">
        Uses the chord as written. Your song and transpose setting stay unchanged.
      </p>
    </div>
  );
}

export function OnlineOptions({ file, onText, onLookupChord }: {
  file: File;
  onText: (text: string, title: string) => void;
  onLookupChord?: (chord: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chords, setChords] = useState<string[]>([]);
  const [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const lookup = async () => {
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setError("");
    setChords([]);
    try {
      const data = new FormData();
      data.append("image", file);
      const response = await fetch(getApiBaseUrl() + "/api/scan-chords", {
        method: "POST",
        body: data,
        signal: controller.signal,
      });
      const result: ScanChordsResponse = await response.json();
      if (!result.success) throw new Error(result.error || "The service couldn’t read this image.");
      if (!response.ok || !Array.isArray(result.chords)) {
        throw new Error("The scan service returned an invalid response.");
      }
      if (!controller.signal.aborted) {
        setChords(parseChordLookupInput(result.chords.join(",")).chords);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Could not connect to the scan service.");
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return (
    <div>
      <button
        className="tray-link"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Cloud size={17} />Online recognition options
      </button>
      {open && (
        <div className="space-y-3 pb-3">
          <p className="text-sm text-zinc-300">
            Online scans send your image to a provider. Gemini uses your own key and may cost money.
            Only send material you have permission to share.
          </p>
          <GeminiPhotoImport file={file} onOpenSheet={onText} />
          <p className="text-sm text-zinc-400">
            For individual grips, the app’s online service returns a list of chord names without bar
            positions.
          </p>
          <button className="tool-button w-full" type="button" disabled={busy} onClick={lookup}>
            {busy ? <Loader2 className="animate-spin" /> : "Send photo for chord lookup"}
          </button>
          {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
          <LookupChips chords={chords} onLookupChord={onLookupChord} />
        </div>
      )}
    </div>
  );
}
