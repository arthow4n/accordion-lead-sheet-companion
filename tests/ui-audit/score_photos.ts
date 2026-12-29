/** Print and photograph original exercises entirely in a disposable local browser. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { createServer } from "vite";
import type { photoCases } from "./score_photo_cases.ts";

const server = await createServer({
  cacheDir: "node_modules/.vite-photo-audit",
  server: { host: "127.0.0.1", port: 5191, hmr: false },
  logLevel: "error",
});
const session = "print-audit-" + process.pid;
async function run(command: string[]) {
  const { stdout } = await promisify(execFile)(
    "agent-browser",
    ["--session", session, ...command],
    {
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  return stdout;
}
try {
  await server.listen();
  await run(["open", server.resolvedUrls!.local[0] + "manifest.json"]);
  const report = JSON.parse(
    await run([
      "eval",
      "--json",
      "import('/tests/ui-audit/score_photo_cases.ts').then(m=>m.photoCases())",
    ]),
  );
  const rows = report.data.result as Awaited<ReturnType<typeof photoCases>>;
  console.table(rows);
  assert.equal(rows.length, 31);
  for (const row of rows) {
    const label = row.page + " / " + row.view;
    assert.ok(row.layout || row.warning, "Unflagged layout problem in " + label);
    if (row.view === "clean") {
      assert.ok(row.layout, "Missing bars in " + label);
      assert.ok(row.correct >= row.total * .9, "Too few clean symbols in " + label);
    }
    assert.equal(row.falseReads, 0, "Unexpected chord in " + label);
    assert.equal(row.unflagged, 0, "Missing change outside the review queue in " + label);
  }
  const ordinary = rows.filter((row) => !["tiny", "blurred", "soft"].includes(row.view));
  const sum = (key: "correct" | "total") => ordinary.reduce((n, row) => n + row[key], 0);
  assert.ok(sum("correct") / sum("total") >= .88, "Low isolated print accuracy");
} finally {
  try {
    await run(["close"]);
  } finally {
    await server.close();
  }
}
