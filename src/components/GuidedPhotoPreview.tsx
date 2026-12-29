import { useState } from "react";
import type { ScorePhotoLayout } from "../types/score.ts";
import { adjustPhotoMeasureBox, createInitialPhotoLayout } from "../lib/score/photoGuidance.ts";
import { useSourcePhoto } from "./PhotoSource.tsx";

export interface GuidedPhotoPreviewProps {
  file: File;
  layout?: ScorePhotoLayout;
  onLayoutChange?: (layout: ScorePhotoLayout) => void;
  showMeasureBoxes?: boolean;
  image?: HTMLImageElement;
  index?: number;
  onSelect?: (index: number) => void;
}

/** The photograph and all outlines share one SVG viewport. This also handles
 * a portrait source displayed in a short, wide preview. */
export function GuidedPhotoPreview(
  { file, layout, onLayoutChange, showMeasureBoxes = true, image: provided, index, onSelect }:
    GuidedPhotoPreviewProps,
) {
  const local = useSourcePhoto(provided ? undefined : file);
  const image = provided ?? local.image;
  const [changed, setChanged] = useState<ScorePhotoLayout>();
  const [choice, setChoice] = useState(0);
  const selected = index ?? choice;
  const select = (i: number) => {
    setChoice(i);
    onSelect?.(i);
  };
  const page = layout ?? changed ??
    (image ? createInitialPhotoLayout(image.naturalWidth, image.naturalHeight) : undefined);
  if (!page) {
    return <p role="status">{local.missing ? "Could not open this photo." : "Opening photo…"}</p>;
  }
  const { width, height } = page.page;
  const current = page.measures[selected];
  const adjust = (field: "x" | "y" | "width" | "height", value: number) => {
    if (!current || !Number.isFinite(value)) return;
    const updated = adjustPhotoMeasureBox(page, current.id, { ...current.box, [field]: value });
    setChanged(updated);
    onLayoutChange?.(updated);
  };
  return (
    <div className="space-y-2">
      {image && (
        <svg
          viewBox={"0 0 " + width + " " + height}
          role="img"
          aria-label="Original page and detected bars"
          className="w-full max-h-[58dvh] rounded-lg bg-zinc-900"
        >
          <image href={image.src} width={width} height={height} preserveAspectRatio="none" />
          {showMeasureBoxes &&
            page.measures.map(({ box: b, id }, i) => (
              <polygon
                key={id}
                points={(b.corners ??
                  [
                    b.x,
                    b.y,
                    b.x + b.width,
                    b.y,
                    b.x + b.width,
                    b.y + b.height,
                    b.x,
                    b.y + b.height,
                  ]).join(" ")}
                fill={i === selected ? "#f59e0b30" : "transparent"}
                stroke={i === selected ? "#d97706" : "#0369a1"}
                vectorEffect="non-scaling-stroke"
                strokeWidth={i === selected ? 2 : 1}
                className="cursor-pointer"
                onClick={() => select(i)}
              />
            ))}
        </svg>
      )}
      <div className="text-xs text-zinc-400">
        {width} × {height}px ·{" "}
        {page.measures.length > 1 ? "Tap a box to visit that bar." : "Photo reference"}
      </div>
      {showMeasureBoxes && current && onLayoutChange && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-zinc-300 min-h-[44px] py-3">
            Adjust measure boundary
          </summary>
          <select
            aria-label="Measure to adjust"
            value={selected}
            className="music-field"
            onChange={(e) => select(Number(e.target.value))}
          >
            {page.measures.map((m, i) => <option key={m.id} value={i}>Measure {i + 1}</option>)}
          </select>
          <p className="mt-2 text-sm text-zinc-400">
            Adjusting a box uses a straight crop of the original photo.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {(["x", "y", "width", "height"] as const).map((field) => (
              <label key={field} className="text-sm text-zinc-300">
                {field === "x"
                  ? "Left"
                  : field === "y"
                  ? "Top"
                  : field === "width"
                  ? "Width"
                  : "Height"}
                <input
                  className="music-field"
                  type="number"
                  min={0}
                  value={Math.round(current.box[field])}
                  onChange={(e) =>
                    adjust(field, e.currentTarget.valueAsNumber)}
                />
              </label>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
