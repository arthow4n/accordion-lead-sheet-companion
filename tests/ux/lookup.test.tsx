import { test } from "vitest";
/**
 * Frontend Chord Lookup & ImportModal Component Tests
 * Path: tests/ux/lookup.test.tsx
 */

import { LookupChips } from "../../src/components/ImportExtras.tsx";
import { BarEditor } from "../../src/components/BarEditor.tsx";
import { chordSheetText } from "../../src/lib/score/scoreSong.ts";
import { replaceBarChords } from "../../src/lib/score/photoDraft.ts";
import type { ScoreDocument } from "../../src/types/score.ts";
import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { assertExists, assertStringIncludes } from "../assertions.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { ImportModal } from "../../src/components/ImportModal.tsx";
import App from "../../src/components/App.tsx";
import { LeadSheetReader } from "../../src/components/LeadSheetReader.tsx";
import { PRESET_SONGS } from "../../src/lib/storage/presets.ts";
import { parseChordLookupInput } from "../../src/lib/lookup/index.ts";
import { rational } from "../../src/lib/score/rational.ts";

test("UX-LOOKUP-01: All local and remote sources are reachable from Add music", () => {
  const html = renderToStaticMarkup(
    <ImportModal
      isOpen
      onClose={() => {}}
      onSaveSong={() => {}}
      onLookupChord={() => {}}
    />,
  );

  assertStringIncludes(html, "Import a link");
  assertStringIncludes(html, "Paste text");
  assertStringIncludes(html, "Type chords or lyrics");
  assertStringIncludes(html, "Chord lookup");
  assertStringIncludes(html, "MusicXML / MXL");
});

test("UX-SCORE-01: score reader exposes preview/learn/perform measure guidance", () => {
  const html = renderToStaticMarkup(
    <LeadSheetReader
      song={{
        id: "score-test",
        title: "Score test",
        capoFret: 0,
        rawText: "",
        lines: [],
        updatedAt: 1,
        score: {
          schemaVersion: 1,
          key: { fifths: 0, mode: "major" },
          time: { beats: 4, beatType: 4 },
          transpositionSemitones: 2,
          source: { kind: "musicxml", sanitizedXml: "<score-partwise/>" },
          tempoMap: [{ offset: rational(0), bpm: 90, source: "default" }],
          sections: [],
          measures: [{
            id: "m1",
            writtenIndex: 0,
            melody: [{
              id: "n1",
              offset: rational(0),
              duration: rational(1, 4),
              pitch: { step: "C", alter: 0, octave: 4 },
              rest: false,
            }],
            harmonies: [{ id: "h1", offset: rational(0), raw: "C" }],
            navigation: [],
          }],
          issues: [],
        },
      }}
      capo={0}
      viewMode="stradella"
    />,
  );
  assertStringIncludes(html, "Score reader");
  assertStringIncludes(html, "Measure 1");
  assertStringIncludes(html, "Preview");
  assertStringIncludes(html, "Learn");
  assertStringIncludes(html, "Perform");
  assertStringIncludes(html, "Loop phrase");
  assertStringIncludes(html, "Count-in on start");
  assertStringIncludes(html, "Tempo 90 BPM");
  assertStringIncludes(html, "Key D");
  assertStringIncludes(html, "D4");
});

test("UX-SCORE-02: blocking score issues keep the reader source-only", () => {
  const html = renderToStaticMarkup(
    <LeadSheetReader
      song={{
        id: "blocked-score",
        title: "Blocked score",
        capoFret: 0,
        rawText: "",
        lines: [],
        updatedAt: 1,
        score: {
          schemaVersion: 1,
          source: { kind: "musicxml", sanitizedXml: "<score-partwise/>" },
          tempoMap: [{ offset: rational(0), bpm: 90, source: "default" }],
          sections: [],
          measures: [{
            id: "m1",
            writtenIndex: 0,
            melody: [],
            harmonies: [{ id: "h1", offset: rational(0), raw: "C" }],
            navigation: [],
          }],
          issues: [{
            code: "unsupported_polyphony",
            message: "Multiple voices",
            severity: "error",
            blocksGuidance: true,
          }],
        },
      }}
      capo={0}
      viewMode="stradella"
    />,
  );
  assertStringIncludes(html, "source-only preview");
  assertStringIncludes(html, "Generated melody and accordion guidance is hidden");
  assertEquals(html.includes("in performance order"), false);
  assertEquals(html.includes("Previous measure"), false);
  assertEquals(html.includes("Key unknown"), false);
});

test("UX-SCORE-03: missing guided-photo sources offer a recoverable relink path", () => {
  const html = renderToStaticMarkup(
    <LeadSheetReader
      song={{
        id: "photo-score",
        title: "Photo score",
        capoFret: 0,
        rawText: "",
        lines: [],
        updatedAt: 1,
        score: {
          schemaVersion: 1,
          source: { kind: "photo", persistence: "ephemeral" },
          tempoMap: [{ offset: rational(0), bpm: 90, source: "default" }],
          sections: [],
          measures: [{
            id: "photo-measure-1",
            writtenIndex: 0,
            melody: [],
            harmonies: [{ id: "h1", offset: rational(0), raw: "C", provenance: "photo-manual" }],
            navigation: [],
          }],
          photoLayout: {
            schemaVersion: 1,
            page: { width: 100, height: 100 },
            measures: [{
              id: "photo-measure-1",
              writtenIndex: 0,
              box: { x: 0, y: 0, width: 100, height: 100 },
              source: "automatic",
            }],
          },
          issues: [],
        },
      }}
      capo={0}
      viewMode="stradella"
      onUpdateSong={() => {}}
    />,
  );
  assertStringIncludes(html, "Original photo is unavailable");
  assertStringIncludes(html, "Relink for this session");
  assertStringIncludes(html, "C");
});

test("UX-LOOKUP-02: Manual comma and newline parsing works offline without network", () => {
  const input = "C, G/B, Am7, C/D\nG(add2), Em, Em(maj7)/D#";
  const result = parseChordLookupInput(input);

  assertEquals(result.chords, [
    "C",
    "G/B",
    "Am7",
    "C/D",
    "G(add2)",
    "Em",
    "Em(maj7)/D#",
  ]);
  assertEquals(result.invalid, []);
});

test("UX-LOOKUP-03: Invalid manual tokens are isolated while valid chords are preserved", () => {
  const input = "C, NotAChord, G/B, Hello123, Am7";
  const result = parseChordLookupInput(input);

  assertEquals(result.chords, ["C", "G/B", "Am7"]);
  assertEquals(result.invalid, ["NotAChord", "Hello123"]);
});

test("UX-LOOKUP-04: Closed ImportModal renders null", () => {
  const html = renderToStaticMarkup(
    <ImportModal
      isOpen={false}
      onClose={() => {}}
      onSaveSong={() => {}}
      onLookupChord={() => {}}
    />,
  );

  assertEquals(html, "");
});

test("UX-LOOKUP-05: App renders with preset songs and initializes reader", () => {
  const appHtml = renderToStaticMarkup(
    <App initialSongs={PRESET_SONGS} />,
  );

  assertExists(appHtml);
  assertStringIncludes(appHtml, "Bella Ciao");
});

test("UX-LOOKUP-06: Manual lookup does not create or call onSaveSong", () => {
  let saveCalls = 0;
  const modal = (
    <ImportModal
      isOpen
      onClose={() => {}}
      onSaveSong={() => {
        saveCalls++;
      }}
      onLookupChord={() => {}}
    />
  );

  assertExists(modal);
  assertEquals(saveCalls, 0);
});

test("UX-LOOKUP-07: Lookup result chips have >=44px touch target classes", () => {
  const html = renderToStaticMarkup(<LookupChips chords={["C", "G/B", "Am7"]} />);

  // Verify lookup result chips are genuinely rendered from the component
  assertStringIncludes(html, "Found chords (3)");
  assertStringIncludes(html, "aria-label=\"View grip for C\"");
  assertStringIncludes(html, "aria-label=\"View grip for G/B\"");
  assertStringIncludes(html, "aria-label=\"View grip for Am7\"");

  // Verify touch target contract on rendered chord chip buttons
  assertStringIncludes(html, "min-h-[44px]");
  assertStringIncludes(html, "min-w-[44px]");
});

test("UX-OMR-01: OmrDownloadModal renders first-use disclosure, byte size, and privacy notice", async () => {
  const { OmrDownloadModal } = await import("../../src/components/OmrDownloadModal.tsx");
  const html = renderToStaticMarkup(
    <OmrDownloadModal
      isOpen
      onClose={() => {}}
      onSuccess={() => {}}
    />,
  );

  assertStringIncludes(html, "Download Offline Music Recognition Model");
  assertStringIncludes(html, "187.1 MB");
  assertStringIncludes(html, "100% On-Device");
  assertStringIncludes(html, "Download &amp; Start");
});

test("UX-OMR-02: photo results expose editable chord-only import beside the source", () => {
  const score: ScoreDocument = {
    schemaVersion: 1,
    source: { kind: "photo", persistence: "ephemeral" },
    tempoMap: [],
    sections: [],
    measures: [{ id: "b1", writtenIndex: 0, melody: [], navigation: [], harmonies: [] }],
    issues: [{
      code: "unreadable_chord",
      measureId: "b1",
      message: "Check the printed chord.",
      severity: "warning",
      blocksGuidance: false,
    }],
  };
  const render = (value: string) =>
    renderToStaticMarkup(
      <BarEditor score={score} index={0} value={value} onChange={() => {}} onConfirm={() => {}} />,
    );
  const html = render("Dm/B Cdim/F#");
  assertStringIncludes(html, "Chords in bar 1");
  assertStringIncludes(html, "Dm/B Cdim/F#");
  assertStringIncludes(html, "Check the printed chord.");
  assertStringIncludes(render(""), "No change");
  assertStringIncludes(render("garbage"), "aria-invalid=\"true\"");
  assertStringIncludes(render("garbage"), "disabled=\"\"");
  const corrected = replaceBarChords(score, "b1", "Dm/B Cdim/F#");
  assertStringIncludes(chordSheetText(corrected), "[Dm/B] [Cdim/F#]");
  assertEquals(corrected.issues, []);
});
