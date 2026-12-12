import { it, expect } from "vitest";
import {
  metrics,
  bootstrap,
  pairedPermutation,
  cohenKappa,
  extractionMetrics,
} from "../../evaluation/metrics/index.js";
it("computes perfect ranking and deduplicates retrieval", () => {
  expect(metrics(["a", "a", "b"], { a: 3, b: 2 })).toEqual({
    recall: 1,
    ndcg: 1,
    mrr: 1,
  });
});
it("computes reciprocal rank and graded discounted gain", () => {
  const r = metrics(["x", "a"], { a: 3 });
  expect(r.mrr).toBe(0.5);
  expect(r.ndcg).toBeCloseTo(1 / Math.log2(3), 12);
});
it("handles empty relevance", () => {
  expect(metrics([], { a: 0 })).toEqual({ recall: 0, ndcg: 0, mrr: 0 });
});
it("reproduces bootstrap intervals with fixed seed", () => {
  expect(bootstrap([0.2, 0.5, 0.8])).toEqual(bootstrap([0.2, 0.5, 0.8]));
  expect(bootstrap([1, 1, 1]).lower).toBe(1);
});
it("returns p=1 for identical paired systems", () => {
  expect(pairedPermutation([1, 0.5], [1, 0.5]).p_value).toBe(1);
});
it("validates paired samples and agreement", () => {
  expect(() => pairedPermutation([1], [])).toThrow();
  expect(cohenKappa([0, 1, 2], [0, 1, 2])).toBe(1);
  expect(cohenKappa([1], [1])).toBeNull();
});
it("calculates field precision and recall", () => {
  expect(extractionMetrics(["a", "b"], ["a", "c"])).toEqual({
    precision: 0.5,
    recall: 0.5,
    f1: 0.5,
  });
});
