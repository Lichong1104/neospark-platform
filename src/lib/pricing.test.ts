import { describe, expect, it } from "vitest";

import { calculateVideoEstimatedCost } from "./pricing";

describe("calculateVideoEstimatedCost - Kling 4.0", () => {
  it("kling-v4 720p / 1080p 按元/秒单价与 7.9 折补偿计费", () => {
    expect(calculateVideoEstimatedCost("kling-v4", 5, "720p", "16:9")).toBe(91);
    expect(calculateVideoEstimatedCost("kling-v4", 10, "720p", "16:9")).toBe(181);
    expect(calculateVideoEstimatedCost("kling-v4", 5, "1080p", "16:9")).toBe(136);
  });

  it("kling-v4-flash 仅支持 720p", () => {
    expect(calculateVideoEstimatedCost("kling-v4-flash", 5, "720p", "16:9")).toBe(55);
    expect(calculateVideoEstimatedCost("kling-v4-flash", 5, "1080p", "16:9")).toBeNull();
  });

  it("不支持的档位返回 null", () => {
    expect(calculateVideoEstimatedCost("kling-v4", 5, "480p", "16:9")).toBeNull();
    expect(calculateVideoEstimatedCost("kling-v4", 0, "720p", "16:9")).toBeNull();
  });
});

describe("calculateVideoEstimatedCost - Kling 4.5 Preview", () => {
  it("480p / 1080p 按元/秒单价与 7.9 折补偿计费", () => {
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 5, "480p", "16:9")
    ).toBe(28);
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 10, "480p", "16:9")
    ).toBe(55);
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 45, "480p", "16:9")
    ).toBe(245);
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 5, "1080p", "16:9")
    ).toBe(109);
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 10, "1080p", "16:9")
    ).toBe(217);
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 30, "1080p", "16:9")
    ).toBe(651);
  });

  it("不支持的档位返回 null", () => {
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 5, "720p", "16:9")
    ).toBeNull();
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 5, "4k", "16:9")
    ).toBeNull();
    expect(
      calculateVideoEstimatedCost("kling-v4.5-preview", 0, "1080p", "16:9")
    ).toBeNull();
  });
});
