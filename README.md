# 🪗 Accordion Lead Sheet Companion

[![Deploy to GitHub Pages](https://github.com/arthow4n/accordion-lead-sheet-companion/actions/workflows/deploy.yml/badge.svg)](https://github.com/arthow4n/accordion-lead-sheet-companion/actions/workflows/deploy.yml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs)](https://nodejs.org/)
[![React 19](https://img.shields.io/badge/React-19-blue?logo=react)](https://react.dev)
[![PWA Ready](https://img.shields.io/badge/PWA-Ready-green?logo=pwa)](https://github.com/arthow4n/accordion-lead-sheet-companion)

Read a lead sheet on your phone with a C-system chromatic button accordion and Stradella bass.
Start with **Add**. On a first visit the picker is already open. **Try a 12-bar practice sheet**
opens an original exercise without saving it. Returning players go back to their last saved sheet.

## Choose a source

| What you have | What to do | What you get |
| --- | --- | --- |
| A MusicXML, XML or compressed MXL file | Choose **MusicXML / MXL**, check the bar count and **Save & play** | Written notation, melody, rhythm and chord symbols for supported single-part, single-voice music |
| A sheet of printed music | **Take photo** or **Choose photo**, then check the draft | The actual print divided into bars, with locally recognized chord symbols above the staff |
| Chords, lyrics or ChordPro | **Paste text** or **Type chords or lyrics** | A scrolling chart, with each chord kept next to its lyric and a live capo control |
| A single symbol or a short list | **Chord lookup**, then tap a result | A temporary button guide. Close it to return to the lookup |
| A supported chord-site URL | **Import a link** and check the returned text | A chart you can edit before saving. Requires the online import service |

Use MusicXML when you have it. The app can flag unsupported parts, voices, rhythm or navigation.
A piano arrangement with multiple voices is a poor candidate for automatic right-hand advice.

## Read a printed sheet

1. Fill the frame with one page. Include the clef, the entire staff and the space above it. Use
   even light. A close crop of one or two systems can work better than a distant full page. Use
   JPEG, PNG or WebP if the browser cannot decode a phone photo. The file limit is 10 MiB.
2. Compare the bar count and first changes with the original. **Check page** shows the outlines.
   The reader follows tilted lines and groups connected staves. It looks above the upper staff for
   familiar letter chords. It cannot infer chords from the melody, bass notes, numbered grips or
   lyrics. A blank can also mean it missed a symbol.
3. If **Check matching symbols** appears, compare the small pictures. Tap any outlier to leave
   it for later. Confirm or type one chord for all selected marks. **Ignore selected marks** is
   for captions or directions. Check the full bar if ignoring marks leaves it empty. **Skip**
   leaves that group alone. **Cancel all** discards the whole set of group edits before you finish.
4. Tap an amber bar, check the print, enter changes with spaces and confirm. Check accidentals,
   slash basses and repeats even on unmarked bars. **Fix barlines** can split a crop at the red
   line or join it to the next bar on the same line. **Undo change** reverses the last repair.
   For a run of changes, paste bar-separated text straight into the chord field or use
   **Enter several bars**. In `Am D7 | G | - | C/E` the first bar has two changes and the third
   has no new chord. Line breaks also separate bars. The crop follows the text cursor.
5. **Save & play** keeps the draft and your corrections together. **Keep the photo on this device**
   also saves the original in this browser. Otherwise the photo lasts only for this session and
   the saved reading can be linked to the same image later. A photo without any musical data can
   be played temporarily or saved with the image. **Use chords only** makes a separate text chart.
   A tentative label like `[?D]` stays text until you correct it.

For small symbols the reader may try a closer second pass on individual staves. If the two passes
disagree on barlines or the print is tiny, check the proposed outlines before opening the bars.
If detection fails, keep the page as a visual reference, try a closer shot or enter what you can read.

**Read melody & rhythm** is optional. The first run downloads two verified JAZZMUS models
(187.1 MiB total) and a runtime of about 28 MB. Recognition runs on the device and can take a
minute or more. It reads the upper staff of each detected system. If bar counts disagree, the
affected line keeps its print. Small print or inconsistent key signatures leave note estimates
off by default. **Inspect note estimates** lets you review those pitches.

If many bars fit a different length, compare the opening bar with the time choices. Choose the
printed time only if it holds for the whole page. For example, 3/4 and 6/8 have the same length.
Use **Keep print** if unsure. Tap a row of notes to edit pitches or rests before saving. A single
questioned note also has a **Confirm** button. Check the print even for unmarked estimates.
The player withholds fingering for bars with uncertain notes and skips button advice for
tentative chords. Recognition can still miss a note, accidental, repeat or change of harmony.

## Play with both hands

- Choose **Left hand**, **Right hand**, **Dual view** or **As written** at the top. In score view
  the current and next bars stay together. Tap a chord for the button diagram. For `G/B`, the
  left hand can play B on the counter-bass row in the G column plus the G major button. Suggested
  combinations and alternatives depend on the chord and instrument layout.
- **Learn** shows treble row and finger suggestions when available. R1 is the outside row and
  fingers 1–5 start with the thumb. **Right-hand help** changes the detail. **Perform** simplifies
  the cues. Use **Preview** or the bar counter to jump. **Loop phrase** repeats the current group.
- **Edit** or **Check** opens the written bar. Fix its chords, select a note to change its pitch
  or octave, or mark a rest. Save and undo from the player. The original photograph or engraved
  source remains unchanged. Incorrect rhythm may require following the print or a corrected file.
- Open **Setup** to transpose a score by semitones or adjust a text chart's capo. Sounding guides
  change while the printed staff stays as written. The C-system guide offers three- and five-row
  choices. Check the physical range and reach on your instrument.
- For a score with timing, **Play** gives a visual count-in and follows the selected speed.
  Untimed photo changes stay in printed order. Set **seconds per bar** for regular turns, or
  advance manually for pickups, pauses and tempo changes. The interval is a practice aid.
- A keyboard or compatible pedal can advance with Page Down, Right, Down or Space and go back
  with Page Up, Left or Up. Text charts also support hands-free scrolling, touch pause and
  automatic resume. Screen wake lock depends on device support and permission.

## Songbook and privacy

**Songs** searches local sheets and offers JSON backup, merge, delete and preset restore. Backups
include the saved reading and edits. They omit original photo files and API keys. Treat exported
songs, lyrics and score data as private. Browser storage can be cleared or evicted. Keep backups
and original files separately. Open the installed app online before relying on its offline cache
and complete a melody scan online first if you will need that optional reader.

Local photo recognition needs no API key. Under **Online recognition options**, **Recognize with
Gemini** submits the prepared image to Google with your own key. Choose **Save key and load models**,
select a model and optionally adjust thinking effort. Review the resulting chord sheet before
**Open chord sheet** and **Save & play**. Availability varies and requests may incur charges.
**Send photo for chord lookup** uses the configured Worker and returns individual chord names
without bar positions. Only upload material you have permission to share.

The browser key is stored in this app's namespaced localStorage, masked after saving and removable
with **Remove Gemini key**. Other code on the same origin can read localStorage. Server-side
recognition uses the Worker's separate `GOOGLE_GENAI_API_KEY`. The device settings follow the
[Dibwyl Gemini integration](https://github.com/arthow4n/did-it-become-what-you-like/tree/master/src/adapters/gemini).

See [playing workflow and test results](docs/score-reader/playing-workflow.md) for what the reader
could recover, what required correction and which device tests remain open. Photos attached to
coding sessions under `.codex-attachments/` are ignored by Git.

---


## 🛠️ Tech Stack

- **Development:** Node.js 24, npm, TypeScript, Vitest, dprint, and Oxlint.
- **Frontend:** React 19, Vite 8, Tailwind CSS 4, and Workbox. IndexedDB stores the songbook and Cache Storage keeps verified OMR models for offline use.
- **API:** Cloudflare Workers serves chord-site imports, server-side Gemini recognition, and streamed OMR model artifacts.

## Local development

Use the Node.js version in `.node-version` and install the locked dependencies with `npm ci`.

```bash
npm run dev         # Frontend at http://127.0.0.1:5173
npm run worker:dev  # API at http://127.0.0.1:8787, in a second terminal
```

Vite proxies `/api` to the local Worker. Set `VITE_API_BASE_URL` before starting Vite
if you need to use a different API origin. For server-side Gemini recognition, copy
`.dev.vars.example` to `.dev.vars` and set `GOOGLE_GENAI_API_KEY` there. A key entered
through the browser UI is stored on that device and used for direct requests to Google.

| Command | Purpose |
| --- | --- |
| `npm run verify` | Format, lint, typecheck, and run the hermetic suite |
| `npm run fmt` | Apply formatting |
| `npm run pages:build` / `npm run pages:preview` | Build and serve the static PWA |
| `npm run build` | Run the quality gate and package the Worker locally |
| `npm run test:live` | Opt-in tests against the supported chord sites. Set `LIVE_API_BASE_URL` to exercise a running Worker |
| `npm run test:omr` | Execute the pinned ONNX models locally. Set `OMR_MODEL_DIR` if the models are outside `models/score-reader/artifacts/` |
| `npm run audit:ui` | Run the Chromium UI audit with `agent-browser` installed |
| `npm run audit:photos` | Check bar placement, symbol order, missed changes and incorrect additions on 31 local views of original material with `agent-browser` |
| `npm run audit:stress` / `npm run audit:stress:m3` | Exercise chart layout, font size, tab and gutter behavior at five phone widths with `agent-browser` |

## Production deployment

GitHub Actions builds and publishes the PWA to the existing GitHub Pages project site.
Cloudflare Workers Builds independently deploys the API from the same repository.
The GitHub Pages workflow publishes only `dist/`.

- [GitHub Pages](https://arthow4n.github.io/accordion-lead-sheet-companion/)
- [Production Worker](https://accordion-lead-sheet-companion.arthow4n.workers.dev/api/import)

| Cloudflare Workers Builds setting | Value |
| --- | --- |
| Worker | `accordion-lead-sheet-companion` |
| Repository | `arthow4n/accordion-lead-sheet-companion` |
| Production branch | `master` |
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |

Set `GOOGLE_GENAI_API_KEY` as a **runtime secret** for the production Worker, through
the Cloudflare dashboard or by running `npx wrangler secret put GOOGLE_GENAI_API_KEY`
and entering the value at the prompt. Keep production credentials out of build
variables and the frontend. Preview builds run without that key unless a separate
preview credential is configured. Without a runtime key, `/api/scan-chords`
returns `SCAN_API_KEY_MISSING` for valid images.

The API accepts browser origins `https://arthow4n.github.io`, `http://localhost`,
and `http://127.0.0.1` with optional local ports. The scraper allows only the
supported chord-site domains, including on redirects. The artifact proxy accepts
only filenames from the pinned `omr-v1` release and supports GET, HEAD, and byte ranges.

## Generative AI Usage Disclosure

This is 100% vibe-coded, using Google Antigravity and ChatGPT Codex, but may include other
provider/platform's generative AI output in the future, and likely to be kept 100% vibe-coded as
well.

---

## 📄 License

MIT © [Sheng-Han (Aysh) Su](https://github.com/arthow4n)
