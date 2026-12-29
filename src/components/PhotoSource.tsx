import { useEffect, useRef, useState } from "react";
import type { ImageBox } from "../types/score.ts";
import { cropSize, drawPhotoCrop } from "../lib/score/rectification.ts";
import { getScoreAsset } from "../lib/storage/songbook.ts";

/** Share one decoded page between current, next and correction views. Never
 * show a crop from the previous source during an asynchronous song change. */
export function useSourcePhoto(source?: Blob | string) {
  const [loaded, setLoaded] = useState<{ source: Blob | string; image?: HTMLImageElement }>();
  useEffect(() => {
    if (!source) return;
    let active = true, url = "";
    void (async () => {
      try {
        const blob = await (typeof source === "string" ? getScoreAsset(source) : source);
        if (!active) return;
        if (!blob) throw new Error("Missing photo");
        const image = new Image();
        url = URL.createObjectURL(blob);
        image.src = url;
        await image.decode();
        if (active) setLoaded({ source, image });
      } catch {
        if (active) setLoaded({ source });
      }
    })();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);
  return {
    image: source && loaded?.source === source ? loaded.image : undefined,
    missing: !!source && loaded?.source === source && !loaded.image,
  };
}

interface PhotoCropProps {
  image: HTMLImageElement;
  box: ImageBox;
  label: string;
  className?: string;
}
export function PhotoCrop({ image, box, label, className }: PhotoCropProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = cropSize(box);
  useEffect(() => {
    if (ref.current) drawPhotoCrop(ref.current, image, box);
  }, [box, image]);
  return (
    <canvas
      aria-label={label}
      role="img"
      ref={ref}
      className={className ?? "block w-full max-h-40 object-contain rounded-lg bg-white"}
      style={{ aspectRatio: Math.max(.1, size.width / Math.max(1, size.height)) }}
    />
  );
}
