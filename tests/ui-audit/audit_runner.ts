/** End-to-end phone checks using the same picker, fields, worker, drawer and
 * songbook as the player. No network recognition or third-party music. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { audit, drills, sizes } from "./readerSession.ts";

await audit(async (s) => {
  const add = () => s.click("Import New Lead Sheet");
  const button = "main main button[title*='Sounding:']";
  await s.click("Try a 12-bar practice sheet");
  await s.waitFor(
    "document.querySelectorAll('article [aria-label=\"Rendered score notation\"] svg').length===2",
  );
  await s.hand("dual");
  for (const [w, h] of sizes) {
    await s.resize(w, h);
    await s.check("document.documentElement.scrollWidth <= innerWidth", "Score overflows at " + w);
    await s.check(
      "Array.from(document.querySelectorAll('article')).length===2 && Array.from(document.querySelectorAll('article')).every(a=>a.getBoundingClientRect().bottom<=document.querySelector('footer.fixed').getBoundingClientRect().top+1)",
      "Playing cues covered at " + w + " by " + h,
    );
  }
  console.log("Current and next cues clear of the footer at", sizes.length, "screen sizes.");
  await s.resize(360, 740);
  await s.click("Next measure");
  await s.click("Show buttons for G/B");
  await s.check(
    "document.querySelector('dialog[open]').innerText.includes('B counter on G')",
    "Missing inversion column",
  );
  await s.click("Show right hand");
  await s.check("document.querySelector('dialog[open] .grip-treble')", "Missing C-system diagram");
  await s.click("Close Grip Drawer");
  await s.run("press", "PageDown");
  await s.check(
    "document.querySelector('article').dataset.scorePerformanceIndex==='2'",
    "Pedal missed bar",
  );
  await s.run("press", "PageUp");
  await s.check(
    "document.querySelector('article').dataset.scorePerformanceIndex==='1'",
    "Pedal rewind",
  );
  await s.click("Setup");
  await s.click("Transpose down");
  await s.click("Done");
  await s.check(
    "document.querySelector('article').innerText.includes('F#4') && document.querySelector('article').innerText.includes('F#/A#')",
    "Chord and melody need the same transpose",
  );
  await add();
  await s.run(
    "upload",
    "input[aria-label='Choose MusicXML or MXL']",
    fileURLToPath(new URL("../../src/assets/bridge.musicxml", import.meta.url)),
  );
  await s.waitFor("!!document.querySelector('dialog footer .main-action:enabled')");
  await s.click("Save & play");
  await s.waitFor(
    "!!document.querySelector('article [aria-label=\"Rendered score notation\"] svg')",
  );
  await s.click("Next measure");
  await s.click("Edit measure 2");
  await s.run("fill", "#edit-bar", "Bb/D");
  await s.run("press", "PageDown");
  await s.check(
    "document.querySelector('article').dataset.scorePerformanceIndex==='1'",
    "Pedal leaked through editor",
  );
  await s.click("Edit melody · 4 events");
  await s.click("Pitch A");
  await s.click("Flat");
  await s.click("Save bar");
  await s.waitFor("document.querySelector('article').innerText.includes('Ab4')");
  await s.check("document.querySelector('article').innerText.includes('Bb/D')", "Chord edit lost");
  await s.click("Undo bar edit");
  await s.waitFor("document.querySelector('article').innerText.includes('G/B')");
  console.log(
    "MusicXML import, pedal isolation, signed transpose, inversion, melody edit and undo passed.",
  );

  await add();
  // The X marks in this variation are deliberate unknowns. The player
  // supplies their meaning, leaving one exception for individual review.
  await s.evaluate(
    `(async()=>{
      const {printStudy}=await import('/tests/fixtures/score/printStudy.ts');
      const labels=Array.from({length:16},(_,i)=>[i%2?'D':'XX']);
      const blob=await (await fetch(printStudy({labels}))).blob();
      const input=document.querySelector('input[aria-label="Choose photo"]');
      const data=new DataTransfer();
      data.items.add(new File([blob],'shapes.png',{type:'image/png'}));
      input.files=data.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    })()`,
  );
  await s.waitFor("document.querySelector('[aria-label=\"Bar 15, check\"]')");
  await s.click("Check matching symbols · 1 group");
  await s.check(
    "document.querySelectorAll('[aria-label=\"Matching symbols\"] canvas').length===8 && document.querySelector('#match-label').value===''",
    "Unknowns need visible examples and no guessed spelling",
  );
  await s.click("Include symbol 8 in bar 15");
  await s.run("fill", "#match-label", "A C");
  await s.check("document.querySelector('form .main-action:disabled')", "Accepted two names");
  await s.run("fill", "#match-label", "Dm");
  await s.click("Use Dm for 7 selected");
  await s.check(
    "document.querySelector('[aria-label=\"Bar 13, Dm\"]') && document.querySelector('[aria-label=\"Bar 15, check\"]')",
    "Batch edit lost an exclusion",
  );
  await s.click("Undo change");
  await s.click("Check matching symbols · 1 group");
  await s.click("Ignore selected marks");
  await s.check(
    "document.querySelector('[aria-label=\"Bar 1, check\"]') && document.querySelector('[aria-label=\"Bar 2, D\"]') && !document.body.innerText.includes('Check matching symbols')",
    "Ignoring a group confirmed an empty bar, changed an adjacent chord or kept the group",
  );
  await s.click("Bar 1, check");
  await s.click("Next check");
  await s.check(
    "document.querySelector('[aria-label=\"Bar 1\"]') && document.querySelector('[aria-label=\"Bar 3, check\"]')",
    "An individual blank confirmation must affect only the current bar",
  );
  await s.click("Back to sources");
  console.log("Repeated symbols, exclusion, invalid entries, ignore and undo passed.");
  await s.evaluate(
    "(async()=>{const {renderBridge}=await import('/tests/ui-audit/score_photo_cases.ts');const blob=await (await fetch(await renderBridge())).blob();const input=document.querySelector('input[aria-label=\"Choose photo\"]');const data=new DataTransfer();data.items.add(new File([blob],'practice.png',{type:'image/png'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;})()",
  );
  await s.waitFor(
    "document.querySelector('[aria-label=\"All printed bars\"]')?.childElementCount===12",
  );
  await s.run("click", "button[aria-label^='Bar 1,']");
  await s.click("Fix barlines");
  await s.click("Join next");
  await s.waitFor(
    "document.querySelector('[aria-label=\"All printed bars\"]').childElementCount===11",
  );
  await s.check(
    "document.querySelector('#edit-bar').value==='D G/B'",
    "Joined chord order changed",
  );
  await s.click("Fix barlines");
  await s.click("Split here");
  await s.waitFor(
    "document.querySelector('[aria-label=\"All printed bars\"]').childElementCount===12",
  );
  await s.check("document.querySelector('#edit-bar').value==='D'", "Split lost the first label");
  await s.run("click", "button[aria-label^='Bar 2,']");
  await s.check("document.querySelector('#edit-bar').value==='G/B'", "Split lost the slash bass");
  await s.click("Enter several bars");
  await s.click("No change −");
  await s.click("Barline |");
  await s.waitFor("document.querySelector('[aria-label=\"Entry bar 3\"]')");
  await s.run("fill", "#edit-range", "A7 || D");
  await s.check(
    "!!document.querySelector('dialog .main-action:disabled')",
    "An empty bar silently shifted changes",
  );
  await s.run("fill", "#edit-range", "G/B | - | D7 D7");
  await s.click("Apply to bars 2–4");
  await s.check(
    "!!document.querySelector('[aria-label=\"Bar 4, D7 D7\"]')",
    "Repeated symbols lost",
  );
  await s.click("Undo change");
  await s.check("!!document.querySelector('[aria-label^=\"Bar 4, A7\"]')", "List undo failed");
  await s.run("click", "button[aria-label^='Bar 10,']");
  await s.run("fill", "#edit-bar", "notachord");
  await s.check(
    "!!document.querySelector('dialog .tray-footer .main-action:disabled')",
    "Invalid chord was saveable",
  );
  await s.run("fill", "#edit-bar", "Gm7 D/F#");
  await s.run("click", "button[aria-label^='Bar 1,']");
  await s.run("fill", "#edit-bar", "Dm G A7");
  await s.click("Save & play");
  await s.waitFor("document.querySelectorAll('article canvas').length===2");
  await s.hand("dual");
  for (const [w, h] of sizes) {
    await s.resize(w, h);
    await s.check(
      `document.documentElement.scrollWidth <= innerWidth &&
      document.querySelectorAll('article:first-child [aria-label^="Show buttons for"]').length===3 &&
      Array.from(document.querySelectorAll('article')).every(a=>
        a.scrollWidth<=a.clientWidth+1 &&
        a.getBoundingClientRect().bottom<=document.querySelector('footer.fixed').getBoundingClientRect().top+1)`,
      "Three printed changes hidden at " + w + " by " + h,
    );
  }
  await s.resize(360, 740);
  await s.check(
    "document.querySelector('select[aria-label=\"Seconds per bar\"]')?.value==='1'",
    "Unmetered photo incorrectly inherited a tempo",
  );
  await s.run("reload");
  await s.waitFor("document.body.innerText.includes('Original photo is unavailable')");
  await s.click("Find a bar");
  await s.run("click", "[aria-label='Jump to bar'] button:nth-child(10)");
  await s.check(
    "document.querySelector('article').innerText.includes('Gm7')&&document.querySelector('article').innerText.includes('D/F#')",
    "Two changes did not survive a local reload",
  );
  console.log("Worker photo path, review, corrections, opt-out and songbook reload passed.");

  await s.hand("stradella");
  for (const drill of drills) {
    await s.chart(drill.source, drill.name);
    const result = await s.measure(drill.name);
    assert.deepEqual(result.chords, drill.symbols, drill.name);
    assert.doesNotMatch(result.text, /\[|\]/);
    if (drill.name === "Sections study") {
      await s.check(
        "document.body.innerText.toLowerCase().includes('refrão')",
        "Section label lost",
      );
    }
    if (drill.name === "Button study") {
      await s.check(
        "document.querySelector('main main .text-amber-300')&&document.querySelector('main main').textContent.includes('C+Em')",
        "Counter and compound badges",
      );
    }
  }
  console.log("All five original chart formats preserved order, symbols and syllable alignment.");
  await s.chart(Array.from({ length: 10 }, () => drills.at(-1)!.source).join("\n"), "Turns");
  for (const [w, h] of sizes) {
    await s.resize(w, h);
    await s.measure("wrapping");
  }
  await s.resize(375, 667);
  await s.click("Setup");
  await s.check("document.querySelector('[aria-label=\"Decrease Capo\"]').disabled", "Capo floor");
  for (let i = 1; i <= 11; i++) {
    await s.click("Increase Capo");
    if (i === 3) {
      await s.check(
        "document.querySelector(" + JSON.stringify(button) + ").title.includes('Sounding: Cm')",
        "Am plus three frets",
      );
    }
  }
  await s.check(
    "document.querySelector('[aria-label=\"Increase Capo\"]').disabled",
    "Capo ceiling",
  );
  await s.click("Reset (0)");
  await s.click("Done");
  for (const mode of ["stradella", "cba", "dual", "guitar"] as const) {
    await s.hand(mode);
    await s.measure(mode);
    if (mode === "cba") {
      await s.check(
        "document.querySelector(" + JSON.stringify(button) + ").innerText.includes('[')",
        "Right-hand fingering",
      );
    }
    if (mode === "dual") {
      await s.check(
        "document.querySelector(" + JSON.stringify(button) + ").querySelectorAll('span').length>=3",
        "Stacked symbols",
      );
    }
    await s.drawer();
  }
  console.log("Live capo, view switches, 44 px hit targets and 35% drawer checks passed.");
  await s.run("select", "select[aria-label='Scroll speed']", "1.5");
  await s.click("Cycle Font Size");
  await s.check(
    "getComputedStyle(document.querySelector('.lyric-syllable')).fontSize==='18px'",
    "Font control",
  );
  await s.click("Scroll to Top");
  await s.click("Start Auto-Scroll");
  await s.waitFor("scrollY>8");
  await s.evaluate(
    "document.querySelector('.lyric-syllable').dispatchEvent(new Event('touchstart',{bubbles:true}))",
  );
  await s.waitFor("document.querySelector('footer.fixed').innerText.includes('3.5s')");
  const paused = await s.evaluate<number>("scrollY");
  await s.run("wait", "250");
  await s.check("Math.abs(scrollY-" + paused + ")<2", "Touch did not pause scrolling");
  await s.waitFor("scrollY>" + (paused + 5));
  await s.click("Pause Auto-Scroll");
  await s.run("press", "PageDown");
  await s.waitFor("scrollY>" + (paused + 120));
  await s.run("reload");
  await s.waitFor("document.querySelector('h1')?.textContent==='Turns'");
  await s.check(
    "document.querySelector('select[aria-label=\"Playing view\"]').value==='guitar'",
    "View persistence",
  );
  console.log("Scrolling, pause/resume, font, keyboard page turn and saved view passed.");
});
