/** Delimiters, empty lyric gutters, tab disclosure and compact mobile layouts. */
import { audit, sizes } from "./readerSession.ts";

await audit(async (s) => {
  // A short, newly written single-string finger exercise, no source chart.
  const tab = [
    "e|--------2-4-|",
    "B|----1-4-----|",
    "G|--3---------|",
    "D|------------|",
    "A|------------|",
    "E|------------|",
  ].join("\n");
  await s.chart(tab, "Six strings");
  const staff = "document.querySelector('pre')?.innerText.split('\\n').length===6";
  await s.check(staff, "All six lines initially visible");
  await s.run("click", "main main button[aria-expanded=true]");
  await s.check("!document.querySelector('main main pre')", "Tab collapse");
  await s.run("click", "main main button[aria-expanded=false]");
  await s.check(staff, "Tab re-open");
  await s.chart("|: Cmaj7 Dm7 | F/A G7 || G/B Bb6 :|", "Rhythmic gutters");
  await s.check(
    "Array.from(document.querySelectorAll('main main div[aria-hidden=true]')).filter(e=>e.classList.contains('border-r')).length===4",
    "Measure separators",
  );
  await s.check("!document.querySelector('main main .lyric-syllable')", "No empty lyric gutters");
  await s.check(
    "document.querySelectorAll('main main button[title*=\"Sounding:\"]').length===6",
    "Preserve dense chord changes",
  );
  await s.chart(
    "[G/B]Cross [D/F#]the [Bm7]rows [Cmaj7]slowly\n[Bb]Move [Gm7]left [Ab]and [Eb/G]pause",
    "Narrow mobile",
  );
  for (let n = 0; n < 3; n++) await s.click("Cycle Font Size");
  for (const [w, h] of sizes.filter(([w]) => w <= 430)) {
    await s.resize(w, h);
    await s.measure("narrow stress", true);
    console.log("Pinned at", w, "px");
  }
});
