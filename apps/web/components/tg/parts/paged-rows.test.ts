import { describe, expect, it } from "vitest";
import { chunk } from "./paged-rows";

describe("pages of a long list", () => {
  it("splits rows into pages of the given size, the last one shorter", () => {
    expect(chunk([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4)).toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10]]);
    expect(chunk([1, 2], 4)).toEqual([[1, 2]]);
    expect(chunk([], 4)).toEqual([]);
  });
});
