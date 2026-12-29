import { useLayoutEffect, useRef, useState } from "react";
import type { ScoreDocument } from "../types/score.ts";
import { createMusicXmlExcerpt, createScoreRenderer } from "../lib/score/osmd.ts";

/** Cache only a few upright excerpts. When "next" becomes "now" its staff
 * can move immediately, without a second MusicXML parse or a blank frame. */
const rendered = new WeakMap<ScoreDocument, Map<number, SVGSVGElement>>();

export function ScoreNotation(
  { score, index, className }: { score: ScoreDocument; index: number; className?: string },
) {
  const host = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  useLayoutEffect(() => {
    const target = host.current;
    if (!target || score.source.kind !== "musicxml") return;
    setUnavailable(false);
    const cache = rendered.get(score) ?? new Map<number, SVGSVGElement>();
    rendered.set(score, cache);
    const existing = cache.get(index);
    if (existing) {
      target.replaceChildren(existing.cloneNode(true));
      return;
    }
    target.replaceChildren();
    const excerpt = createMusicXmlExcerpt(score.source.sanitizedXml, index, 1);
    if (!excerpt) {
      setUnavailable(true);
      return;
    }
    const stage = document.createElement("div");
    stage.style.cssText =
      "position:fixed;top:0;left:0;width:480px;visibility:hidden;pointer-events:none;overflow:hidden";
    stage.setAttribute("aria-hidden", "true");
    document.body.appendChild(stage);
    let active = true;
    void (async () => {
      try {
        const renderer = await createScoreRenderer(stage);
        if (!active) return;
        await renderer.load(excerpt);
        if (!active) return;
        renderer.render();
        const svg = stage.querySelector("svg");
        if (!svg) throw new Error("Missing notation");
        const { x, y, width, height } = svg.getBBox();
        if (!(width > 0 && height > 0)) throw new Error("Empty notation");
        svg.setAttribute("viewBox", [x - 5, y - 6, width + 10, height + 12].join(" "));
        svg.setAttribute("width", "100%");
        svg.setAttribute("height", "100%");
        svg.style.cssText = "width:100%;height:100%;display:block";
        if (cache.size >= 8) cache.delete(cache.keys().next().value!);
        cache.set(index, svg);
        target.replaceChildren(svg.cloneNode(true));
      } catch {
        if (active) setUnavailable(true);
      } finally {
        stage.remove();
      }
    })();
    return () => {
      active = false;
      stage.remove();
    };
  }, [score, index]);
  if (score.source.kind !== "musicxml") return null;
  return (
    <div className={className ?? "h-32 rounded-lg bg-white overflow-hidden"}>
      <div
        className={unavailable ? "hidden" : "h-full w-full"}
        ref={host}
        aria-label="Rendered score notation"
      />
      {unavailable && (
        <p className="p-3 text-sm text-zinc-800">
          Couldn’t render this staff. Check the original file.
        </p>
      )}
    </div>
  );
}
