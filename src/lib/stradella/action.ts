import type { ChordDetail, NoteSpelling } from "../../types/index.ts";
import { respellNoteLabel } from "../capo/enharmonics.ts";
import { getBassNoteForColumn } from "./layout.ts";

/** Make the physical column explicit for counter-bass notes. A standard
 * major button includes a third even when the written symbol suspends it. */
export function leftHandAction(detail: ChordDetail, spelling: NoteSpelling = "auto") {
  const { rootButton: root, chordButton: button, isOutOfRange } = detail.stradella;
  if (!root || isOutOfRange) {
    return { bass: "Check range", button: "", counter: false, substitute: false };
  }
  const counter = root.row === "counter-bass";
  const name = respellNoteLabel(root.note, spelling);
  const column = respellNoteLabel(getBassNoteForColumn(root.column), spelling);
  const bass = counter ? name + " counter on " + column : name + " bass";
  const row = button?.row === "seventh"
    ? "7th"
    : button?.row === "diminished"
    ? "dim"
    : button?.row;
  const chord = button ? respellNoteLabel(button.note, spelling) + " " + row : "";
  const substitute = !!button &&
    ["augmented", "sus2", "sus4", "sixNine", "altered", "minorSix", "sevenSharpEleven"].includes(
      detail.soundingChord.quality,
    );
  return { bass, counter, button: chord, substitute };
}
