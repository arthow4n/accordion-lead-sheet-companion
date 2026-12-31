# From a page to the music stand

Observed 29 and 31 December 2026 in local Chrome for Testing on Linux. See the [player instructions](../../README.md)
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

## Digitized 1914 score with numbered chords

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

## Letter chords in a digitized book (31 December 2026)

I used Hans Breuer's *Der Zupfgeigenhansl*, 23rd printing, Friedrich Hofmeister, Leipzig,
1915. [Sibley Music Library, University of Rochester](https://sibleydigitalscores.lib.rochester.edu/s/sibley-digital-scores/item/434594)
identifies the edition and rights. [IMSLP, scan 191057](https://imslp.org/wiki/Der_Zupfgeigenhansl_%28Folk_Songs%2C_German%29)
also identifies it as public domain. I extracted the original 2336×3307 monochrome page images
with `pdfimages -png`. The PDF's SHA-256 was
`50a24ee0998b7313f7c4097d4f4620233cc324e71b71edc2c914e061e2ab2bea`.
The images, references and browser data stayed outside this repository.

- [Printed page 9, PDF page 21](https://sibleydigitalscores.lib.rochester.edu/files/original/434594/39087011120401score.pdf#page=21)
  has two pickups, a repeat and one bar divided across lines. The 15 crops count visible
  segments in reading order. Repeat passes are excluded.
- [Printed page 118, PDF page 130](https://sibleydigitalscores.lib.rochester.edu/files/original/434594/39087011120401score.pdf#page=130)
  was the next unseen page after the first grouping experiment. It has 17 bars in 3/4 with
  a pickup and a short closing bar. Both pages share the same printer.
- I read each page before importing it, checked the staff positions of the noteheads and
  recorded expected pitches, durations, rests, bar edges and symbols by hand. The
  [edition's chord table](https://sibleydigitalscores.lib.rochester.edu/files/original/434594/39087011120401score.pdf#page=256)
  gives DV as A7 and CV as G7. These seven historical labels count in the totals. The player
  supplies their meaning. There is no automatic translation rule.

In a disposable touch-enabled Chromium profile at 375×720, I used **Choose photo** and
compared each saved draft to that reference. Every crop was on the expected line with both
edges within 38 source pixels of the reference, including padding. A chord had to be in the
correct segment and order. Tentative labels count as readings, even when held for checking.
The production build with the changes in `aa3dbbe` opened these drafts in 2.0–2.5 seconds on
the test host. The optional melody pass took another 48 seconds on page 9 and 39 seconds on
page 118 with the model files served locally. Phone timings will vary.

| Printed page | Before at `20c5f92` | Updated draft | Ordinary letters in updated draft | Wrong additions | Bars to check | Bars with misses outside review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 9 | 4/14 | 8/14 | 8/10 | 0 | 11 | 1 → 0 |
| 118 | 9/16 | 9/16 | 9/13 | 0 | 13 | 1 → 0 |

Each updated draft missed changes in six bars. **Check matching symbols** reduced the work.
On page 9 I confirmed one group of eight Ds, typed A7 once and G once. On page 118 I confirmed
two groups of Cs, typed G7, G and F once each, then confirmed the bar where the reader had
also noticed part of a caption. The result was **14/14 and 16/16 after review** with no barline
edits. A label is applied only to the selected marks. This worked even in the three-change bar.

### Optional local melody

I graded the event at each written position by pitch including accidental and octave or rest,
plus duration. Chords were checked separately. The actual JAZZMUS models ran locally.

- **Page 9** had inconsistent key readings. The default kept the print and withheld the
  estimated melody. Inspection retained 28 events, with **19/48** correct, nine wrong or extra
  including a spurious rest, and 21 positions missing. Narrower staff crops scored 16/48.
  Masking around the staff scored 22/48 but left four wrong events without a warning.
  Neither alternative shipped. Use the original print for the right hand here.
- **Page 118** initially retained only **2/50**. The decoder had the correct pitches and
  durations, but read 4/4. Fifteen bars spanned three quarter notes each. The app now shows
  the opening print and asks the player to identify 3/4 or 6/8. Choosing the printed 3/4
  restored **50/50**, with a one-quarter pickup and a two-quarter ending. I confirmed one
  low-confidence C5 against the print. No pitches, rests or durations needed changing.
  The model also proposed incorrect chords. A conflicting model chord never replaces a
  confirmed change or supplies its beat.

I tested correction, undo, switching back to print, dual view, keyboard page turns through
every segment and offline reopening after opting into local image storage. The browser checks
included the two- and three-change bars at nine viewport sizes, from 320×568 to tablet and
landscape. Working on these pages during development makes the final measurements regression
checks. They cannot predict accuracy on a new book.

### A fresh page after freezing the scanner

I picked the next complete song in the same edition,
[printed page 119, PDF page 131](https://sibleydigitalscores.lib.rochester.edu/files/original/434594/39087011120401score.pdf#page=131).
Before import I recorded all 26 bars in 3/4, 18 chord occurrences and 78 written events,
counting the continuation of the closing tie and the final rest. I checked the centers of
the 77 noteheads against the staff lines. The chord table gives GV as D7. It appears seven
times, twice in bar 9. The native PNG's SHA-256 was
`16bca1e0c477469341e51c618fcf473d3154b6a13556179af27dc353025328ca`.

- **First import with the scanner in `aa3dbbe`.** The two passes disputed a boundary. At
  three seconds the app showed the page with 26 outlines. All 26 were correct. I accepted
  them without edits. The draft had **3/18** changes (3/11 ordinary letters), all tentative,
  none wrong. It flagged all 14 bars with misses and three additional bars.
- **Melody.** After 67 seconds, 25 bars failed rhythm checks. The app kept the print,
  with estimates off. Inspecting estimates retained just **3/78** correct events, all in
  the pickup. The raw model output before validation matched 61/78. It reported 4/4,
  seven durations were wrong and ten pitches were wrong, including eight high-confidence
  missing sharps. Only 17/26 bars spanned three quarters, below the 70% threshold to offer
  a different meter. Even choosing the right meter would leave those errors in the notes.
- **Correction.** I typed G once for four marks, confirmed two Ds and typed D7 once for
  four marks. I skipped a group of fermatas. This left eight individual bars to check.
  I edited seven and confirmed one unchanged. All **18/18** changes appeared in order in
  dual view, including both D7s in bar 9. The result reopened offline after saving the image
  locally. For this print, much of the chord entry is still manual.
- **A separate correction failure.** In a second run I ignored the three fermatas. Their
  thumbnails left out a G printed above the last one. Ignoring them incorrectly cleared
  the bar's warning. Empty bars after a group dismissal now stay in review for an individual
  check of the full crop. Retesting this path with `97f9f41` restored the warning and reached
  18/18 after review and offline reload. The initial draft still contained only 3/18.

### Simulated camera conditions on the same scans

For pages 9 and 118 I ran the repository's camera simulator at 80% size with JPEG compression.
The three poses used −7°, +4° and −12°, with different shadows, noise and perspective.
The first implementation missed a boundary without warning. A bounded second pass now
straightens the individual staves from the original pixels when a page has small unresolved
print and enough resolution. It maps the marks back onto the same photo. Conflicting
barlines require an outline check.

On five simulated views the closer pass improved the reading from 19/76 correct changes and
one wrong label to 38/76 correct and no wrong labels. The sixth view paused at the
outline check. After inspecting the 15 proposed crops on that image, 8/14 changes were
present. All six had zero wrong labels and every bar with a missed change was flagged or
covered by the page warning. I also used the picker, group review, player and reload on the
−7° version of page 9 and recovered all 14 changes by hand. These were simulated distortions
of digitized scans. Physical camera, instrument and pedal testing remain outstanding.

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

Touch emulation, synthetic camera effects and digitized historical pages cannot establish
camera focus, glare handling, readability at stand distance, instrument reach, pedal pairing,
battery behavior or performance on an actual iPhone or Android device. The wider release corpus,
physical device and human playing checks remain open.
