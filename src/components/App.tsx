import React, { useEffect, useMemo, useState } from "react";
import type {
  AccordionSize,
  ChordDetail,
  LeadSheetSong,
  NoteSpelling,
  ViewMode,
} from "../types/index.ts";
import {
  deleteSong,
  exportSongbook,
  importSongbook,
  initPresets,
  saveSong,
} from "../lib/storage/songbook.ts";
import { PRESET_SONGS } from "../lib/storage/presets.ts";
import { useWakeLock } from "../hooks/useWakeLock.ts";
import { useAutoScroll } from "../hooks/useAutoScroll.ts";
import { usePedalNavigation } from "../hooks/usePedalNavigation.ts";
import { useScorePlayback } from "../hooks/useScorePlayback.ts";
import { expandPerformanceRoute } from "../lib/score/navigation.ts";
import { CapoBar } from "./CapoBar.tsx";
import { LeadSheetReader } from "./LeadSheetReader.tsx";
import { MiniGripDrawer } from "./MiniGripDrawer.tsx";
import { SongbookDrawer } from "./SongbookDrawer.tsx";
import { AutoScrollFooter } from "./AutoScrollFooter.tsx";
import { ImportModal } from "./ImportModal.tsx";
import { UpdateToast } from "./UpdateToast.tsx";

import {
  getInitialSong,
  getInitialViewMode,
  getLastPersistedNoteSpelling,
  getSongFromUrl,
  getViewModeFromUrl,
  persistLastSongId,
  persistLastViewMode,
  persistNoteSpelling,
  updateAppUrl,
} from "../lib/storage/urlState.ts";

interface AppProps {
  initialSongs?: LeadSheetSong[];
  startAdding?: boolean;
  storageWarning?: boolean;
}

export default function App(
  { initialSongs = PRESET_SONGS, startAdding = false, storageWarning = false }: AppProps = {},
): React.JSX.Element {
  const availableSongs = initialSongs.length > 0 ? initialSongs : PRESET_SONGS;
  const [songs, setSongs] = useState<LeadSheetSong[]>(availableSongs);
  // URL resolution also remembers the selected song and view. Do it once,
  // never on each playback frame or while previewing an unsaved scan.
  const [currentSong, setCurrentSong] = useState<LeadSheetSong>(() =>
    getInitialSong(availableSongs)
  );
  const [capo, setCapo] = useState<number>(currentSong?.capoFret ?? currentSong?.capo ?? 0);
  const [viewMode, setViewMode] = useState<ViewMode>(() => getInitialViewMode(currentSong));
  const [noteSpelling, setNoteSpelling] = useState<NoteSpelling>(() =>
    getLastPersistedNoteSpelling()
  );
  const [fontSizeClass, setFontSizeClass] = useState<string>("text-base");
  const [accordionSize] = useState<AccordionSize>("120-bass");
  const [activeChord, setActiveChord] = useState<ChordDetail | string | null>(null);

  const [home, setHome] = useState(startAdding);
  const [isSongbookOpen, setIsSongbookOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string>();
  const temporary = !!previewId && previewId === currentSong.id;
  const [lookup, setLookup] = useState(false);

  // Hardware Hook 1: Screen Wake Lock
  const wakeLock = useWakeLock(true);

  // Hardware Hook 2: rAF Smooth Auto-Scroller
  const autoScroll = useAutoScroll({
    speedMultiplier: 1.0,
    autoResumeDelayMs: 3500,
  });

  const scoreHasBlockingIssues = Boolean(
    currentSong?.score?.issues.some((issue) => issue.blocksGuidance && issue.severity === "error"),
  );
  const scoreRoute = useMemo(
    () =>
      currentSong?.score && !scoreHasBlockingIssues
        ? expandPerformanceRoute(currentSong.score)
        : null,
    [currentSong?.score, scoreHasBlockingIssues],
  );
  const scoreGuidanceBlocked = Boolean(
    scoreHasBlockingIssues ||
      scoreRoute?.issues.some((issue) => issue.blocksGuidance && issue.severity === "error"),
  );
  const scorePlayback = useScorePlayback(
    scoreGuidanceBlocked ? undefined : currentSong?.score,
    currentSong.id,
  );
  const isPageOnly = currentSong.score?.source.kind === "photo" &&
    currentSong.score.measures.length === 1 && !currentSong.score.measures[0].melody.length &&
    !currentSong.score.measures[0].harmonies.length;
  const isScoreMode = Boolean(currentSong?.score && !isPageOnly);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        autoScroll.stop();
        scorePlayback.stop();
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [autoScroll.stop, scorePlayback.stop]);

  // Hardware Hook 3: Bluetooth Pedal Navigation
  usePedalNavigation({
    scrollFraction: 0.8,
    enabled: !home && !isImportOpen && !isSongbookOpen && !activeChord,
    onPageTurn: isScoreMode && !scoreGuidanceBlocked
      ? (direction) =>
        direction === "down" ? scorePlayback.nextMeasure() : scorePlayback.previousMeasure()
      : undefined,
  });

  // Synchronize URL and persistence with active song and view mode
  useEffect(() => {
    if (!home && currentSong?.id && !temporary) {
      updateAppUrl(currentSong, viewMode);
      persistLastSongId(currentSong.id);
      persistLastViewMode(viewMode);
    }
  }, [currentSong?.id, viewMode, temporary, home]);

  // Handle browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const targetSong = getSongFromUrl(songs);
      const targetView = getViewModeFromUrl();
      if (targetSong && targetSong.id !== currentSong.id) {
        setHome(false);
        setPreviewId(undefined);
        setCurrentSong(targetSong);
        setCapo(targetSong.capoFret ?? targetSong.capo ?? 0);
        persistLastSongId(targetSong.id);
      }
      if (targetView && targetView !== viewMode) {
        setViewMode(targetView);
        persistLastViewMode(targetView);
      }
    };
    if (typeof globalThis.addEventListener !== "undefined") {
      globalThis.addEventListener("popstate", handlePopState);
      return () => globalThis.removeEventListener("popstate", handlePopState);
    }
  }, [songs, currentSong.id, viewMode]);

  const handleChangeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    persistLastViewMode(mode);
    if (!temporary) updateAppUrl(currentSong, mode);
  };

  const handleChangeNoteSpelling = (spelling: NoteSpelling) => {
    setNoteSpelling(spelling);
    persistNoteSpelling(spelling);
  };

  const handleSelectSong = (song: LeadSheetSong) => {
    setHome(false);
    setPreviewId(undefined);
    setCurrentSong(song);
    setCapo(song.capoFret ?? song.capo ?? 0);
    if (song.viewMode && !getViewModeFromUrl()) {
      setViewMode(song.viewMode);
      persistLastViewMode(song.viewMode);
      updateAppUrl(song, song.viewMode);
    } else {
      updateAppUrl(song, viewMode);
    }
    persistLastSongId(song.id);
    autoScroll.stop();
    autoScroll.scrollToTop();
    scorePlayback.reset();
  };

  const handleDeleteSong = async (id: string) => {
    const updated = await deleteSong(id);
    setSongs(updated);
    if (currentSong.id === id) {
      if (updated.length) handleSelectSong(updated[0]);
      else {
        setHome(true);
        setPreviewId(undefined);
        updateAppUrl(undefined, viewMode);
      }
    }
  };

  const handleResetPresets = async () => {
    const reset = await initPresets(true);
    setSongs(reset);
    const selected = reset.find((song) => song.id === currentSong.id);
    if (selected && !home) setCurrentSong(selected);
  };

  const handleExportSongbook = async () => {
    try {
      const json = await exportSongbook();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `accordion_songbook_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      throw new Error("Couldn’t export your songbook.", { cause: err });
    }
  };

  const handleImportSongbook = async (jsonString: string) => {
    const imported = await importSongbook(jsonString, "merge");
    setSongs(imported);
    const previousIds = new Set(songs.map((song) => song.id));
    const selected = imported.find((song) => !previousIds.has(song.id)) ??
      imported.find((song) => song.id === currentSong.id);
    if (selected) handleSelectSong(selected);
  };

  const handleSaveImportedSong = async (song: LeadSheetSong) => {
    setSongs(await saveSong(song));
    handleSelectSong(song);
  };

  const handleUpdateSong = async (song: LeadSheetSong) => {
    if (temporary) {
      setCurrentSong(song);
      return;
    }
    setSongs(await saveSong(song));
    setCurrentSong(song);
  };

  const handleLookupChord = (chord: string) => {
    setLookup(true);
    if (autoScroll.isPlaying) {
      autoScroll.stop();
    }
    if (scorePlayback.isPlaying) scorePlayback.stop();
    setActiveChord(chord);
  };

  const pauseForOverlay = () => {
    autoScroll.stop();
    scorePlayback.stop();
    setActiveChord(null);
  };

  return (
    <div className="flex flex-col min-h-screen bg-black text-zinc-100 selection:bg-blue-600 selection:text-white font-sans antialiased">
      {!home && (
        <>
          {/* Sticky Top Capo & View Mode Bar */}
          <CapoBar
            className={currentSong?.score ? "score-nav" : ""}
            capo={capo}
            onChangeCapo={setCapo}
            viewMode={viewMode}
            onChangeViewMode={handleChangeViewMode}
            originalKey={currentSong?.originalKey}
            soundingKey={currentSong?.soundingKey}
            onOpenSongbook={() => {
              pauseForOverlay();
              setIsSongbookOpen(true);
            }}
            onOpenImport={() => {
              pauseForOverlay();
              setIsImportOpen(true);
            }}
            wakeLockActive={wakeLock.isActive}
            onToggleWakeLock={wakeLock.toggle}
          />

          {/* Main Lead Sheet Reader */}
          <main className="flex-1 w-full">
            {currentSong
              ? (
                <LeadSheetReader
                  song={currentSong}
                  capo={capo}
                  viewMode={viewMode}
                  noteSpelling={noteSpelling}
                  onChangeNoteSpelling={handleChangeNoteSpelling}
                  onChangeCapo={setCapo}
                  onUpdateSong={handleUpdateSong}
                  fontSizeClass={fontSizeClass}
                  accordionSize={accordionSize}
                  onSelectChord={(chord) => {
                    setLookup(false);
                    // Pause scrolling when inspecting a chord grip
                    if (autoScroll.isPlaying) {
                      autoScroll.stop();
                    }
                    if (scorePlayback.isPlaying) scorePlayback.stop();
                    setActiveChord(chord);
                  }}
                  selectedChord={activeChord}
                  scorePerformanceIndex={scorePlayback.performanceIndex}
                  scoreOffset={scorePlayback.cursor?.offset}
                  scoreProgress={scorePlayback.progress}
                  onSeek={scorePlayback.seek}
                  onPause={pauseForOverlay}
                  scoreIsPlaying={scorePlayback.isPlaying}
                  scoreCountInBeats={scorePlayback.countInBeats}
                  scoreLoopEnabled={scorePlayback.loopEnabled}
                  onScoreNextMeasure={scorePlayback.nextMeasure}
                  onScorePreviousMeasure={scorePlayback.previousMeasure}
                  onToggleScoreLoop={scorePlayback.toggleLoop}
                />
              )
              : (
                <div className="p-12 text-center text-zinc-500 text-sm">
                  No song selected. Open the songbook to select or import a lead sheet.
                </div>
              )}
          </main>

          {/* Sticky Bottom Auto-Scroll Footer */}
          <AutoScrollFooter
            isPlaying={isScoreMode ? scorePlayback.isPlaying : autoScroll.isPlaying}
            isTouchPaused={isScoreMode ? scorePlayback.isTouchPaused : autoScroll.isTouchPaused}
            speed={isScoreMode ? scorePlayback.speed : autoScroll.speed}
            onTogglePlay={isScoreMode
              ? () => {
                if (!scorePlayback.isPlaying) {
                  window.scrollTo(0, 0);
                }
                scorePlayback.toggle();
              }
              : autoScroll.toggle}
            onChangeSpeed={isScoreMode ? scorePlayback.setSpeed : autoScroll.setSpeed}
            onScrollToTop={isScoreMode
              ? () => {
                scorePlayback.reset();
                window.scrollTo(0, 0);
              }
              : autoScroll.scrollToTop}
            onScrollToBottom={autoScroll.scrollToBottom}
            fontSizeClass={fontSizeClass}
            onChangeFontSize={setFontSizeClass}
            mode={isScoreMode ? "score" : "scroll"}
            onPrevious={scorePlayback.previousMeasure}
            onNext={scorePlayback.nextMeasure}
            hasPrevious={scorePlayback.performanceIndex > 0}
            hasNext={scorePlayback.performanceIndex + 1 < (scoreRoute?.measures.length ?? 0)}
            paced={isScoreMode && scorePlayback.paced}
            disabled={isScoreMode && scoreGuidanceBlocked}
          />
        </>
      )}
      <MiniGripDrawer
        isOpen={Boolean(activeChord)}
        onClose={() => setActiveChord(null)}
        chord={activeChord}
        score={!lookup && !!currentSong.score}
        capo={lookup ? 0 : capo}
        viewMode={lookup || viewMode === "guitar" ? "dual" : viewMode}
        accordionSize={accordionSize}
        noteSpelling={noteSpelling}
      />

      {/* Offline Songbook Slide-Over Drawer */}
      <SongbookDrawer
        isOpen={isSongbookOpen}
        onClose={() => setIsSongbookOpen(false)}
        songs={songs}
        activeSongId={home ? undefined : currentSong?.id}
        onSelectSong={handleSelectSong}
        onDeleteSong={handleDeleteSong}
        onResetPresets={handleResetPresets}
        onExportSongbook={handleExportSongbook}
        onImportSongbook={handleImportSongbook}
        onNewSong={() => {
          setIsSongbookOpen(false);
          setIsImportOpen(true);
        }}
      />

      {/* Import Lead Sheet Modal */}
      <ImportModal
        isOpen={isImportOpen || (home && !isSongbookOpen)}
        onOpenSongs={home
          ? () => {
            setIsImportOpen(false);
            setIsSongbookOpen(true);
          }
          : undefined}
        storageWarning={storageWarning}
        onClose={() => setIsImportOpen(false)}
        onSaveSong={handleSaveImportedSong}
        onLookupChord={handleLookupChord}
        onPreview={(song) => {
          setHome(false);
          setPreviewId(song.id);
          setCurrentSong(song);
          setCapo(0);
          scorePlayback.reset();
          autoScroll.scrollToTop();
        }}
      />

      {/* Floating PWA Update Ready Toast */}
      <UpdateToast
        defer={autoScroll.isPlaying || scorePlayback.isPlaying || temporary || isImportOpen || home}
      />
    </div>
  );
}
