import type { ModelsConfigMap } from "@/types/drawing";

/**
 * 视频生成预估积分计算
 *
 * 与后端 services/video_service_v2.py 的 _calculate_token_cost + 额外倍数保持一致。
 * Seedance 2.0 / 2.0-fast 使用 2.0 倍系数，其他模型使用 1.1 倍系数。
 * Seedance 2.0 系列按新版官方定价计算：
 *   tokens = duration * width * height * 24 / 1024
 *   积分 = tokens * 单价(元/百万) / 70_000 * multiplier
 *
 * 其中 70_000 = 1_000_000 * 0.07（1 元 = 1/0.07 积分）。
 */

// 新版 Seedance 2.0 / 2.5 官方 token 单价（元/百万 tokens），不含视频输入场景
const SEEDANCE_TOKEN_PRICE_PER_MILLION: Record<string, Record<string, number>> = {
  "seedance-2.0": {
    "480p": 46,
    "720p": 46,
    "1080p": 51,
    "4k": 26,
  },
  "seedance-2.0-fast": {
    "480p": 37,
    "720p": 37,
  },
  "seedance-2.0-mini": {
    "480p": 23,
    "720p": 23,
  },
  "seedance-2.5": {
    "480p": 70,
    "720p": 70,
    "1080p": 70,
    "4k": 70,
  },
};

// 各分辨率在长边上的基准像素（对应新版 CSV 的 16:9 长边）
const SEEDANCE_LONG_EDGE_PIXELS: Record<string, number> = {
  "480p": 864,
  "720p": 1280,
  "1080p": 1920,
  "4k": 3840,
};

// 帧率固定 24fps（与新版 CSV 一致）
const VIDEO_FRAME_RATE = 24;

// Seedance 2.0 / 2.0-fast / 2.5 使用更高业务系数（与后端 SEEDANCE_MODELS 保持一致）
const SEEDANCE_HIGH_MULTIPLIER_MODELS = new Set([
  "seedance-2.0",
  "seedance-2.0-fast",
  "seedance-2.5",
  "doubao-seedance-2-0-260128",
  "doubao-seedance-2-0-fast-260128",
  "doubao-seedance-2.5",
]);

/** 返回模型对应的 token 成本额外倍数（后端 _get_token_cost_multiplier 保持一致） */
const getVideoTokenCostMultiplier = (model: string): number => {
  return SEEDANCE_HIGH_MULTIPLIER_MODELS.has(model) ? 2.0 : 1.1;
};

const OMNI_PRICE_PER_SECOND: Record<string, number> = {
  "omni-fast": 15,
  "omni-fast-v2v": 18,
};

/** Gemini Omni Flash 按分辨率的 Google 官方视频输出成本（USD/秒）
 *  来源：https://ai.google.dev/gemini-api/docs/pricing
 *  360p 为草稿/预览，4K 为超分放大。
 */
const GEMINI_OMNI_USD_PER_SECOND: Record<string, number> = {
  "360p": 0.0338,
  "720p": 0.1014,
  "1080p": 0.1520,
  "4k": 0.3041,
};

/** DashScope Wan 3.0 视频官方美元/秒价格映射
 *  key: resolution
 *  来源：阿里云 DashScope 万相 3.0 视频生成定价
 */
const WAN3_USD_PER_SECOND: Record<string, number> = {
  "480p": 0.05,
  "720p": 0.10,
  "1080p": 0.20,
};

const USD_TO_CREDITS = 274;

/** Kling 4.0（Moyu 网关）元/秒单价（单位：0.1 元/秒），与后端 KLING_V4_CNY_TENTHS 保持一致
 *  key1: model
 *  key2: resolution
 *  前端按无输入视频档估算；带输入视频时后端按输出时长 × 2 计费秒数（单价更低）。
 */
const KLING_V4_CNY_TENTHS: Record<string, Record<string, number>> = {
  "kling-v4": {
    "720p": 10,
    "1080p": 15,
  },
  "kling-v4-flash": {
    "720p": 6,
  },
};

/** Kling 4.5 Preview（Moyu 网关）元/秒单价（单位：0.1 元/秒），与后端 KLING_V45_CNY_TENTHS 保持一致 */
const KLING_V45_CNY_TENTHS: Record<string, Record<string, number>> = {
  "kling-v4.5-preview": {
    "480p": 3,
    "1080p": 12,
  },
};

/** 腾讯云 Kling 官方美元/秒价格映射
 *  key1: model
 *  key2: generate_audio ("true" / "false")
 *  key3: resolution
 *  来源：https://kling.ai/dev/pricing
 */
const KLING_USD_PER_SECOND: Record<string, Record<string, Record<string, number>>> = {
  "kling-3.0": {
    false: {
      "720p": 0.084,
      "1080p": 0.112,
      "2k": 0.084 * 2.5,
      "4k": 0.420,
    },
    true: {
      "720p": 0.126,
      "1080p": 0.168,
      "2k": 0.126 * 2.5,
      "4k": 0.420,
    },
  },
  "kling-3.0-omni": {
    false: {
      "720p": 0.126,
      "1080p": 0.168,
      "2k": 0.126 * 2.5,
      "4k": 0.420,
    },
    true: {
      "720p": 0.084,
      "1080p": 0.112,
      "2k": 0.084 * 2.5,
      "4k": 0.420,
    },
  },
};

/** 7.9 折补偿：ceil(base / 0.79) == (base * 100 + 78) // 79 */
const applyCompensation = (base: number): number =>
  Math.floor((base * 100 + 78) / 79);

const normalizeSeedanceModel = (model: string): string => {
  if (model === "doubao-seedance-2-0-260128") return "seedance-2.0";
  if (model === "doubao-seedance-2-0-fast-260128") return "seedance-2.0-fast";
  if (model === "doubao-seedance-2.5") return "seedance-2.5";
  return model;
};

/**
 * 根据分辨率和宽高比计算视频像素尺寸。
 *
 * 16:9 和 9:16 直接使用新版 CSV 中的实际尺寸，其他比例按长边等比估算，
 * 保证任意时长都可以按官方 token 公式估算价格。
 */
const getSeedanceVideoDimensions = (
  resolution: string,
  ratio: string
): { width: number; height: number } => {
  const normalizedResolution = resolution.toLowerCase();

  // 新版 CSV 中的实际尺寸
  if (normalizedResolution === "480p") {
    if (ratio === "16:9") return { width: 864, height: 496 };
    if (ratio === "9:16") return { width: 496, height: 864 };
  } else if (normalizedResolution === "720p") {
    if (ratio === "16:9") return { width: 1280, height: 720 };
    if (ratio === "9:16") return { width: 720, height: 1280 };
  } else if (normalizedResolution === "1080p") {
    if (ratio === "16:9") return { width: 1920, height: 1080 };
    if (ratio === "9:16") return { width: 1080, height: 1920 };
  } else if (normalizedResolution === "4k") {
    if (ratio === "16:9") return { width: 3840, height: 2160 };
    if (ratio === "9:16") return { width: 2160, height: 3840 };
  }

  // 其他比例按长边等比估算
  const longEdge = SEEDANCE_LONG_EDGE_PIXELS[normalizedResolution] || 1280;
  const [w, h] = ratio.split(":").map((v) => parseInt(v, 10));
  const ratioValue = (w || 1) / (h || 1);

  if (ratioValue >= 1) {
    return { width: longEdge, height: Math.round(longEdge / ratioValue) };
  }
  return { width: Math.round(longEdge * ratioValue), height: longEdge };
};

/**
 * 基于新版 CSV/官方 token 公式估算 Seedance 视频积分。
 *
 * 公式：
 *   tokens = duration * width * height * 24 / 1024
 *   积分 = floor(tokens * price_per_million / 70_000 * multiplier)
 *   multiplier: seedance-2.0 / 2.0-fast 为 2.0，其他为 1.1
 */
const calculateSeedanceTokenEstimatedCost = (
  model: string,
  duration: number,
  resolution: string,
  ratio: string
): number | null => {
  const normalized = normalizeSeedanceModel(model);
  const pricePerMillion =
    SEEDANCE_TOKEN_PRICE_PER_MILLION[normalized]?.[resolution.toLowerCase()];
  if (pricePerMillion === undefined) return null;

  const { width, height } = getSeedanceVideoDimensions(resolution, ratio);
  const tokens = (duration * width * height * VIDEO_FRAME_RATE) / 1024;
  const rawCost = (tokens * pricePerMillion) / 70_000;
  const multiplier = getVideoTokenCostMultiplier(model);
  return Math.max(1, Math.floor(rawCost * multiplier));
};

export const calculateVideoEstimatedCost = (
  model: string,
  duration: number,
  resolution: string,
  ratio: string = "16:9",
  generateAudio: boolean = false
): number | null => {
  if (!model || !resolution || !Number.isFinite(duration) || duration <= 0) {
    return null;
  }

  // Omni 模型：保持原固定单价 + 7.9 折补偿
  if (model in OMNI_PRICE_PER_SECOND) {
    return applyCompensation(OMNI_PRICE_PER_SECOND[model] * duration);
  }

  // Gemini Omni Flash：按分辨率美元定价 × 274 credits/USD 换算 + 7.9 折补偿
  if (model === "gemini-omni-flash-preview") {
    const usdPerSecond =
      GEMINI_OMNI_USD_PER_SECOND[resolution.toLowerCase()] ?? 0.1014;
    const base = Math.round(usdPerSecond * USD_TO_CREDITS) * duration;
    return applyCompensation(base);
  }

  // 腾讯云 Kling：按官方美元定价 × 274 积分/美元换算
  if (model === "kling-3.0" || model === "kling-3.0-omni") {
    const usdPerSecond =
      KLING_USD_PER_SECOND[model]?.[String(generateAudio)]?.[
        resolution.toLowerCase()
      ];
    if (usdPerSecond === undefined) return null;
    return Math.max(1, Math.round(usdPerSecond * USD_TO_CREDITS * duration));
  }

  // MiniMax-H3：¥0.800/秒，1 credit = 0.07 CNY，应用 7.9 折补偿
  // 与后端 services/video_service_v2.py 的 _calculate_price 保持一致
  if (model === "minimax-h3") {
    return Math.max(1, Math.floor((duration * 8000 + 552) / 553));
  }

  // Kling 4.0 / 4.5（Moyu 网关）：按元/秒单价换算，1 credit = 0.07 CNY，应用 7.9 折补偿
  if (model in KLING_V4_CNY_TENTHS || model in KLING_V45_CNY_TENTHS) {
    const cnyTenths =
      KLING_V4_CNY_TENTHS[model]?.[resolution.toLowerCase()] ??
      KLING_V45_CNY_TENTHS[model]?.[resolution.toLowerCase()];
    if (cnyTenths === undefined) return null;
    return Math.max(
      1,
      Math.floor((duration * cnyTenths * 1000 + 552) / 553)
    );
  }

  // 阿里云 DashScope Wan 3.0：按分辨率美元定价 × 274 积分/美元换算（不使用 7.9 折补偿）
  if (model === "wan3.0-video") {
    const usdPerSecond = WAN3_USD_PER_SECOND[resolution.toLowerCase()] ?? 0.10;
    return Math.max(1, Math.round(usdPerSecond * USD_TO_CREDITS) * duration);
  }

  // 阿里云百炼 HappyWan：暂沿用 Wan 3.0 同档费率（与后端 HappyWanVideoClient.calculate_price 一致）
  if (model === "happywan" || model === "happywan-prime") {
    const usdPerSecond = WAN3_USD_PER_SECOND[resolution.toLowerCase()] ?? 0.10;
    return Math.max(1, Math.round(usdPerSecond * USD_TO_CREDITS) * duration);
  }

  // Seedance 2.0 系列：按新版 token 公式（支持任意时长，包括 8s 等中间值）
  const normalized = normalizeSeedanceModel(model);
  if (normalized in SEEDANCE_TOKEN_PRICE_PER_MILLION) {
    return calculateSeedanceTokenEstimatedCost(model, duration, resolution, ratio);
  }

  return null;
};

/**
 * 图像生成预估积分计算
 *
 * 优先从 modelsConfig 中读取当前模型/分辨率的价格。
 * gpt-image 系列的 medium/high 质量在前端 modelsConfig 中只返回 low 价格，
 * 这里按后端默认 quality 价格表补全（gpt-image-2 与 gpt-image-2.5 系列）。
 */

const GPT_IMAGE_2_QUALITY_PRICING: Record<
  string,
  Record<string, number>
> = {
  "512": { low: 4, medium: 4, high: 4 },
  "1K": { low: 4, medium: 7, high: 12 },
  "2K": { low: 8, medium: 8, high: 8 },
  "4K": { low: 15, medium: 15, high: 15 },
};

// gpt-image-2.5 系列（flare / sunburst）：1K 与 gpt-image-2 同价，
// 2K/4K 走后端 fallback 固定 10 积分，无 512 档位。
// gpt-image-2.6 系列仅支持 1K，价格与 2.5 的 1K 一致（按次计费，与帧数无关）。
const GPT_IMAGE_25_QUALITY_PRICING: Record<
  string,
  Record<string, number>
> = {
  "1K": { low: 4, medium: 7, high: 12 },
  "2K": { low: 10, medium: 10, high: 10 },
  "4K": { low: 10, medium: 10, high: 10 },
};

export const calculateImageEstimatedCost = (
  modelsConfig: ModelsConfigMap | null,
  model: string,
  resolution: string,
  gptImageQuality: "low" | "medium" | "high" = "low"
): number | null => {
  if (!modelsConfig || !model || !resolution) {
    return null;
  }

  const modelConfig = modelsConfig[model];
  if (!modelConfig) {
    return null;
  }

  // gpt-image 系列 quality 加价
  if (model === "gpt-image-2") {
    const qualityPricing = GPT_IMAGE_2_QUALITY_PRICING[resolution];
    if (qualityPricing && gptImageQuality in qualityPricing) {
      return qualityPricing[gptImageQuality];
    }
  } else if (
    model.startsWith("gpt-image-2.5") ||
    model.startsWith("gpt-image-2.6")
  ) {
    const qualityPricing = GPT_IMAGE_25_QUALITY_PRICING[resolution];
    if (qualityPricing && gptImageQuality in qualityPricing) {
      return qualityPricing[gptImageQuality];
    }
  }

  const resolutionOption = modelConfig.supported_resolutions.find(
    (r) => r.value === resolution
  );
  if (resolutionOption) {
    return resolutionOption.price;
  }

  return null;
};

/**
 * 通用积分显示格式化
 */
export const formatEstimatedCost = (
  cost: number | null | undefined
): string => {
  if (cost === null || cost === undefined) return "--";
  return `${cost} 积分`;
};
