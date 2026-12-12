import { describe, it, expect } from "vitest";
import { BM25, tokenize } from "../src/retrieval/bm25.js";
import { reciprocalRankFusion } from "../src/retrieval/rrf.js";
import {
  calculateScore,
  validateEvidence,
  defaultWeights,
} from "../src/ranking/score.js";
import { extractFields, normalizeSkill } from "../src/ingestion/parse.js";
describe("retrieval mathematics", () => {
  it("matches BM25 closed form for one document", () => {
    expect(
      new BM25([{ id: "a", text: "node node" }]).search("node")[0].score,
    ).toBeCloseTo((Math.log(1 + 0.5 / 1.5) * 2 * 2.2) / (2 + 1.2), 12);
  });
  it("normalizes equivalent skills", () => {
    expect(tokenize("Node.js NodeJS PostgreSQL Postgres")).toEqual([
      "nodejs",
      "nodejs",
      "postgresql",
      "postgresql",
    ]);
  });
  it("handles empty corpora and absent terms", () => {
    expect(new BM25([]).search("node")).toEqual([]);
    expect(new BM25([{ id: "a", text: "" }]).search("node")).toEqual([]);
  });
  it("orders ties by ID", () => {
    expect(
      new BM25([
        { id: "b", text: "node" },
        { id: "a", text: "node" },
      ])
        .search("node")
        .map((x) => x.id),
    ).toEqual(["a", "b"]);
  });
  it("rejects invalid parameters and duplicate IDs", () => {
    expect(() => new BM25([], { b: 2 })).toThrow();
    expect(
      () =>
        new BM25([
          { id: "x", text: "" },
          { id: "x", text: "" },
        ]),
    ).toThrow();
  });
  it("fuses ranks independently of raw score scales", () => {
    const r = reciprocalRankFusion({
      bm25: [
        { id: "a", score: 900 },
        { id: "b", score: 20 },
      ],
      dense: [
        { id: "b", score: 0.9 },
        { id: "a", score: 0.8 },
      ],
    });
    expect(r[0].score).toBeCloseTo(1 / 61 + 1 / 62, 12);
    expect(r[0].id).toBe("a");
  });
  it("does not count duplicate chunk hits as multiple candidates", () => {
    expect(
      reciprocalRankFusion({
        dense: [{ id: "a" }, { id: "a" }, { id: "b" }],
      })[1].score,
    ).toBeCloseTo(1 / 62, 12);
  });
});
describe("scoring and evidence", () => {
  it("computes normalized weighted score", () => {
    expect(
      calculateScore({
        required: 1,
        experience: 0.5,
        preferred: 0,
        semantic: 1,
        qualifications: 0.5,
      }),
    ).toBe(67.5);
  });
  it("rejects non-normalized criteria and bad weights", () => {
    expect(() => calculateScore({ required: 2 }, defaultWeights)).toThrow();
    expect(() =>
      calculateScore({}, { ...defaultWeights, required: 34 }),
    ).toThrow();
  });
  it("preserves source spans while normalizing", () => {
    const sections = [{ id: "p1", text: "Built Node.js APIs." }];
    const field = extractFields(sections)[0];
    expect(normalizeSkill(field.value)).toBe("nodejs");
    expect(validateEvidence({ sections }, field.source_span)).toBe(true);
    expect(field.confidence).toBeNull();
  });
  it("rejects fabricated quotations and invalid offsets", () => {
    const d = { sections: [{ id: "p1", text: "Node.js" }] };
    expect(
      validateEvidence(d, {
        section_id: "p1",
        start: 0,
        end: 7,
        text: "Python!",
      }),
    ).toBe(false);
    expect(
      validateEvidence(d, {
        section_id: "p1",
        start: -1,
        end: 7,
        text: "Node.js",
      }),
    ).toBe(false);
  });
});
