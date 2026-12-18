import { describe, expect, it } from "vitest";

import {
  getModelMaxDuration,
  getModelMinDuration,
  getModelRatioOptions,
  mergeDurationOptionsFromApi,
  resolveDurationRange,
  supportsDocumentInput,
  supportsGenerateAudio,
  supportsLastFrame,
  supportsMiddleFrames,
  supportsReferenceAudio,
  supportsReferenceMedia,
} from "./videoModelUtils";
import type { VideoDurationRange, VideoModelsData } from "@/types/video";

const GLOBAL_RANGE: VideoDurationRange = { min: 4, max: 15, default: 5 };
const PER_MODEL: Record<string, VideoDurationRange> = {
  default: GLOBAL_RANGE,
  "seedance-2.5": { min: 4, max: 30, default: 5 },
  "wan3.0-video": { min: 4, max: 30, default: 5 },
  happywan: { min: 2, max: 45, default: 5 },
  "happywan-prime": { min: 2, max: 45, default: 5 },
  "kling-v4": { min: 3, max: 30, default: 5 },
  "kling-v4-flash": { min: 3, max: 20, default: 5 },
  "kling-v4.5-preview": { min: 3, max: 45, default: 30 },
};

describe("getModelMaxDuration", () => {
  it("Seedance 2.5 / Wan 3.0 / Kling 4.0 最长 30 秒，Flash 20 秒，HappyWan / Kling 4.5 45 秒，其他模型 15 秒", () => {
    expect(getModelMaxDuration("seedance-2.5")).toBe(30);
    expect(getModelMaxDuration("wan3.0-video")).toBe(30);
    expect(getModelMaxDuration("happywan")).toBe(45);
    expect(getModelMaxDuration("happywan-prime")).toBe(45);
    expect(getModelMaxDuration("kling-v4")).toBe(30);
    expect(getModelMaxDuration("kling-v4-flash")).toBe(20);
    expect(getModelMaxDuration("kling-v4.5-preview")).toBe(45);
    expect(getModelMaxDuration("kling-3.0")).toBe(15);
    expect(getModelMaxDuration(undefined)).toBe(15);
  });
});

describe("getModelMinDuration", () => {
  it("HappyWan 最短 2 秒，Kling 4.0 / 4.5 3 秒，其他模型 4 秒", () => {
    expect(getModelMinDuration("happywan")).toBe(2);
    expect(getModelMinDuration("happywan-prime")).toBe(2);
    expect(getModelMinDuration("kling-v4")).toBe(3);
    expect(getModelMinDuration("kling-v4-flash")).toBe(3);
    expect(getModelMinDuration("kling-v4.5-preview")).toBe(3);
    expect(getModelMinDuration("seedance-2.5")).toBe(4);
    expect(getModelMinDuration(undefined)).toBe(4);
  });
});

describe("resolveDurationRange", () => {
  it("兼容旧的全局单条格式", () => {
    expect(resolveDurationRange(GLOBAL_RANGE, "wan3.0-video")).toBe(
      GLOBAL_RANGE
    );
  });

  it("按模型取 record 中的条目", () => {
    expect(resolveDurationRange(PER_MODEL, "wan3.0-video")?.max).toBe(30);
    expect(resolveDurationRange(PER_MODEL, "kling-3.0")).toBe(GLOBAL_RANGE);
  });

  it("未知模型回退 default 条目", () => {
    expect(resolveDurationRange(PER_MODEL, "unknown-model")).toBe(
      GLOBAL_RANGE
    );
    expect(resolveDurationRange(PER_MODEL, undefined)).toBe(GLOBAL_RANGE);
  });

  it("无数据时返回 undefined", () => {
    expect(resolveDurationRange(undefined, "wan3.0-video")).toBeUndefined();
  });
});

describe("mergeDurationOptionsFromApi", () => {
  const opts = (n: number) =>
    Array.from({ length: n }, (_, i) => String(4 + i));

  it("无 durations 数据时按前端模型上限生成", () => {
    expect(mergeDurationOptionsFromApi(undefined, "wan3.0-video")).toEqual(
      opts(27)
    );
    expect(mergeDurationOptionsFromApi(undefined, "kling-3.0")).toEqual(
      opts(12)
    );
  });

  it("旧全局格式 max=15 时 Wan 模型也被限制在 15 秒", () => {
    expect(mergeDurationOptionsFromApi(GLOBAL_RANGE, "wan3.0-video")).toEqual(
      opts(12)
    );
  });

  it("按模型 record 时 Wan 3.0 / Seedance 2.5 开放到 30 秒", () => {
    const durations = PER_MODEL as VideoModelsData["durations"];
    expect(mergeDurationOptionsFromApi(durations, "wan3.0-video")).toEqual(
      opts(27)
    );
    expect(mergeDurationOptionsFromApi(durations, "seedance-2.5")).toEqual(
      opts(27)
    );
    expect(mergeDurationOptionsFromApi(durations, "kling-3.0")).toEqual(
      opts(12)
    );
  });

  it("HappyWan 开放 2~45 秒", () => {
    const durations = PER_MODEL as VideoModelsData["durations"];
    const hw = mergeDurationOptionsFromApi(durations, "happywan");
    expect(hw[0]).toBe("2");
    expect(hw[hw.length - 1]).toBe("45");
    expect(hw).toHaveLength(44);
    expect(mergeDurationOptionsFromApi(durations, "happywan-prime")).toHaveLength(44);
  });

  it("Kling 4.0 开放 3~30 秒，Flash 3~20 秒", () => {
    const durations = PER_MODEL as VideoModelsData["durations"];
    const kv4 = mergeDurationOptionsFromApi(durations, "kling-v4");
    expect(kv4[0]).toBe("3");
    expect(kv4[kv4.length - 1]).toBe("30");
    expect(kv4).toHaveLength(28);
    const flash = mergeDurationOptionsFromApi(durations, "kling-v4-flash");
    expect(flash[0]).toBe("3");
    expect(flash[flash.length - 1]).toBe("20");
    expect(flash).toHaveLength(18);
  });

  it("无 durations 数据时 Kling 4.0 也按模型上下限生成", () => {
    const kv4 = mergeDurationOptionsFromApi(undefined, "kling-v4");
    expect(kv4[0]).toBe("3");
    expect(kv4[kv4.length - 1]).toBe("30");
    const flash = mergeDurationOptionsFromApi(undefined, "kling-v4-flash");
    expect(flash[0]).toBe("3");
    expect(flash[flash.length - 1]).toBe("20");
  });

  it("Kling 4.5 Preview 开放 3~45 秒，默认 30 秒", () => {
    const durations = PER_MODEL as VideoModelsData["durations"];
    const kv45 = mergeDurationOptionsFromApi(durations, "kling-v4.5-preview");
    expect(kv45[0]).toBe("3");
    expect(kv45[kv45.length - 1]).toBe("45");
    expect(kv45).toHaveLength(43);
    expect(resolveDurationRange(durations, "kling-v4.5-preview")?.default).toBe(30);
    const noData = mergeDurationOptionsFromApi(undefined, "kling-v4.5-preview");
    expect(noData[0]).toBe("3");
    expect(noData[noData.length - 1]).toBe("45");
  });
});

describe("supportsReferenceAudio", () => {
  it("Seedance 系 / MiniMax-H3 / Wan3.0 支持参考语音", () => {
    expect(supportsReferenceAudio("seedance-2.5")).toBe(true);
    expect(supportsReferenceAudio("seedance-2.0")).toBe(true);
    expect(supportsReferenceAudio("seedance-2.0-fast")).toBe(true);
    expect(supportsReferenceAudio("minimax-h3")).toBe(true);
    expect(supportsReferenceAudio("wan3.0-video")).toBe(true);
    expect(supportsReferenceAudio("happywan")).toBe(true);
    expect(supportsReferenceAudio("happywan-prime")).toBe(true);
  });

  it("其他模型不支持参考语音", () => {
    expect(supportsReferenceAudio("gemini-omni-flash-preview")).toBe(false);
    expect(supportsReferenceAudio("omni-fast")).toBe(false);
    expect(supportsReferenceAudio("omni-fast-v2v")).toBe(false);
    expect(supportsReferenceAudio("kling-3.0")).toBe(false);
    expect(supportsReferenceAudio("kling-3.0-omni")).toBe(false);
    expect(supportsReferenceAudio("kling-v4")).toBe(false);
    expect(supportsReferenceAudio("kling-v4-flash")).toBe(false);
    expect(supportsReferenceAudio("kling-v4.5-preview")).toBe(false);
    expect(supportsReferenceAudio("grok-imagine-video")).toBe(false);
  });
});

describe("Kling 4.5 Preview 能力开关", () => {
  it("不支持生成音频", () => {
    expect(supportsGenerateAudio("kling-v4.5-preview")).toBe(false);
  });

  it("支持尾帧，不支持中间关键帧", () => {
    expect(supportsLastFrame("kling-v4.5-preview")).toBe(true);
    expect(supportsMiddleFrames("kling-v4.5-preview")).toBe(false);
  });

  it("不支持参考图/参考视频/参考音频", () => {
    expect(supportsReferenceMedia("kling-v4.5-preview")).toBe(false);
    expect(supportsReferenceMedia("kling-v4")).toBe(true);
    expect(supportsReferenceMedia("seedance-2.5")).toBe(true);
  });

  it("文生视频比例过滤掉 3:2 / 2:3", () => {
    const apiRatios = [
      "adaptive",
      "16:9",
      "4:3",
      "1:1",
      "3:4",
      "9:16",
      "21:9",
      "3:2",
      "2:3",
    ];
    expect(getModelRatioOptions(apiRatios, "kling-v4.5-preview")).toEqual([
      "adaptive",
      "16:9",
      "4:3",
      "1:1",
      "3:4",
      "9:16",
      "21:9",
    ]);
    expect(getModelRatioOptions(apiRatios, "seedance-2.5")).toEqual(apiRatios);
  });
});

describe("Kling 4.0 能力开关", () => {
  it("不支持生成音频", () => {
    expect(supportsGenerateAudio("kling-v4")).toBe(false);
    expect(supportsGenerateAudio("kling-v4-flash")).toBe(false);
    expect(supportsGenerateAudio("seedance-2.0")).toBe(true);
    expect(supportsGenerateAudio("kling-3.0")).toBe(true);
  });

  it("kling-v4 支持尾帧，Flash 不支持", () => {
    expect(supportsLastFrame("kling-v4")).toBe(true);
    expect(supportsLastFrame("kling-v4-flash")).toBe(false);
    expect(supportsLastFrame("seedance-2.0")).toBe(true);
  });

  it("仅 kling-v4 支持中间关键帧", () => {
    expect(supportsMiddleFrames("kling-v4")).toBe(true);
    expect(supportsMiddleFrames("kling-v4-flash")).toBe(false);
    expect(supportsMiddleFrames("seedance-2.0")).toBe(false);
  });
});

describe("supportsDocumentInput", () => {
  it("仅 Wan3.0 支持文档输入", () => {
    expect(supportsDocumentInput("wan3.0-video")).toBe(true);
    expect(supportsDocumentInput("seedance-2.5")).toBe(false);
    expect(supportsDocumentInput("minimax-h3")).toBe(false);
    expect(supportsDocumentInput("kling-3.0")).toBe(false);
  });
});
