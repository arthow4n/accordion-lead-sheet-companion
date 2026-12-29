/** Drive a disposable Chromium profile. Only original exercises are entered.
 * Deliberately use browser actions for fields, buttons, focus, uploads and
 * page turns, and actual painted bounds for hit testing. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "vite";

export const sizes = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [430, 932],
  [640, 360],
  [812, 375],
  [768, 1024],
  [1024, 768],
];
export const drills = [
  {
    name: "Two-line study",
    symbols: ["D", "A/C#", "Bm7", "Em"],
    source: "[Verse 1]\nD      A/C#    Bm7    Em\nGuide  the     bass   back",
  },
  {
    name: "Inline study",
    symbols: ["F", "Cm", "Ab", "Db", "Bbm", "C7"],
    source: "{key: F}\n[F]Trace [Cm]each [Ab]move [Db]with [Bbm]your [C7]hand",
  },
  {
    name: "Intro study",
    symbols: ["Dm", "G7", "C", "A7", "F", "E7", "Am"],
    source: "[Intro]\nDm   G7    C   A7\n\nF     E7    Am\nLift  and   turn",
  },
  {
    name: "Sections study",
    symbols: ["Am", "Bb", "Gm7", "E7"],
    source: "[Verso 1]\n[Am]Nota [Bb]curta\n[Refrão]\n[Gm7]Mais [E7]uma",
  },
  {
    name: "Button study",
    symbols: ["Am", "G/B", "D/F#", "Cmaj7", "E7", "Dm"],
    source: "[Bridge]\n[Am]Lift [G/B]and [D/F#]land [Cmaj7]on [E7]the [Dm]beat",
  },
];

export class Session {
  id = "reader-" + process.pid;
  async run(...args: string[]) {
    const { stdout } = await promisify(execFile)("agent-browser", ["--session", this.id, ...args], {
      encoding: "utf8",
      timeout: 40_000,
      maxBuffer: 2_000_000,
    });
    return stdout;
  }
  async evaluate<T>(code: string): Promise<T> {
    const response = JSON.parse(await this.run("eval", "--json", code));
    assert.equal(response.success, true, response.error);
    return response.data.result;
  }
  async resize(w: number, h: number) {
    await this.run("set", "viewport", String(w), String(h));
    await this.evaluate(
      "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))",
    );
  }
  async waitFor(condition: string) {
    await this.run("wait", "--fn", condition);
  }
  async click(label: string) {
    const target = JSON.stringify(label);
    const selector = await this.evaluate<string>(
      "(" + String((label: string) => {
        const scope = document.querySelector("dialog[open]:last-of-type") ?? document;
        const button = [...scope.querySelectorAll("button,summary")].find((el) =>
          el.getBoundingClientRect().width && (el.getAttribute("aria-label") === label ||
            el.textContent?.trim().replace(/\s+/g, " ") === label)
        );
        if (!button) throw new Error("Missing button " + label);
        document.querySelectorAll("[data-audit-target]").forEach((el) =>
          el.removeAttribute("data-audit-target")
        );
        button.setAttribute("data-audit-target", "true");
        const rect = button.getBoundingClientRect();
        if (
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest(
            "button,summary",
          ) !== button
        ) {
          button.scrollIntoView({ block: "center" });
        }
        return "[data-audit-target]";
      }) + ")(" + target + ")",
    );
    await this.run("click", selector);
  }
  async hand(mode: "stradella" | "cba" | "dual" | "guitar") {
    await this.run("select", "select[aria-label='Playing view']", mode);
  }
  async chart(text: string, name: string) {
    if (
      await this.evaluate<boolean>(
        "!!document.querySelector('button[aria-label=\"Import New Lead Sheet\"]')",
      )
    ) {
      await this.click("Import New Lead Sheet");
    }
    await this.click("Type chords or lyrics");
    await this.run("fill", "dialog textarea", text);
    await this.run("fill", "dialog input[placeholder='Name this chart']", name);
    await this.click("Save & play");
    await this.waitFor("document.querySelector('h1')?.textContent===" + JSON.stringify(name));
  }
  async check(condition: string, description: string) {
    const result = await this.evaluate<boolean>("Boolean(" + condition + ")");
    assert.equal(result, true, description);
  }
  async measure(label: string, large = false) {
    const result = await this.evaluate<
      { w: number; overflow: number; errors: string[]; chords: string[]; text: string }
    >(
      "(" + String((large: boolean) => {
        const errors: string[] = [];
        const lyrics = [...document.querySelectorAll<HTMLElement>(".lyric-syllable")];
        if (!lyrics.length) errors.push("No lyric segments");
        for (const word of lyrics) {
          const segment = word.parentElement!;
          const style = getComputedStyle(segment);
          const btn = segment.querySelector("button");
          const rect = word.getBoundingClientRect();
          if (segment.style.display !== "inline-flex" || style.flexDirection !== "column") {
            errors.push("Detached syllable");
          }
          if (!getComputedStyle(word).whiteSpace.startsWith("pre")) errors.push("Whitespace lost");
          if (large && getComputedStyle(word).fontSize !== "24px") {
            errors.push("Font failed to scale");
          }
          if (btn) {
            const r = btn.getBoundingClientRect();
            if (Math.abs(r.left - rect.left) > 1 || r.bottom > rect.top + 1) {
              errors.push("Incorrect chord alignment");
            }
          }
        }
        const buttons = [
          ...document.querySelectorAll<HTMLButtonElement>("main main button[title*='Sounding:']"),
        ];
        if (!buttons.length) errors.push("No chord buttons");
        for (const button of buttons) {
          const r = button.getBoundingClientRect();
          if (r.width < 44 || r.height < 44 || getComputedStyle(button).cursor !== "pointer") {
            errors.push("Bad hit area: " + button.title);
          }
          if (r.right > innerWidth + 1 || r.left < 0) {
            errors.push("Clipped control: " + button.title);
          }
          if (r.top >= 60 && r.bottom < innerHeight - 62) {
            for (const x of [r.left + 4, r.right - 4]) {
              if (!button.contains(document.elementFromPoint(x, r.y + r.height / 2))) {
                errors.push("Overlapping targets");
              }
            }
          }
        }
        return {
          w: innerWidth,
          overflow: document.documentElement.scrollWidth - innerWidth,
          errors: errors.slice(0, 5),
          chords: buttons.map((b) => b.title.split(" (Sounding:")[0]),
          text: lyrics.map((el) => el.innerText).join(""),
        };
      }) + ")(" + large + ")",
    );
    assert.ok(result.overflow <= 0, label + " document exceeds viewport");
    assert.deepEqual(result.errors, [], label + " at " + result.w + " px");
    return result;
  }
  async drawer() {
    const before = await this.evaluate<number>("scrollY");
    await this.run("click", "main main button[title*='Sounding:']");
    await this.check(
      "document.querySelector('dialog[open] [data-stradella-column],dialog[open] .grip-treble')",
      "Missing chord diagram",
    );
    await this.check(
      "document.querySelector('dialog[open]').getBoundingClientRect().height <= .35*innerHeight+1",
      "Drawer exceeds 35 percent",
    );
    await this.check("scrollY === " + before, "Opening the drawer moved the sheet");
    await this.click("Close Grip Drawer");
    await this.check("!document.querySelector('dialog[open]')", "Drawer did not close");
  }
}

export async function audit(checks: (session: Session) => Promise<void>) {
  const server = await createServer({
    // Keep this audit from replacing a running dev server's worker modules.
    cacheDir: "node_modules/.vite-reader-audit",
    server: { host: "127.0.0.1", port: 5192, hmr: false },
    logLevel: "error",
  });
  const session = new Session();
  try {
    await server.listen();
    await session.run("open", server.resolvedUrls!.local[0]);
    await session.resize(375, 667);
    await session.waitFor(
      "!!document.querySelector('dialog[open] input[aria-label=\"Choose photo\"]')",
    );
    await checks(session);
    console.log("All browser checks passed.");
  } finally {
    try {
      await session.run("close");
    } finally {
      await server.close();
    }
  }
}
