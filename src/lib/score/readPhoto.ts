import type { ScorePhotoPreprocessingResult } from "../../types/score.ts";
import { decodePhotoForGuidance } from "./photoGuidance.ts";
import { preprocessScorePhoto } from "./photoPreprocessing.ts";
import { readPrintDetail } from "./printDetail.ts";
import { extractStaffCropTensor } from "./omrPreprocessing.ts";
import { terminateOmrWorker, transcribeStripsWithOmr } from "./omrClient.ts";

export async function readPrintedPage(file: Blob, signal: AbortSignal) {
  const decoded = await decodePhotoForGuidance(file);
  try {
    const scan = await preprocessScorePhoto(decoded.bitmap, { signal });
    try {
      return await readPrintDetail(decoded.bitmap, scan, signal);
    } catch {
      signal.throwIfAborted();
      // A constrained device can still use the first, whole-page pass.
      return scan;
    }
  } finally {
    decoded.close();
  }
}

/** Only the upper staff of each connected system is a candidate for the
 * right-hand melody. Bound image memory before copying RGBA pixels. */
async function readUpperMelody(
  file: File,
  scan: ScorePhotoPreprocessingResult,
  signal: AbortSignal,
) {
  const decoded = await decodePhotoForGuidance(file);
  try {
    signal.throwIfAborted();
    const scale = Math.min(1, 2400 / Math.max(decoded.width, decoded.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(decoded.width * scale);
    canvas.height = Math.round(decoded.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Cannot read this photo on this device.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(decoded.bitmap, 0, 0, canvas.width, canvas.height);
    const raw = ctx.getImageData(0, 0, canvas.width, canvas.height);
    canvas.width = canvas.height = 1;
    return scan.systems.map(({ staves: [staff] }) =>
      extractStaffCropTensor(raw, staff.box, staff.id, {
        headroomRatio: 0,
        footroomRatio: 0,
        deskewAngleDegrees: scan.deskewAngleDegrees,
      })
    );
  } finally {
    decoded.close();
  }
}

export async function addPhotoMelody(
  file: File,
  scan: ScorePhotoPreprocessingResult,
  signal: AbortSignal,
  onProgress: (message: string) => void,
) {
  const strips = await readUpperMelody(file, scan, signal);
  signal.throwIfAborted();
  try {
    const result = await transcribeStripsWithOmr(strips, {
      signal,
      transferBuffer: true,
      onProgress: ({ current, total }) =>
        onProgress("Reading melody · line " + current + " of " + total),
    });
    return result.scoreDoc;
  } finally {
    if (!signal.aborted) terminateOmrWorker();
  }
}
