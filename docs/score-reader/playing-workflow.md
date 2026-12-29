# From a page to the music stand

Observed 29 December 2026 in local Chrome for Testing on Linux. See the [player instructions](../../README.md)
for the controls. **Use MusicXML for reliable event timing when available.** For a photograph,
get the original bars on the stand first. Use the printed melody if the optional model cannot
support a right-hand reading. Automatic transcription has not met the full photograph release
criteria in the [decision log](decision-log.md).

## Why these choices

- In a lead sheet the location of a change matters. Harmony can continue until another symbol
  appears, and lyrics help locate the player in the form. Keep repeated symbols in order, keep
  chords over their words and retain a separate indication of the previous chord when a photo
  has a gap. A missing mark in a photograph can also be a recognition error.
  [Berklee on lead sheets](https://www.berklee.edu/news/why-lead-sheets)
- Players look ahead by a variable distance. Leave both the current and upcoming bars in stable
  positions, with less detail for performance. Allow manual advance and looping. A regular timed
  turn is useful only when the player knows how long each bar takes.
  [Review of eye-hand span](https://pmc.ncbi.nlm.nih.gov/articles/PMC8612695/),
  [forScore half-page turns](https://forscore.co/kb/half-page-turns/),
  [forScore automatic turns](https://forscore.co/kb/autoturn/)
- For Stradella, show the bass and chord buttons separately, including counter-bass placement.
  On the treble side, prefer a row and suggested finger for a known melody note. When only
  harmony is available, show the chord grip. Suppress fingering for unverified note estimates.
  [Stradella combinations](https://georgewhitfield.co.uk/chord-combinations-on-stradella-basses/),
  [C-system layout](https://www.accordionwise.com/playing_chromatic_accordion.html)

## What failed and what changed

With the original app (`9df1127`) a 360×740 viewport overflowed to 377 px. A photo was under
lookup. On a clean original 12-bar study, the geometry pass found 17 boxes. The melody model
reported 12 bars, dropped the sharp from a slash bass and raised no issue. Correcting the separate
text preview still saved the wrong bass in the structured score. The first playing cue started
more than 3,000 px down the document, after a gallery of crops.

- Whole-page text OCR also read staff material as letters. A free list loses which bar a mark
  came from. A melody-first approach took tens of seconds, a large model download and still
  produced confidently wrong accidentals.
- The default local pass now tracks staff lines, groups connected staves, follows barlines and
  compares ink above the upper staff with rendered chord shapes. It needs no model download.
  A line and its tilted crops share geometry. Common printed symbols are the target. Fonts,
  tight spacing, handwriting, faint alterations and dense arrangements can defeat this method.
- Check the page outlines before trusting order. Split or join a bad barline, edit a single
  change or paste several bars. A confirmed blank stays blank. Repeated changes stay repeated.
  Rerunning the optional melody reader preserves those corrections. A conflicting count on one
  line prevents placing that line's pitches into the wrong bars. Ordered chords without onsets
  have no beat labels. Changes to a score are saved in that score. Export to text is explicit.

## Reproducible browser checks

Run `npm ci` with the pinned Node version, then `npm run build` and `npm run pages:build`.
With `agent-browser` and Chrome installed, run `npm run audit:photos`, `npm run audit:ui`,
`npm run audit:stress` and `npm run audit:stress:m3`. Each runs in a disposable session.
The model execution smoke test (`npm run test:omr`) needs the two pinned ONNX files. It checks
execution only. The actual melody measurements below came from separate browser runs.

The [photo audit](../../tests/ui-audit/score_photo_cases.ts) renders [original exercises](../../tests/fixtures/score/fixture-manifest.json)
in the browser, then grades the validated draft, including repeated occurrences in the correct
bar and order. Layout success requires expected staff, system and bar counts and a usable crop
for each bar in its expected system. This checks assignment, not pixel-perfect boundaries.
A declined page counts every expected change as missed. A review is a distinct bar in the
correction queue, including precautionary checks.

| Input | Layouts | Correct occurrences | Missed | Wrong or extra | Bars to check |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clean, shadows, rotation, perspective | 20/20 | 321/348 | 27 | 0 | 57 |
| Soft, tiny or blurred | 4/9 | 46/156 | 110 | 0 | 39 |
| Lyrics and directions without letter chords | 2/2 | 0/0 | 0 | 0 | 4 |

The first group covers single and paired staves, double barlines, tilts from −12° to +12°,
two-axis perspective, shade, noise and JPEG compression. In 296 bars, 27 had a missed change.
All 27 were in the review queue, along with 30 bars with correct symbols. Five of the difficult
pages showed a page-level warning and offered the original. The paired test checks grouping and
upper-staff chords only. These are simulated images generated on the test machine.

Ten additional original eight-bar studies used five engraving configurations, including OSMD,
ABCJS, Verovio and VexFlow. Some share a rendering engine. On their 20 clean and simulated
views, layout success went from 14 to 20, with 146 of 160 symbols correct after changes,
14 misses and no extra symbols. This was development material used to improve the reader.
Neither set measures accuracy on unseen paper music.

The real JAZZMUS worker on four views of the original 12-bar study matched 191 of 192 events
by pitch, octave and duration. A steep view introduced a high-confidence flat. The player
now flags that accidental. It also checks disagreements such as the model dropping the sharp
from a slash bass. On the clean UI run all 12 printed chords survived and two needed checks.

## One independent historical scan

The source is N. B. Bailey's 1914 edition, Sherman, Clay & Co., San Francisco.
[Public-domain catalogue entry, scan 80989](https://imslp.org/wiki/Bailey%27s_Ukulele_Method_%28Various%29).
The test used the native 765×1199 JPEG of
[Home, Sweet Home, printed page 22, PDF page 23](https://www.musicandmore.info/music/_Beginners/Bailey%27s_Ukulele_Method-1914.pdf#page=23).
The accompaniment uses **numbers** referring to a
[chord chart on printed page 9](https://www.musicandmore.info/music/_Beginners/Bailey%27s_Ukulele_Method-1914.pdf#page=10).
There are 44 printed indications including repetitions, with none during the pickup. There are
no letter chord symbols above the staff. This tests old engraving, dense print, false positives
and recovery. It does not measure recognition of printed letter chords on real paper.

The original JPEG was extracted without rescaling or cropping and opened with **Choose photo**
in a touch-enabled 375×720 production browser session. Its SHA-256 is
`314790eb97ea6177e40a4e923b837abb85a727039459aa26b248020cfbdee7ad`.
The scan, handwritten reference and generated outputs are outside the repository. The reference
counted 75 notes and 6 rests by bar, position, pitch including octave and accidental, and duration.
A second visual check against the staff lines corrected two hand-entered reference pitches in
bars 2 and 6, changing the model's exact count from 46 to 48.

1. **First encounter (`ac20395`).** The reader found six systems and 23 of 24 bars. It missed
   the double bar before the refrain. The small-print safety check exposed only a full-page
   reference. No useful bar-by-bar playing view was available. All runs below are regressions
   after diagnosis on this same page.
2. **Bar recovery.** After correcting double-bar detection, the page still warned about small
   print. Confirming the outlines opened all 24 bars with no invented chords. Two text marks
   prompted review. A player can follow this print with manual or pedal turns.
3. **Melody failure.** The optional pass took about 89 seconds and retained 68 events. Of 81
   expected events, 48 matched exactly, 20 were wrong and 13 were withheld in four bars.
   Only four bars matched completely. Nine wrong bars had no warning under the old checks.
   The reader disagreed with itself on the key signature, including one, two and five sharps.
   Repairing this melody by hand would be impractical.
4. **Safe default.** Repeating the flow after adding the guard left the print in place without
   an estimated key, notes or fingering. Inspecting estimates flagged all 24 bars. Switching back
   and saving preserved the original bars. This does not catch every consistent but wrong key.
5. **Accompaniment.** The scanner did not decode any of the numbers. Manually translating all
   44 marks with the book's chart and pasting one bar-separated block, including a blank pickup,
   restored all 44 in order. **Save & play**, advancing to bar two and a reload verified the
   Stradella cues and saved changes. The cost here is transcribing the symbols once.

## What was and was not verified

The UI audit checks original charts and photographed and MusicXML bars, corrections, undo,
playback keys, signed transposition, cue visibility at nine sizes, touch targets, scroll and
songbook reload. Separate checks used compressed MXL, a one-beat pickup, simultaneous tab saves,
legacy preferences and an unknown storage format. The latter was preserved and writes refused.
A production PWA run saved a photo by opt-in, reopened it offline, changed a chord, reloaded and
scanned another page offline. The optional pass took about 53 seconds online and 47 seconds
offline on the test host. Caching depends on completing one online run and retaining browser
storage. Clipboard and simulated service responses exercised import, lookup and Gemini controls.
No paid service, live third-party song or user records were used.

Touch emulation, synthetic camera effects and a digitized historical page cannot establish
camera focus, glare handling, readability at stand distance, instrument reach, pedal pairing,
battery behavior or performance on an actual iPhone or Android device. The wider release corpus,
physical device and human playing checks remain open.
