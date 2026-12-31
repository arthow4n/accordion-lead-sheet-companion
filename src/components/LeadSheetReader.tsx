import { chordIssues, noteNeedsCheck } from "../lib/score/photoDraft.ts";
import React, { useMemo, useState } from "react";
import { ExternalLink, Link2, RefreshCw, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import type {
  AccordionSize,
  CbaDisplayMode,
  CbaGrip,
  CbaMelodyPathStep,
  ChordDetail,
  LeadSheetLine,
  LeadSheetSong,
  NoteSpelling,
  StradellaDisplayMode,
  StradellaGrooveType,
  ViewMode,
} from "../types/index.ts";
import type { RationalDuration, ScoreDocument, ScoreMeasure } from "../types/score.ts";
import { ALLOWED_SCAN_IMAGE_MIME_TYPES, MAX_SCAN_IMAGE_SIZE_BYTES } from "../types/scan.ts";
import { ScorePlayer } from "./ScorePlayer.tsx";
import { scoreKeyLabel } from "../lib/score/labels.ts";
import { enrichLeadSheetLines } from "../lib/parser/tokenizer.ts";
import { FLAT_KEYS, getSoundingKey } from "../lib/capo/enharmonics.ts";
import { enrichSongLinesWithVoiceLeading, extractSectionChords } from "../lib/cba/sectionChords.ts";
import {
  getLastPersistedCbaDisplayMode,
  getLastPersistedCbaGripMode,
  getLastPersistedGroove,
  getLastPersistedJamFills,
  getLastPersistedNoteSpelling,
  getLastPersistedStradellaDisplayMode,
  persistCbaDisplayMode,
  persistCbaGripMode,
  persistGroove,
  persistJamFills,
  persistNoteSpelling,
  persistStradellaDisplayMode,
} from "../lib/storage/urlState.ts";
import { STRADELLA_GROOVES } from "../lib/stradella/grooves.ts";
import { annotateStradellaTransitions } from "../lib/stradella/transitions.ts";
import { checkForAppUpdate } from "../lib/pwa/updateChecker.ts";
import { COMMIT_HASH, COMMIT_URL } from "../version.ts";
import { LineRenderer } from "./LineRenderer.tsx";
import { isChordActive } from "./ChordBadge.tsx";
import { CbaMiniCard } from "./CbaMiniCard.tsx";
import {
  annotateHarmonyTransitions,
  type EnrichedHarmonyEvent,
  enrichHarmonySequence,
} from "../lib/score/harmony.ts";
import { expandPerformanceRoute } from "../lib/score/navigation.ts";
import { rationalToNumber } from "../lib/score/rational.ts";
import { getStradellaMovementColumn } from "../lib/stradella/transitions.ts";
import { registerEphemeralScoreAsset, saveScoreAsset } from "../lib/storage/songbook.ts";
import { createInitialPhotoLayout, decodePhotoForGuidance } from "../lib/score/photoGuidance.ts";
import { solveCbaMelodyPath } from "../lib/cba/melodyPath.ts";
const YouTubeIcon: React.FC<{ className?: string }> = ({ className = "w-3.5 h-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

export interface LeadSheetReaderProps {
  song: LeadSheetSong;
  capo: number;
  viewMode: ViewMode;
  noteSpelling?: NoteSpelling;
  onChangeNoteSpelling?: (spelling: NoteSpelling) => void;
  onChangeCapo?: (capo: number) => void;
  onUpdateSong?: (updatedSong: LeadSheetSong) => void | Promise<void>;
  fontSizeClass?: string;
  accordionSize?: AccordionSize;
  onSelectChord?: (chord: ChordDetail | string) => void;
  selectedChord?: ChordDetail | string | null;
  scoreOffset?: RationalDuration;
  scoreProgress?: number;
  onSeek?: (index: number) => void;
  onPause?: () => void;
  scorePerformanceIndex?: number;
  scoreIsPlaying?: boolean;
  scoreCountInBeats?: number;
  scoreLoopEnabled?: boolean;
  onScoreNextMeasure?: () => void;
  onScorePreviousMeasure?: () => void;
  onToggleScoreLoop?: () => void;
  className?: string;
}

export const LeadSheetReader: React.FC<LeadSheetReaderProps> = ({
  song,
  capo,
  viewMode,
  noteSpelling,
  onChangeNoteSpelling,
  onChangeCapo,
  onUpdateSong,
  fontSizeClass = "text-base",
  accordionSize = "120-bass",
  onSelectChord,
  selectedChord,
  scoreOffset,
  scoreProgress,
  onSeek,
  onPause,
  scorePerformanceIndex = 0,
  scoreIsPlaying = false,
  scoreCountInBeats = 0,
  scoreLoopEnabled = false,
  onScoreNextMeasure,
  onScorePreviousMeasure,
  onToggleScoreLoop,
  className = "",
}) => {
  const defaultCapo = song.capoFret ?? song.capo ?? 0;
  const [lastNonZeroCapo, setLastNonZeroCapo] = useState<number>(
    defaultCapo > 0 ? defaultCapo : (capo > 0 ? capo : 2),
  );

  const [storedNoteSpelling, setStoredNoteSpelling] = useState<NoteSpelling>(() =>
    getLastPersistedNoteSpelling()
  );
  const activeNoteSpelling = noteSpelling ?? storedNoteSpelling;

  // User preference for CBA grip mode (default: "root_5row")
  const [cbaGripMode, setCbaGripMode] = useState<"root_3row" | "root_5row" | "voice_led">(() => {
    return getLastPersistedCbaGripMode();
  });

  // User preference for CBA display mode (default: "line_cards")
  const [cbaDisplayMode, setCbaDisplayMode] = useState<CbaDisplayMode>(() => {
    return getLastPersistedCbaDisplayMode();
  });

  // User preference for Stradella display mode (default: "badges")
  const [stradellaDisplayMode, setStradellaDisplayMode] = useState<StradellaDisplayMode>(() => {
    return getLastPersistedStradellaDisplayMode();
  });

  // User preference for Stradella groove (default: "boom_chick")
  const [groove, setGroove] = useState<StradellaGrooveType>(() => {
    return getLastPersistedGroove();
  });

  // User preference for Jam Fills scale overlay (default: false)
  const [jamFills, setJamFills] = useState<boolean>(() => {
    return getLastPersistedJamFills();
  });

  // Listen for preference changes from other components
  React.useEffect(() => {
    const handleGrip = () => setCbaGripMode(getLastPersistedCbaGripMode());
    const handleCbaDisplay = () => setCbaDisplayMode(getLastPersistedCbaDisplayMode());
    const handleStradDisplay = () =>
      setStradellaDisplayMode(getLastPersistedStradellaDisplayMode());
    const handleGroove = () => setGroove(getLastPersistedGroove());
    const handleJamFills = () => setJamFills(getLastPersistedJamFills());
    const handleNoteSpelling = () => setStoredNoteSpelling(getLastPersistedNoteSpelling());

    if (typeof globalThis.addEventListener === "function") {
      globalThis.addEventListener("cbaGripModeChanged", handleGrip);
      globalThis.addEventListener("cbaDisplayModeChanged", handleCbaCbaDisplaySafe);
      globalThis.addEventListener("stradellaDisplayModeChanged", handleStradDisplay);
      globalThis.addEventListener("grooveChanged", handleGroove);
      globalThis.addEventListener("jamFillsChanged", handleJamFills);
      globalThis.addEventListener("noteSpellingChanged", handleNoteSpelling);
      return () => {
        globalThis.removeEventListener("cbaGripModeChanged", handleGrip);
        globalThis.removeEventListener("cbaDisplayModeChanged", handleCbaCbaDisplaySafe);
        globalThis.removeEventListener("stradellaDisplayModeChanged", handleStradDisplay);
        globalThis.removeEventListener("grooveChanged", handleGroove);
        globalThis.removeEventListener("jamFillsChanged", handleJamFills);
        globalThis.removeEventListener("noteSpellingChanged", handleNoteSpelling);
      };
    }

    function handleCbaCbaDisplaySafe() {
      handleCbaDisplay();
    }
  }, []);

  const handleToggleGripMode = (mode: "root_3row" | "root_5row" | "voice_led") => {
    setCbaGripMode(mode);
    persistCbaGripMode(mode);
  };

  const handleToggleDisplayMode = (mode: CbaDisplayMode) => {
    setCbaDisplayMode(mode);
    persistCbaDisplayMode(mode);
  };

  const handleToggleStradellaDisplayMode = (mode: StradellaDisplayMode) => {
    setStradellaDisplayMode(mode);
    persistStradellaDisplayMode(mode);
  };

  const handleSelectGroove = (newGroove: StradellaGrooveType) => {
    setGroove(newGroove);
    persistGroove(newGroove);
  };

  const handleToggleJamFills = () => {
    const next = !jamFills;
    setJamFills(next);
    persistJamFills(next);
  };

  const handleChangeNoteSpelling = (next: NoteSpelling) => {
    setStoredNoteSpelling(next);
    onChangeNoteSpelling?.(next);
    if (!onChangeNoteSpelling) persistNoteSpelling(next);
  };

  // Calculate sounding key from written key and current capo
  const soundingKey = song.originalKey
    ? getSoundingKey(song.originalKey, capo, activeNoteSpelling)
    : "";
  const displayOriginalKey = song.originalKey
    ? getSoundingKey(song.originalKey, 0, activeNoteSpelling)
    : "";

  // Reactively re-enrich lines with current capo and chronological whole-song voice leading
  const renderedLines = useMemo(() => {
    const rawLines = (song.lines || []) as LeadSheetLine[];
    const enriched = enrichLeadSheetLines(rawLines, capo, song.originalKey, activeNoteSpelling);
    const withVoiceLeading = enrichSongLinesWithVoiceLeading(
      enriched,
      cbaGripMode,
      activeNoteSpelling,
    );
    return annotateStradellaTransitions(withVoiceLeading);
  }, [song.lines, capo, song.originalKey, cbaGripMode, activeNoteSpelling]);

  const scoreHasBlockingIssues = Boolean(
    song.score?.issues.some((issue) => issue.blocksGuidance && issue.severity === "error"),
  );
  const scoreTranspositionSemitones = viewMode === "guitar"
    ? 0
    : (song.score?.transpositionSemitones ?? 0) + capo;
  const [settings, setSettings] = useState(false);
  React.useEffect(() => {
    setSettings(false);
  }, [song.id, scoreIsPlaying]);
  const keyLabel = song.score
    ? scoreKeyLabel(song.score.key, activeNoteSpelling, scoreTranspositionSemitones)
    : viewMode === "guitar"
    ? displayOriginalKey
    : soundingKey;
  const scoreSpelling =
    activeNoteSpelling === "auto" && scoreTranspositionSemitones !== 0 && keyLabel
      ? (FLAT_KEYS.has(keyLabel) ? "flats" : "sharps")
      : activeNoteSpelling;
  const scoreRoute = useMemo(
    () => song.score && !scoreHasBlockingIssues ? expandPerformanceRoute(song.score) : null,
    [scoreHasBlockingIssues, song.score],
  );
  const scoreGuidanceBlocked = Boolean(
    scoreHasBlockingIssues ||
      scoreRoute?.issues.some((issue) => issue.blocksGuidance && issue.severity === "error"),
  );
  const scoreMeasures = useMemo(() => {
    if (!song.score || !scoreRoute || scoreGuidanceBlocked) return [];
    const byId = new Map(song.score.measures.map((m) => [m.id, m]));
    return scoreRoute.measures.map((ref) => ({
      ref,
      measure: byId.get(ref.measureId),
    })).filter((item): item is { ref: typeof scoreRoute.measures[number]; measure: ScoreMeasure } =>
      Boolean(item.measure)
    );
  }, [scoreGuidanceBlocked, scoreRoute, song.score]);
  const scoreHarmonyByPerformance = useMemo(() => {
    const map = new Map<number, EnrichedHarmonyEvent[]>();
    if (scoreGuidanceBlocked || !scoreMeasures.length) return map;
    const uncertain = new Set(
      song.score?.source.kind === "photo"
        ? song.score.issues.filter((i) => chordIssues.has(i.code)).map((i) => i.measureId)
        : [],
    );
    let previousColumn: number | undefined;
    let previousCbaGrip: CbaGrip | undefined;
    for (const { ref, measure } of scoreMeasures) {
      // A missing change has no known position in the bar. Do not coach
      // a jump or hand movement across this gap in the reading.
      const gap = uncertain.has(measure.id) || measure.harmonies.some((h) => h.needsReview);
      const enriched = enrichHarmonySequence(measure.harmonies, {
        noteSpelling: activeNoteSpelling,
        transpositionSemitones: scoreTranspositionSemitones,
        keyContext: scoreKeyLabel(measure.key ?? song.score?.key, "auto"),
        cbaMode: cbaGripMode,
        accordionSize,
        initialCbaGrip: gap ? undefined : previousCbaGrip,
      });
      const annotated = gap ? enriched : annotateHarmonyTransitions(enriched, previousColumn);
      map.set(ref.performanceIndex, annotated);
      if (gap) {
        previousColumn = undefined;
        previousCbaGrip = undefined;
        continue;
      }
      const lastPlayable = [...annotated].reverse().find((event) => event.detail);
      const lastColumn = getStradellaMovementColumn(lastPlayable?.detail);
      if (lastColumn !== undefined) previousColumn = lastColumn;
      if (lastPlayable?.detail?.cba) previousCbaGrip = lastPlayable.detail.cba;
    }
    return map;
  }, [
    accordionSize,
    activeNoteSpelling,
    cbaGripMode,
    scoreGuidanceBlocked,
    song.score,
    scoreMeasures,
    scoreTranspositionSemitones,
  ]);
  const scoreMelodySteps = useMemo(() => {
    const byPerformance = new Map<number, CbaMelodyPathStep[]>();
    if (scoreGuidanceBlocked || !scoreMeasures.length) return byPerformance;

    // Keep an uncertain or out-of-range bar out of neighbouring fingerings.
    // Solve connected verified phrases first. Fall back to independent bars
    // when the instrument range or a tie prevents a complete path.
    const solve = (visits: typeof scoreMeasures) => {
      if (!visits.length) return;
      const events = visits.flatMap(({ ref, measure }) =>
        measure.melody.map((event) => ({ ...event, id: ref.performanceIndex + "::" + event.id }))
      );
      const solved = solveCbaMelodyPath(events, {
        maxRows: cbaGripMode === "root_3row" ? 3 : 5,
        transpositionSemitones: scoreTranspositionSemitones,
      });
      if (solved.status !== "ok") {
        if (visits.length > 1) { for (const visit of visits) solve([visit]); }
        return;
      }
      let stepIndex = 0;
      for (const { ref, measure } of visits) {
        const steps = solved.steps.slice(stepIndex, stepIndex + measure.melody.length);
        stepIndex += measure.melody.length;
        byPerformance.set(ref.performanceIndex, steps);
      }
    };
    let start = 0;
    for (const [i, { measure }] of scoreMeasures.entries()) {
      if (measure.melody.length && !measure.melody.some(noteNeedsCheck)) continue;
      solve(scoreMeasures.slice(start, i));
      start = i + 1;
    }
    solve(scoreMeasures.slice(start));
    return byPerformance;
  }, [cbaGripMode, scoreGuidanceBlocked, scoreMeasures, scoreTranspositionSemitones]);

  const handleRelinkPhoto = async (file: File) => {
    const score = song.score;
    if (!score || score.source.kind !== "photo") {
      throw new Error("This song does not contain a guided photo source.");
    }
    if (file.size === 0 || file.size > MAX_SCAN_IMAGE_SIZE_BYTES) {
      throw new Error("Photo file must be between 1 byte and 10 MiB.");
    }
    const mime = file.type.toLowerCase();
    if (!ALLOWED_SCAN_IMAGE_MIME_TYPES.some((allowed) => allowed === mime)) {
      throw new Error("Unsupported format. Choose a JPEG, PNG, WebP, HEIC, or HEIF image.");
    }
    const decoded = await decodePhotoForGuidance(file);
    try {
      const assetId = score.source.assetId || `asset_${song.id}`;
      const existingLayout = score.photoLayout;
      if (
        existingLayout &&
        Math.abs(
            (existingLayout.page.width / existingLayout.page.height) /
                (decoded.width / decoded.height) - 1,
          ) > .01
      ) {
        throw new Error("This photo has a different shape. Choose the same uncropped page.");
      }
      const photoLayout = existingLayout ?? createInitialPhotoLayout(decoded.width, decoded.height);
      if (score.source.persistence === "opted_in") await saveScoreAsset(assetId, file);
      else registerEphemeralScoreAsset(assetId, file);
      await onUpdateSong?.({
        ...song,
        updatedAt: Date.now(),
        score: {
          ...score,
          source: { ...score.source, assetId },
          photoLayout,
        },
      });
    } finally {
      decoded.close();
    }
  };

  const handleUpdateScoreDocument = async (updatedScore: ScoreDocument) => {
    if (onUpdateSong) {
      await onUpdateSong({
        ...song,
        score: updatedScore,
        updatedAt: Date.now(),
      });
    }
  };

  // Precompute unique chords per section and for the entire song
  const { sectionChordsMap, allSongChords } = useMemo(() => {
    return extractSectionChords(renderedLines, cbaGripMode, activeNoteSpelling);
  }, [renderedLines, cbaGripMode, activeNoteSpelling]);

  const handleToggleCapo = () => {
    if (!onChangeCapo) return;
    if (capo > 0) {
      setLastNonZeroCapo(capo);
      onChangeCapo(0);
    } else {
      onChangeCapo(lastNonZeroCapo > 0 ? lastNonZeroCapo : (defaultCapo > 0 ? defaultCapo : 2));
    }
  };

  const handleResetCapo = () => {
    if (onChangeCapo) {
      onChangeCapo(defaultCapo);
    }
  };

  const handleStepCapo = (delta: number) => {
    if (!onChangeCapo) return;
    // Capo values are physical frets, so stepping stops at the supported
    // boundaries instead of wrapping from 0 to 11 (or 11 to 0).
    const next = Math.max(0, Math.min(11, capo + delta));
    if (next > 0) {
      setLastNonZeroCapo(next);
    }
    onChangeCapo(next);
  };

  // Manual update check feedback status
  const [checkStatus, setCheckStatus] = useState<
    "idle" | "checking" | "up_to_date" | "ready" | "unavailable"
  >(
    "idle",
  );

  // YouTube integration
  const youtubeSearchQuery = [song.title, song.artist].filter(Boolean).join(" ").trim();
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${
    encodeURIComponent(youtubeSearchQuery)
  }`;
  const hasCustomYoutubeUrl = Boolean(song.youtubeUrl && song.youtubeUrl.trim().length > 0);
  const youtubeTargetUrl = hasCustomYoutubeUrl ? song.youtubeUrl! : youtubeSearchUrl;

  const [isEditYoutubeOpen, setIsEditYoutubeOpen] = useState(false);
  const [inputYoutubeUrl, setInputYoutubeUrl] = useState(song.youtubeUrl || "");

  React.useEffect(() => {
    setInputYoutubeUrl(song.youtubeUrl || "");
  }, [song.id, song.youtubeUrl]);

  const handleSaveYoutubeUrl = (urlToSave?: string) => {
    const trimmed = (urlToSave !== undefined ? urlToSave : inputYoutubeUrl).trim();
    if (onUpdateSong) {
      onUpdateSong({
        ...song,
        youtubeUrl: trimmed.length > 0 ? trimmed : undefined,
      });
    }
    setIsEditYoutubeOpen(false);
  };

  const handleClearYoutubeUrl = () => {
    setInputYoutubeUrl("");
    if (onUpdateSong) {
      onUpdateSong({
        ...song,
        youtubeUrl: undefined,
      });
    }
    setIsEditYoutubeOpen(false);
  };

  const handleManualUpdateCheck = async () => {
    setCheckStatus("checking");
    const res = await checkForAppUpdate();
    if (res.hasUpdate) {
      setCheckStatus("ready");
    } else {
      setCheckStatus(res.unavailable ? "unavailable" : "up_to_date");
      setTimeout(() => setCheckStatus("idle"), 3000);
    }
  };

  return (
    <div
      className={`flex flex-col ${
        song.score ? "score-sheet max-w-5xl" : "max-w-2xl"
      } w-full mx-auto px-3 sm:px-4 pt-1.5 pb-32 text-zinc-100 ${className}`}
    >
      <header className="mb-2">
        <div className="sheet-title flex items-center justify-between gap-2 min-h-[50px]">
          <div className="min-w-0">
            <h1
              className="text-lg truncate font-bold tracking-tight text-zinc-50 leading-tight"
              title={song.title}
            >
              {song.title}
            </h1>
            <div className="flex items-center gap-2 text-sm leading-tight">
              {song.artist && <span className="truncate text-zinc-400">{song.artist}</span>}
              {keyLabel && <span className="shrink-0 text-amber-200">Key {keyLabel}</span>}
              {scoreTranspositionSemitones !== 0 && song.score && (
                <span className="shrink-0 text-amber-200">
                  {scoreTranspositionSemitones > 0 ? "+" : ""}
                  {scoreTranspositionSemitones} · original print
                </span>
              )}
              {!song.score && capo > 0 && (
                <span className="shrink-0 text-zinc-300">Capo {capo}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="tool-button shrink-0"
            aria-expanded={settings}
            aria-controls="playing-settings"
            onClick={() => {
              onPause?.();
              setSettings(!settings);
            }}
          >
            {settings ? "Done" : (
              <>
                <SlidersHorizontal size={16} />Setup
              </>
            )}
          </button>
        </div>
        <div
          id="playing-settings"
          hidden={!settings}
          className="border border-zinc-800 rounded-xl bg-zinc-900/70 p-3 mt-2 space-y-3 text-sm text-zinc-300"
        >
          <p className="font-semibold break-words">
            {song.title}
            {song.artist ? " · " + song.artist : ""}
            {!song.score && " · Capo: " + capo}
            {displayOriginalKey ? " · Key: " + displayOriginalKey : ""}
          </p>
          {onChangeCapo && (song.score
            ? (viewMode !== "guitar" && (
              <div className="flex flex-wrap gap-2 items-center">
                <button
                  type="button"
                  className="tool-square"
                  disabled={scoreTranspositionSemitones <= -11}
                  aria-label="Transpose down"
                  onClick={() => onChangeCapo(capo - 1)}
                >
                  −
                </button>
                <span className="text-base font-semibold tabular-nums">
                  Transpose {scoreTranspositionSemitones > 0 ? "+" : ""}
                  {scoreTranspositionSemitones}
                </span>
                <button
                  type="button"
                  className="tool-square"
                  disabled={scoreTranspositionSemitones >= 11}
                  aria-label="Transpose up"
                  onClick={() => onChangeCapo(capo + 1)}
                >
                  +
                </button>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => onChangeCapo(-(song.score?.transpositionSemitones ?? 0))}
                >
                  Reset
                </button>
                <p className="w-full text-zinc-400">
                  Changes the notes and buttons for this session. The print stays in its original
                  key.
                </p>
              </div>
            ))
            : (
              <div className="flex flex-wrap gap-1.5 items-center">
                <button
                  type="button"
                  className="tool-square"
                  disabled={capo <= 0}
                  aria-label="Decrease Capo"
                  onClick={() => handleStepCapo(-1)}
                >
                  −
                </button>
                <span className="text-base font-semibold px-1 tabular-nums">Capo {capo}</span>
                <button
                  type="button"
                  className="tool-square"
                  disabled={capo >= 11}
                  aria-label="Increase Capo"
                  onClick={() => handleStepCapo(1)}
                >
                  +
                </button>
                <button
                  type="button"
                  className={"tool-button " + (capo > 0 ? "text-amber-300" : "")}
                  onClick={handleToggleCapo}
                  aria-pressed={capo > 0}
                >
                  Capo {capo > 0 ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  className={"tool-button " + (capo !== defaultCapo ? "text-amber-300" : "")}
                  onClick={handleResetCapo}
                >
                  Reset ({defaultCapo})
                </button>
              </div>
            ))}
          <div className="grid gap-3 sm:grid-cols-2 min-w-0">
            <label>
              Note spelling
              <select
                aria-label="Note spelling"
                value={activeNoteSpelling}
                onChange={(e) => handleChangeNoteSpelling(e.target.value as NoteSpelling)}
                className="music-field mt-1"
              >
                <option value="auto">Auto · follow key</option>
                <option value="flats" title="Spell accidentals as flats">♭ Flats</option>
                <option value="sharps" title="Spell accidentals as sharps">♯ Sharps</option>
              </select>
            </label>
            {(viewMode === "stradella" || viewMode === "dual") && (
              <>
                <label>
                  Groove: left-hand practice
                  <select
                    value={groove}
                    aria-label="Select Stradella Accompaniment Groove"
                    onChange={(e) => handleSelectGroove(e.target.value as StradellaGrooveType)}
                    className="music-field mt-1"
                  >
                    {STRADELLA_GROOVES.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </label>
                {!song.score && viewMode === "stradella" && (
                  <label>
                    Left-hand display
                    <select
                      className="music-field mt-1"
                      value={stradellaDisplayMode}
                      onChange={(e) =>
                        handleToggleStradellaDisplayMode(e.target.value as StradellaDisplayMode)}
                    >
                      <option value="badges">Badges</option>
                      <option value="line_cards">Cards</option>
                      <option value="micro_badges">Micro grids</option>
                    </select>
                  </label>
                )}
              </>
            )}
            {(viewMode === "cba" || viewMode === "dual") && (
              <>
                <label>
                  C-system fingering
                  <select
                    className="music-field mt-1"
                    value={cbaGripMode}
                    onChange={(e) => handleToggleGripMode(e.target.value as typeof cbaGripMode)}
                  >
                    <option value="root_3row">3-Row</option>
                    <option value="root_5row">5-Row</option>
                    <option value="voice_led">5-Row · Voice-Led</option>
                  </select>
                </label>
                {!song.score && viewMode === "cba" && (
                  <label>
                    Right-hand display
                    <select
                      className="music-field mt-1"
                      value={cbaDisplayMode}
                      onChange={(e) => handleToggleDisplayMode(e.target.value as CbaDisplayMode)}
                    >
                      <option value="badges">Badges</option>
                      <option value="line_cards">Cards</option>
                      <option value="micro_badges">Micro grids</option>
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className="tool-button self-end"
                  onClick={handleToggleJamFills}
                  aria-pressed={jamFills}
                >
                  Jam Fills · {jamFills ? "On" : "Off"}
                </button>
              </>
            )}
            {viewMode === "guitar" && <span>Original Chords · as written</span>}
          </div>
          <div className="flex flex-wrap gap-1.5 [&_a]:min-h-[44px] [&_button]:min-h-[44px] [&_button]:min-w-[44px]">
            {song.sourceUrl && (
              <a
                href={song.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-mono border border-zinc-800 hover:border-zinc-700 transition-colors shrink-0 cursor-pointer"
                title={`Open original source tab: ${song.sourceUrl}`}
              >
                <span>Source</span>
                <ExternalLink className="w-3 h-3 text-zinc-400" />
              </a>
            )}

            {/* YouTube Action Badge */}
            <a
              href={youtubeTargetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all shrink-0 cursor-pointer shadow-xs ${
                hasCustomYoutubeUrl
                  ? "bg-red-950/80 hover:bg-red-900 border border-red-700/80 text-red-200 shadow-red-950/40"
                  : "bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white"
              }`}
              title={hasCustomYoutubeUrl
                ? `Watch linked YouTube video: ${song.youtubeUrl}`
                : `Search YouTube: "${youtubeSearchQuery}"`}
              aria-label={hasCustomYoutubeUrl ? "Watch on YouTube" : "Search on YouTube"}
            >
              <YouTubeIcon
                className={`w-3.5 h-3.5 ${hasCustomYoutubeUrl ? "text-red-500" : "text-red-400"}`}
              />
              <span>{hasCustomYoutubeUrl ? "YouTube" : "Search YT"}</span>
              <ExternalLink className="w-3 h-3 text-zinc-400" />
            </a>

            {/* Link / Edit Button */}
            {onUpdateSong && (
              <button
                type="button"
                onClick={() => setIsEditYoutubeOpen(true)}
                className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                  hasCustomYoutubeUrl
                    ? "bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-amber-400 hover:text-amber-300"
                    : "bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                }`}
                title={hasCustomYoutubeUrl
                  ? "Edit or remove linked YouTube URL"
                  : "Attach specific YouTube video URL"}
                aria-label="Edit YouTube Link"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            className="main-action w-full"
            onClick={() => {
              setSettings(false);
              window.scrollTo(0, 0);
            }}
          >
            Back to sheet
          </button>
        </div>
      </header>

      {/* Fallback 5-Row Grips preview if song has no section headers and badges mode is selected */}
      {viewMode === "cba" && cbaDisplayMode === "badges" && sectionChordsMap.size === 0 &&
        allSongChords.length > 0 && (
        <div className="mb-4 p-2.5 bg-zinc-900/60 border border-zinc-800 rounded-xl flex flex-col gap-1.5">
          <span className="text-[10px] font-bold text-zinc-400 font-mono uppercase tracking-wider">
            5-Row CBA Grips in Song:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto">
            {allSongChords.map((chord, cIdx) => (
              <CbaMiniCard
                key={`top-cba-${cIdx}`}
                chord={chord}
                onSelectChord={onSelectChord}
                fontSizeClass={fontSizeClass}
                jamFillsEnabled={jamFills}
                noteSpelling={activeNoteSpelling}
                active={isChordActive(chord, selectedChord)}
              />
            ))}
          </div>
        </div>
      )}

      {song.score && (scoreRoute || scoreGuidanceBlocked) && (
        <ScorePlayer
          key={song.id}
          score={song.score}
          visits={scoreMeasures}
          index={scorePerformanceIndex}
          offset={scoreOffset ? rationalToNumber(scoreOffset) : 0}
          progress={scoreProgress ?? 0}
          playing={scoreIsPlaying}
          countIn={scoreCountInBeats}
          looping={scoreLoopEnabled}
          blocked={scoreGuidanceBlocked}
          mode={viewMode}
          spell={scoreSpelling}
          transpose={scoreTranspositionSemitones}
          harmonies={scoreHarmonyByPerformance}
          paths={scoreMelodySteps}
          onSelectChord={onSelectChord}
          onUpdate={onUpdateSong ? handleUpdateScoreDocument : undefined}
          onNext={onScoreNextMeasure}
          onPrevious={onScorePreviousMeasure}
          onLoop={onToggleScoreLoop}
          onSeek={onSeek}
          onPause={onPause}
          onRelink={handleRelinkPhoto}
        />
      )}

      {/* Lead Sheet Main Content */}
      <main className="space-y-1">
        {renderedLines.map((line, idx) => (
          <LineRenderer
            key={`line-${idx}`}
            line={line}
            viewMode={viewMode}
            cbaDisplayMode={cbaDisplayMode}
            stradellaDisplayMode={stradellaDisplayMode}
            jamFillsEnabled={jamFills}
            noteSpelling={activeNoteSpelling}
            onSelectChord={onSelectChord}
            selectedChord={selectedChord}
            fontSizeClass={fontSizeClass}
            sectionChords={cbaDisplayMode === "badges" ? sectionChordsMap.get(idx) : undefined}
          />
        ))}
      </main>

      {/* Commit Hash & Build Info Footer */}
      <footer className="mt-8 pt-4 border-t border-zinc-850 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400 select-none">
        <span>Accordion Lead Sheet Companion</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleManualUpdateCheck}
            className="min-h-[44px] px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-all active:scale-95 cursor-pointer flex items-center gap-1 text-[10px]"
            title="Check for PWA updates immediately"
          >
            <RefreshCw
              className={`w-3 h-3 ${
                checkStatus === "checking" ? "animate-spin text-blue-400" : ""
              }`}
            />
            <span>
              {checkStatus === "checking"
                ? "Checking..."
                : checkStatus === "up_to_date"
                ? "✓ Up to date"
                : checkStatus === "ready"
                ? "Update ready"
                : checkStatus === "unavailable"
                ? "Can’t check now"
                : "Check for Update"}
            </span>
          </button>
          {COMMIT_URL && COMMIT_HASH !== "dev"
            ? (
              <a
                href={COMMIT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-zinc-300 underline underline-offset-2 transition-colors cursor-pointer"
                title={`View commit ${COMMIT_HASH} on GitHub`}
              >
                build: {COMMIT_HASH}
              </a>
            )
            : <span>build: {COMMIT_HASH}</span>}
        </div>
      </footer>

      {/* Edit YouTube Link Modal */}
      {isEditYoutubeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => setIsEditYoutubeOpen(false)}
        >
          <div
            className="relative w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <YouTubeIcon className="w-5 h-5 text-red-500" />
                <h2 className="text-sm font-bold text-white tracking-tight">
                  {hasCustomYoutubeUrl ? "Edit YouTube Link" : "Link YouTube Video"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsEditYoutubeOpen(false)}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-all cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-3.5">
              <div>
                <div className="text-xs font-bold text-zinc-200 truncate">
                  {song.title}
                </div>
                {song.artist && (
                  <div className="text-[11px] text-zinc-400 font-mono">
                    by {song.artist}
                  </div>
                )}
              </div>

              {/* Quick Search Shortcut */}
              <div className="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs space-y-1.5">
                <div className="text-zinc-400 text-[11px] flex items-center gap-1">
                  <Search className="w-3 h-3 text-zinc-500" />
                  <span>Need to find the video first?</span>
                </div>
                <a
                  href={youtubeSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300 font-mono text-[11px] underline underline-offset-2 break-all"
                >
                  <span>Search "{youtubeSearchQuery}" on YouTube</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>

              {/* URL Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveYoutubeUrl();
                }}
                className="space-y-1.5"
              >
                <label className="text-xs font-semibold text-zinc-300 block">
                  YouTube Video URL:
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={inputYoutubeUrl}
                    onChange={(e) => setInputYoutubeUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-100 placeholder-zinc-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500 font-mono"
                    autoFocus
                  />
                  {inputYoutubeUrl && (
                    <button
                      type="button"
                      onClick={() => setInputYoutubeUrl("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs"
                      aria-label="Clear input"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-zinc-500">
                  Paste any YouTube video or backing track link to attach it directly to this song.
                </p>
              </form>
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-zinc-800 flex items-center justify-between bg-zinc-900/40">
              {hasCustomYoutubeUrl
                ? (
                  <button
                    type="button"
                    onClick={handleClearYoutubeUrl}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/80 border border-zinc-800 hover:border-rose-700/60 text-zinc-400 hover:text-rose-300 text-xs font-medium transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Link</span>
                  </button>
                )
                : <div />}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditYoutubeOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-medium transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveYoutubeUrl()}
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  Save Link
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
