import { expect, test } from "@playwright/test";
import { quantileBreaks } from "../src/lib/quantiles";

test("map classes split values into fifths", () => {
  expect(quantileBreaks([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])).toEqual([2, 4, 6, 8]);
});

test("tied values merge map classes instead of repeating them", () => {
  expect(quantileBreaks([0, 0, 0, 0, 0, 0, 0, 1, 2, 3])).toEqual([0, 1]);
  expect(quantileBreaks([1, 5, 5, 5, 5])).toEqual([1]);
  expect(quantileBreaks([4, 4, 4])).toEqual([]);
  expect(quantileBreaks([])).toEqual([]);
});
