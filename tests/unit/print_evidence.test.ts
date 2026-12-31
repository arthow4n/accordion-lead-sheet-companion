import { expect, test } from "vitest";
import type { PrintedMark } from "../../src/lib/score/printChords.ts";
import { readPageSymbols } from "../../src/lib/score/printEvidence.ts";

function mark(index: number, overrides: Partial<PrintedMark> = {}): PrintedMark {
  return {
    index,
    box: { x: index * 80, y: 0, width: 20, height: 24 },
    // Identical normalized ink except when overridden.
    sample: { ratio: .8, values: new Uint8Array(16).fill(255) },
    baseline: 1,
    height: 1.7,
    atEdge: false,
    best: .1,
    review: false,
    direction: undefined,
    letter: "E",
    raw: "E",
    ...overrides,
  };
}

const weak = { best: .14, review: true, raw: undefined };

test("a tentative letter needs visual support in two other bars and stays reviewable", () => {
  const unclear = mark(3, weak);
  for (const peers of [[], [mark(0)], [mark(0), mark(0)], [mark(0), mark(1, { best: .14 })]]) {
    expect(readPageSymbols([...peers, unclear]).at(-1)?.raw).toBeUndefined();
  }
  const result = readPageSymbols([unclear, mark(4), mark(6)]);
  expect(result.map((m) => m.index)).toEqual([3, 4, 6]);
  expect(result[0]).toMatchObject({ raw: "E", review: true, group: 1 });
  expect(result[0]).not.toHaveProperty("sample");
  expect(result.every((m) => m.group === 1)).toBe(true);
});
test("no root salvage, no expansion of directions, no harmony from similar shapes alone", () => {
  const symbols = readPageSymbols([
    mark(0),
    mark(1),
    mark(2),
    mark(3, { ...weak, letter: undefined }),
    mark(4, { ...weak, direction: "0" }),
    mark(5, { ...weak, direction: "p" }),
    mark(6, { ...weak, direction: "Fine" }),
    mark(7, { ...weak, direction: "2", baseline: 3 }),
    mark(8, { ...weak, atEdge: true, baseline: 3 }),
    mark(9, { ...weak, letter: "B" }),
    mark(10, { ...weak, height: .9 }),
  ]);
  expect(symbols.map((m) => m.index)).toEqual([0, 1, 2, 3, 4, 5, 9, 10]);
  expect(symbols.slice(3).every((m) => !m.raw && m.review)).toBe(true);
});
test("conflicting spellings and a chain of distorted marks cannot form one group", () => {
  const unreliable = (index: number, ratio: number) =>
    mark(index, { ...weak, sample: { ratio, values: new Uint8Array(16).fill(255) } });
  const symbols = readPageSymbols([
    mark(0, { raw: "E7" }),
    mark(1, { raw: "Em7" }),
    mark(2, { raw: "E7" }),
  ]);
  expect(symbols[0].group).toBe(symbols[2].group);
  expect(symbols[0].group).toBeDefined();
  expect(symbols[1].group).toBeUndefined();
  const chain = readPageSymbols([unreliable(0, .7), unreliable(1, .9), unreliable(2, 1.15)]);
  expect(chain[0].group).toBeDefined();
  expect(chain[0].group).not.toBe(chain[2].group);
});
test("avoid filtering unusual marks on sheets without a stable row of changes", () => {
  const header = mark(3, { ...weak, atEdge: true, baseline: 3 });
  expect(readPageSymbols([mark(0), mark(1), header])).toHaveLength(3);
  expect(readPageSymbols([mark(0), mark(1), mark(2, { baseline: 2 }), header])).toHaveLength(4);
  expect(readPageSymbols([mark(0), mark(1), mark(2), header])).toHaveLength(3);
});

test("three strong anchors stop weak lyric fragments becoming chords", () => {
  const result = readPageSymbols([
    mark(0),
    mark(1),
    mark(2),
    mark(3, { raw: "G", review: true, baseline: 4.5, best: .16 }),
    mark(4, { raw: "G/B", review: true, baseline: 4.5, best: .16 }),
    mark(5, { ...weak, direction: "0" }),
  ]);
  expect(result.flatMap((m) => m.raw ? [m.raw] : [])).toEqual(["E", "E", "E"]);
  expect(result.at(-1)?.index).toBe(5);
});
