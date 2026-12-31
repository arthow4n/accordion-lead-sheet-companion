import { useMemo } from "react";
import type { ImageBox, ScoreDocument } from "../types/score.ts";
import { confirmPhotoMeter, photoMeterChoices, timeLabel } from "../lib/score/photoMeter.ts";
import { PhotoCrop } from "./PhotoSource.tsx";

interface PhotoRhythmProps {
  model: ScoreDocument;
  active: ScoreDocument;
  image?: HTMLImageElement;
  first?: ImageBox;
  caution?: string;
  inspect: boolean;
  disabled: boolean;
  onChange: (reading?: ScoreDocument, inspect?: boolean) => void;
}

/** Keep the original print in sight when the reader got the meter wrong.
 * A matching bar length alone cannot distinguish compound and simple time. */
export function PhotoRhythm(
  { model, active, first, image, caution, inspect, disabled, onChange }: PhotoRhythmProps,
) {
  const meter = useMemo(() => photoMeterChoices(model), [model]);
  if (active === model && meter && image && first && !inspect) {
    return (
      <fieldset
        disabled={disabled}
        className="rounded-xl border border-amber-700 p-3 text-sm space-y-2"
      >
        <p role="status" className="text-amber-100">
          The reader saw {timeLabel(meter.read)}, but {meter.matches} bars fit{" "}
          {meter.choices.map(timeLabel).join(" or ")}. Note estimates are off.
        </p>
        <PhotoCrop image={image} box={first} label="Printed time signature in the opening bar" />
        <p>Choose the printed time only if it applies to this whole page.</p>
        <div className="flex gap-2 flex-wrap">
          {meter.choices.map((time) => (
            <button
              key={timeLabel(time)}
              type="button"
              className="tool-button flex-1 whitespace-nowrap"
              onClick={() => onChange(confirmPhotoMeter(model, time))}
            >
              Use {timeLabel(time)}
            </button>
          ))}
          <button type="button" className="tray-link" onClick={() => onChange()}>
            Keep print
          </button>
        </div>
      </fieldset>
    );
  }
  return (
    <fieldset className="space-y-1 text-sm" disabled={disabled}>
      {caution && (
        <p role="status" className="text-amber-100">
          {caution} {inspect
            ? "Check each bar before using its right-hand guide."
            : "Use the printed melody. Note estimates are off."}
        </p>
      )}
      <div className="flex items-center justify-between flex-wrap gap-1">
        {active !== model && active.time && (
          <button
            type="button"
            className="tray-link"
            onClick={() => onChange(model)}
          >
            {timeLabel(active.time)} · Change time
          </button>
        )}
        <button
          className="tool-button"
          type="button"
          onClick={() => caution ? onChange(active, !inspect) : onChange()}
        >
          {caution && !inspect ? "Inspect note estimates" : "Use printed melody"}
        </button>
      </div>
    </fieldset>
  );
}
