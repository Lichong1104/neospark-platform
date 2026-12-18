import type { VideoDurationRange, VideoModelsData } from "@/types/video";

/**
 * 视频模型配置相关的纯工具函数。
 * 抽取自 CanvasVideoGenCompose，供 LandingComposer（过渡页参数）与
 * CanvasVideoGenCompose（画布视频生成节点）共用。
 */

export const normalizeVideoRatio = (ratio: string) => ratio.replace(/\s+/g, "");

export const VIDEO_DURATION_MIN = 4;
export const VIDEO_DURATION_MAX = 30;
export const VIDEO_DURATION_MAX_NON_25 = 15;
/** HappyWan（happywan / happywan-prime）时长范围 2~45 秒 */
export const VIDEO_DURATION_MIN_HAPPYWAN = 2;
export const VIDEO_DURATION_MAX_HAPPYWAN = 45;

/** Omni 模型集合（含 Vertex AI Gemini Omni Flash） */
export const OMNI_MODELS = new Set([
  "omni-fast",
  "omni-fast-v2v",
  "gemini-omni-flash-preview",
]);
export const isOmniModel = (model: string) => OMNI_MODELS.has(model);

/** MiniMax-H3 模型集合 */
export const MINIMAX_H3_MODELS = new Set(["minimax-h3"]);
export const isMinimaxH3Model = (model: string) => MINIMAX_H3_MODELS.has(model);

/** 阿里云 DashScope Wan 3.0 模型集合 */
export const WAN3_MODELS = new Set(["wan3.0-video"]);
export const isWan3Model = (model: string) => WAN3_MODELS.has(model);

/** 阿里云百炼 HappyWan 模型集合 */
export const HAPPYWAN_MODELS = new Set(["happywan", "happywan-prime"]);
export const isHappywanModel = (model: string | undefined) =>
  model ? HAPPYWAN_MODELS.has(model) : false;

/** Kling 4.0（Moyu 网关）模型集合 */
export const KLING_V4_MODELS = new Set(["kling-v4", "kling-v4-flash"]);
export const isKlingV4Model = (model: string | undefined) =>
  model ? KLING_V4_MODELS.has(model) : false;

/** Kling 4.0 时长范围：kling-v4 3~30 秒，kling-v4-flash 3~20 秒 */
export const VIDEO_DURATION_MIN_KLING_V4 = 3;
export const VIDEO_DURATION_MAX_KLING_V4 = 30;
export const VIDEO_DURATION_MAX_KLING_V4_FLASH = 20;

/** Kling 4.5 Preview（Moyu 网关）模型集合 */
export const KLING_V45_MODELS = new Set(["kling-v4.5-preview"]);
export const isKlingV45Model = (model: string | undefined) =>
  model ? KLING_V45_MODELS.has(model) : false;

/** Kling 4.5 Preview 文生视频支持的宽高比 */
export const KLING_V45_RATIOS = new Set([
  "adaptive",
  "21:9",
  "16:9",
  "4:3",
  "1:1",
  "3:4",
  "9:16",
]);

export const getModelRatioOptions = (
  apiRatios: string[] | undefined,
  model: string | undefined
): string[] => {
  if (!isKlingV45Model(model)) return apiRatios ?? [];
  const filtered = (apiRatios ?? []).filter((r) =>
    KLING_V45_RATIOS.has(normalizeVideoRatio(r))
  );
  return filtered.length
    ? filtered
    : ["adaptive", "16:9", "4:3", "1:1", "3:4", "9:16", "21:9"];
};

/** Kling 4.5 Preview 时长范围 3~45 秒 */
export const VIDEO_DURATION_MIN_KLING_V45 = 3;
export const VIDEO_DURATION_MAX_KLING_V45 = 45;

/** 是否支持生成音频：Kling 4.0 / 4.5 不支持 */
export const supportsGenerateAudio = (model: string) =>
  !isOmniModel(model) &&
  !isMinimaxH3Model(model) &&
  !isWan3Model(model) &&
  !isKlingV4Model(model) &&
  !isKlingV45Model(model);

/** 是否支持参考图片/参考视频/参考音频：Kling 4.5 Preview 不支持 */
export const supportsReferenceMedia = (model: string) =>
  !isKlingV45Model(model);

/** 是否支持尾帧：kling-v4-flash 不支持尾帧 */
export const supportsLastFrame = (model: string | undefined) =>
  model !== "kling-v4-flash";

/** 是否支持中间关键帧：仅 kling-v4 支持 */
export const supportsMiddleFrames = (model: string | undefined) =>
  model === "kling-v4";

/**
 * 支持参考语音输入的模型（与后端真实消费能力保持一致）：
 * - Moyu 系（seedance）→ metadata.content 中 audio_url 项
 * - MiniMax-H3 / Wan3.0-video → 上游原生支持
 * 其余模型（gemini-omni-flash、omni-fast 系、kling 系、kling-v4 系、grok-imagine）后端会忽略音频参数。
 */
const REFERENCE_AUDIO_MODELS = new Set([
  "seedance-2.5",
  "seedance-2.0",
  "seedance-2.0-fast",
  "minimax-h3",
  "wan3.0-video",
  "happywan",
  "happywan-prime",
]);
export const supportsReferenceAudio = (model: string) =>
  REFERENCE_AUDIO_MODELS.has(model);

/** 支持文档输入（doc/xls/ppt/pdf/md 等，最多 1 个，≤100MB）：仅 Wan3.0 */
export const supportsDocumentInput = (model: string) => isWan3Model(model);

/** 判断模型是否只发送基础参数（不携带 generate_audio / watermark） */
export const isBaseParamsOnlyModel = (model: string) =>
  isOmniModel(model) || isMinimaxH3Model(model) || isWan3Model(model);

/** 返回模型支持的最大参考图数量 */
export const getMaxRefImages = (model: string) => (isOmniModel(model) ? 5 : 9);

/** 根据模型返回支持的最大时长：HappyWan / Kling 4.5 45 秒，Kling 4.0 30 秒（Flash 20 秒），Seedance 2.5 / Wan 3.0 30 秒，其他 15 秒。 */
export const getModelMaxDuration = (model: string | undefined): number =>
  isHappywanModel(model)
    ? VIDEO_DURATION_MAX_HAPPYWAN
    : isKlingV45Model(model)
      ? VIDEO_DURATION_MAX_KLING_V45
      : model === "kling-v4"
        ? VIDEO_DURATION_MAX_KLING_V4
        : model === "kling-v4-flash"
          ? VIDEO_DURATION_MAX_KLING_V4_FLASH
          : model === "seedance-2.5" || model === "wan3.0-video"
            ? VIDEO_DURATION_MAX
            : VIDEO_DURATION_MAX_NON_25;

/** 根据模型返回支持的最小时长：HappyWan 2 秒，Kling 4.0 / 4.5 3 秒，其他 4 秒。 */
export const getModelMinDuration = (model: string | undefined): number =>
  isHappywanModel(model)
    ? VIDEO_DURATION_MIN_HAPPYWAN
    : isKlingV4Model(model) || isKlingV45Model(model)
      ? VIDEO_DURATION_MIN_KLING_V4
      : VIDEO_DURATION_MIN;

export const defaultDurationOptions = (): string[] =>
  Array.from({ length: VIDEO_DURATION_MAX_NON_25 - VIDEO_DURATION_MIN + 1 }, (_, i) =>
    String(VIDEO_DURATION_MIN + i)
  );

export const defaultDurationOptionsForModel = (model: string): string[] => {
  const max = getModelMaxDuration(model);
  const min = getModelMinDuration(model);
  return Array.from({ length: max - min + 1 }, (_, i) => String(min + i));
};

/** 解析 durations：兼容旧的全局单条格式与新的按模型 record 格式（含 default 兜底） */
export const resolveDurationRange = (
  d: VideoModelsData["durations"] | undefined,
  model?: string
): VideoDurationRange | undefined => {
  if (!d) return undefined;
  if ("min" in d) return d;
  return (model ? d[model] : undefined) ?? d["default"];
};

export const mergeDurationOptionsFromApi = (
  d: VideoModelsData["durations"] | undefined,
  model?: string
): string[] => {
  const max = getModelMaxDuration(model);
  const modelMin = getModelMinDuration(model);
  const range = resolveDurationRange(d, model);
  if (!range) return defaultDurationOptionsForModel(model ?? "");
  const min = Number.isFinite(range.min) ? range.min : modelMin;
  const apiMax = Number.isFinite(range.max) ? range.max : max;
  const lo = Math.max(modelMin, Math.ceil(min));
  const hi = Math.min(max, Math.floor(apiMax));
  if (lo > hi) return defaultDurationOptionsForModel(model ?? "");
  return Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
};

export function pickDurationInOptions(value: string, options: string[]): string {
  if (options.includes(value)) return value;
  return options[0] ?? "5";
}

/** `VideoModelsData.resolutions` 可能是数组或按模型的 record，统一取成一个列表。 */
export function resolveResolutionList(
  resolutions: VideoModelsData["resolutions"] | undefined
): string[] {
  if (Array.isArray(resolutions)) return resolutions;
  const first = Object.values(resolutions ?? {})[0];
  return Array.isArray(first) ? first : [];
}
