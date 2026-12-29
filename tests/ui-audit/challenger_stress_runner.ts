/** Original mixed-format charts at the largest text setting. */
import assert from "node:assert/strict";
import { audit, drills, sizes } from "./readerSession.ts";

await audit(async (s) => {
  const phones = sizes.filter(([width]) => width <= 430);
  for (const [i, drill] of drills.entries()) {
    await s.chart(drill.source, drill.name);
    if (!i) { for (let step = 0; step < 3; step++) await s.click("Cycle Font Size"); }
    for (const [w, h] of phones) {
      await s.resize(w, h);
      const result = await s.measure(drill.name, true);
      assert.deepEqual(result.chords, drill.symbols, drill.name);
      if (i === drills.length - 1) await s.drawer();
    }
    console.log(drill.name, "at maximum zoom passed on", phones.length, "phone widths.");
  }
  await s.check(
    "!!document.querySelector('main main button .text-amber-300')",
    "Counter-bass highlight",
  );
  await s.hand("cba");
  await s.check(
    "Array.from(document.querySelectorAll('main main button[title*=\"Sounding:\"]')).every(b=>b.querySelector('.text-emerald-400'))",
    "Right-hand chord colour",
  );
  await s.measure("treble at maximum zoom", true);
  await s.hand("dual");
  await s.measure("dual at maximum zoom", true);
});
