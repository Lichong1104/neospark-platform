import React, { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Video,
  Film,
  Download,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import {
  createVideoTask,
  getVideoModels,
} from "@/api/video";
import storageApi from "@/api/storage";
import { STATIC_BASE_URL } from "@/api/request";
import { getErrorMessage } from "@/lib/errorMessage";
import { useVideoTaskPolling } from "@/hooks/useVideoTaskPolling";
import type {
  CreateVideoParams,
  VideoModelConfig,
  VideoModelsData,
  VideoResolution,
} from "@/types/video";
import type { UploadedRef } from "@/lib/landingRequest";
import { VideoConfigForm } from "./VideoConfigForm";
import AssetGroupSelect from "./AssetGroupSelect";
import {
  canvasImageSlotLabel,
  canvasVideoSlotLabel,
  resolveImagesFromPromptSlots,
  resolveVideosFromPromptSlots,
  validatePromptCanvasImageSlots,
  validatePromptCanvasVideoSlots,
} from "@/lib/canvasImageSlots";
import { InlineCanvasMentionEditor } from "./InlineCanvasMentionEditor";
import {
  calculateVideoEstimatedCost,
  formatEstimatedCost,
} from "@/lib/pricing";
import {
  getMaxRefImages,
  isBaseParamsOnlyModel,
  isHappywanModel,
  isKlingV4Model,
  isKlingV45Model,
  isMinimaxH3Model,
  isOmniModel,
  isWan3Model,
  mergeDurationOptionsFromApi,
  normalizeVideoRatio,
  pickDurationInOptions,
  resolveDurationRange,
  supportsGenerateAudio,
  supportsLastFrame,
  supportsMiddleFrames,
  supportsReferenceAudio,
  supportsReferenceMedia,
} from "@/lib/videoModelUtils";

interface VideoGenerationPanelProps {
  modeToggle?: React.ReactNode;
  onVideoGenerated?: (videoUrl: string) => void;
  selectedCanvasImage?: {
    src: string;
    name: string;
    type?: "image" | "video";
  } | null;
  selectedCanvasImages?: {
    src: string;
    name: string;
    type?: "image" | "video";
  }[];
  canvasImages?: {
    src: string;
    name: string;
    type?: "image" | "video";
  }[];
  /** 过渡页 VIDEO 模式带来的待生成请求；预填参数并自动提交一次。 */
  initialRequest?: {
    prompt: string;
    model: string;
    ratio: string;
    duration: string;
    resolution: VideoResolution;
    refImages?: UploadedRef[];
    refVideos?: UploadedRef[];
    refAudios?: UploadedRef[];
    refFile?: UploadedRef;
    nonce: number;
  } | null;
  onInitialRequestConsumed?: () => void;
}

const getVideoFullUrl = (url: string) => {
  if (!url) return "";
  return url.startsWith("http") ? url : `${STATIC_BASE_URL}${url}`;
};

/** Strip BASE_URL prefix to get server-relative path for API */
const toServerPath = (fullUrl: string) => {
  if (!fullUrl) return "";
  if (fullUrl.startsWith(STATIC_BASE_URL))
    return fullUrl.slice(STATIC_BASE_URL.length);
  if (fullUrl.startsWith("http")) {
    try {
      return new URL(fullUrl).pathname;
    } catch {
      return fullUrl;
    }
  }
  return fullUrl;
};

/** Supported output aspect ratios (API may still return deprecated values — normalize away). */
const VIDEO_RATIO_ORDER = [
  "16:9",
  "4:3",
  "1:1",
  "3:4",
  "9:16",
  "21:9",
  "adaptive",
] as const;

const normalizeVideoRatio = (r: string | undefined): string => {
  if (!r) return "16:9";
  const key = r.trim().toLowerCase();
  if (key === "adaptive") return "adaptive";
  const hit = VIDEO_RATIO_ORDER.find((x) => x.toLowerCase() === key);
  return hit ?? r.trim();
};

const filterAllowedRatiosFromApi = (
  apiRatios: string[] | undefined
): string[] => {
  if (!apiRatios?.length) return [...VIDEO_RATIO_ORDER];
  const apiNorm = new Set(apiRatios.map((x) => x.trim().toLowerCase()));
  const ordered = VIDEO_RATIO_ORDER.filter((r) => apiNorm.has(r.toLowerCase()));
  return ordered.length ? ordered : [...VIDEO_RATIO_ORDER];
};

const VIDEO_DURATION_MIN = 4;
const VIDEO_DURATION_MIN_HAPPYWAN = 2;
const VIDEO_DURATION_MIN_KLING_V4 = 3;
const VIDEO_DURATION_MAX = 30;
const VIDEO_DURATION_MAX_NON_25 = 15;
const VIDEO_DURATION_MAX_HAPPYWAN = 45;
const VIDEO_DURATION_MAX_KLING_V4 = 30;
const VIDEO_DURATION_MAX_KLING_V4_FLASH = 20;
const VIDEO_DURATION_MAX_KLING_V45 = 45;

const getModelMaxDuration = (model: string | undefined): number =>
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

const getModelMinDuration = (model: string | undefined): number =>
  isHappywanModel(model)
    ? VIDEO_DURATION_MIN_HAPPYWAN
    : isKlingV4Model(model) || isKlingV45Model(model)
      ? VIDEO_DURATION_MIN_KLING_V4
      : VIDEO_DURATION_MIN;

const defaultDurationOptions = (
  model?: string
): string[] => {
  const max = getModelMaxDuration(model);
  const min = getModelMinDuration(model);
  return Array.from({ length: max - min + 1 }, (_, i) => String(min + i));
};

const mergeDurationOptionsFromApiLocal = (
  d: VideoModelsData["durations"] | undefined,
  model?: string
): string[] => {
  const max = getModelMaxDuration(model);
  const modelMin = getModelMinDuration(model);
  const range = resolveDurationRange(d, model);
  if (!range) return defaultDurationOptions(model);
  const min = Number.isFinite(range.min) ? range.min : modelMin;
  const apiMax = Number.isFinite(range.max) ? range.max : max;
  const lo = Math.max(modelMin, Math.ceil(min));
  const hi = Math.min(max, Math.floor(apiMax));
  if (lo > hi) return defaultDurationOptions(model);
  return Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
};

/** Pick a duration string that exists in `options` (clamped to the option bounds). */
const pickDurationInOptions = (
  value: number | string | undefined,
  options: string[]
): string => {
  if (!options.length) return String(VIDEO_DURATION_MIN);
  const sorted = [...options]
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (!sorted.length) return options[0];
  const minOpt = sorted[0];
  const maxOpt = sorted[sorted.length - 1];
  const n = typeof value === "string" ? Number(value) : value ?? minOpt;
  const rounded = Number.isFinite(n) ? Math.round(n) : minOpt;
  const clamped = Math.min(maxOpt, Math.max(minOpt, rounded));
  const s = String(clamped);
  if (options.includes(s)) return s;
  let best = sorted[0];
  for (const x of sorted) {
    if (Math.abs(x - clamped) < Math.abs(best - clamped)) best = x;
  }
  return String(best);
};

const getMaxRefVideos = (_model: string) => 3;

const VideoGenerationPanel: React.FC<VideoGenerationPanelProps> = ({
  modeToggle,
  onVideoGenerated,
  selectedCanvasImage,
  selectedCanvasImages = [],
  canvasImages = [],
  initialRequest = null,
  onInitialRequestConsumed,
}) => {
  const VIDEO_TUTORIAL_URL =
    "https://quantrisk.oss-cn-shenzhen.aliyuncs.com/neospark_video.mp4";
  const { t } = useTranslation();
  const imageSlotPrefix = t("intelligenceHub.canvasImageSlotPrefix");
  const videoSlotPrefix = t("intelligenceHub.canvasVideoSlotPrefix");
  const [isCreating, setIsCreating] = useState(false);
  const [prompt, setPrompt] = useState(initialRequest?.prompt ?? "");
  const [model, setModel] = useState(initialRequest?.model ?? "gemini-omni-flash-preview");
  const [ratio, setRatio] = useState(initialRequest?.ratio ?? "16:9");
  const [duration, setDuration] = useState(initialRequest?.duration ?? "5");
  const [resolution, setResolution] = useState<VideoResolution>(
    initialRequest?.resolution ?? "720p"
  );
  const [generateAudio, setGenerateAudio] = useState(false);
  const [watermark, setWatermark] = useState(false);
  const [promptMode, setPromptMode] = useState<"director" | "precision">("director");
  // 生成时指定的资产组（"" 表示不入组）
  const [assetGroupId, setAssetGroupId] = useState("");
  const [firstFrameUrl, setFirstFrameUrl] = useState("");
  const [lastFrameUrl, setLastFrameUrl] = useState("");
  const [middleFrameUrls, setMiddleFrameUrls] = useState("");
  const [referenceImageUrls, setReferenceImageUrls] = useState(() =>
    (initialRequest?.refImages ?? [])
      .map((r) => r.path)
      .filter(Boolean)
      .join("\n")
  );
  const [referenceVideoUrls, setReferenceVideoUrls] = useState(() =>
    (initialRequest?.refVideos ?? [])
      .map((r) => r.path)
      .filter(Boolean)
      .join("\n")
  );
  // 参考语音（仅 seedance 系 / minimax-h3 / wan3.0-video 支持，后端忽略其他模型的该参数）
  const [referenceAudioUrls, setReferenceAudioUrls] = useState(() =>
    (initialRequest?.refAudios ?? [])
      .map((r) => r.path)
      .filter(Boolean)
      .join("\n")
  );
  // 参考文件（仅 wan3.0-video 支持，doc/xls/ppt/pdf/md 等，最多 1 个）
  const [referenceFileUrl, setReferenceFileUrl] = useState(
    () => initialRequest?.refFile?.path ?? ""
  );
  const [modelOptions, setModelOptions] = useState<VideoModelConfig[]>([]);
  const [ratioOptions, setRatioOptions] = useState<string[]>([
    ...VIDEO_RATIO_ORDER,
  ]);
  const [durationOptions, setDurationOptions] = useState<string[]>(
    defaultDurationOptions
  );
  const [resolutionOptions, setResolutionOptions] = useState<string[]>([
    "720p",
    "480p",
    "1080p",
  ]);
  const [estimatedCost, setEstimatedCost] = useState<number | null>(null);
  const [taskId, setTaskId] = useState("");
  // 创建/校验失败的常驻报错信息（替代 toast 弹出）；参数与提示词保留，用户可手动重新生成
  const [createError, setCreateError] = useState("");
  // 视频配置加载完成标记：用于 initialRequest 的自动提交闸门。
  const [configReady, setConfigReady] = useState(false);
  const {
    status,
    progress,
    videoUrl,
    error,
    startPolling,
    reset: resetPolling,
  } = useVideoTaskPolling({
    onCompleted: useCallback(
      (url: string) => {
        const fullUrl = getVideoFullUrl(url);
        toast.success(t("video.completed"));
        onVideoGenerated?.(fullUrl);
      },
      [onVideoGenerated, t]
    ),
  });
  // 解析分辨率：后端可能返回数组或按模型分组的对象
  const resolveResolutions = React.useCallback(
    (
      resolutions: VideoModelsData["resolutions"],
      currentModel: string
    ): string[] => {
      if (Array.isArray(resolutions)) return resolutions;
      if (typeof resolutions === "object" && resolutions !== null) {
        // 优先使用当前模型对应的分辨率，否则取第一个模型的
        return (
          (resolutions as Record<string, string[]>)[currentModel] ||
          Object.values(resolutions as Record<string, string[]>)[0] ||
          []
        );
      }
      return [];
    },
    []
  );

  // prompt editor now handles inline tokens; we keep prompt as serialized text (@图N)
  const [modelsData, setModelsData] = useState<VideoModelsData | null>(null);

  React.useEffect(() => {
    getVideoModels()
      .then((res) => {
        setModelsData(res);
        setModelOptions(res.models ?? []);
        const firstModel = res.models?.[0]?.id || "";
        const currentModelExists = res.models?.some((m) => m.id === model);
        const initialModel = currentModelExists ? model : firstModel;
        if (res.models?.length) setModel(initialModel);
        const ratioList = filterAllowedRatiosFromApi(res.ratios);
        setRatioOptions(ratioList);
        setRatio((prev) => {
          const normalizedPrev = normalizeVideoRatio(prev);
          if (ratioList.includes(normalizedPrev)) return normalizedPrev;
          const normalizedFirst = normalizeVideoRatio(res.ratios?.[0]);
          return ratioList.includes(normalizedFirst) ? normalizedFirst : "16:9";
        });
        const modelResolutions = resolveResolutions(
          res.resolutions,
          initialModel
        );
        if (modelResolutions.length) {
          setResolutionOptions(modelResolutions);
          // seed 感知：有合法的 initialRequest.resolution 时保留，否则用模型首个分辨率
          setResolution((prev) =>
            initialRequest && modelResolutions.includes(prev)
              ? prev
              : (modelResolutions[0] as VideoResolution)
          );
        }
        const durOpts = mergeDurationOptionsFromApiLocal(res.durations, initialModel);
        setDurationOptions(durOpts);
        // seed 感知：有 initialRequest 时保留其 duration（合法），否则用 API 默认
        setDuration((prev) =>
          initialRequest
            ? pickDurationInOptions(prev, durOpts)
            : pickDurationInOptions(
                resolveDurationRange(res.durations, initialModel)?.default,
                durOpts
              )
        );
        setConfigReady(true);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolveResolutions]);

  // 切换模型时更新分辨率、时长选项
  React.useEffect(() => {
    if (!modelsData || !model) return;
    const modelResolutions = resolveResolutions(modelsData.resolutions, model);
    if (modelResolutions.length) {
      setResolutionOptions(modelResolutions);
      setResolution((prev) =>
        modelResolutions.includes(prev)
          ? (prev as VideoResolution)
          : (modelResolutions[0] as VideoResolution)
      );
    }
    const durOpts = mergeDurationOptionsFromApiLocal(modelsData.durations, model);
    setDurationOptions(durOpts);
    setDuration((prev) => pickDurationInOptions(prev, durOpts));
  }, [model, modelsData, resolveResolutions]);

  React.useEffect(() => {
    setRatio((prev) => {
      const n = normalizeVideoRatio(prev);
      return ratioOptions.includes(n) ? n : ratioOptions[0] ?? "16:9";
    });
  }, [ratioOptions]);

  React.useEffect(() => {
    setDuration((prev) =>
      durationOptions.includes(prev)
        ? prev
        : pickDurationInOptions(prev, durationOptions)
    );
  }, [durationOptions]);

  const setDurationClamped = useCallback(
    (v: string) => {
      setDuration(pickDurationInOptions(v, durationOptions));
    },
    [durationOptions]
  );

  const isGenerating =
    isCreating || status === "pending" || status === "processing";
  const showForm =
    !isGenerating &&
    status !== "failed" &&
    !(status === "completed" && !!videoUrl);

  const parseMultiLineUrls = (value: string) =>
    value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

  const appendMultiLineValue = (prev: string, value: string) => {
    const line = value.trim();
    if (!line) return prev;
    if (!prev.trim()) return line;
    const existing = parseMultiLineUrls(prev);
    if (existing.includes(line)) return prev;
    return `${prev.trim()}\n${line}`;
  };

  const handleUploadReference = useCallback(
    async (kind: "image" | "video" | "audio" | "file", file: File) => {
      const fileType =
        kind === "image"
          ? "image"
          : kind === "video"
          ? "video"
          : kind === "audio"
          ? "audio"
          : "other";
      const uploaded = await storageApi.uploadFile(file, fileType);
      const uploadedPath = uploaded.url || uploaded.path || "";
      const normalizedPath = uploadedPath.startsWith("/")
        ? uploadedPath
        : `/${uploadedPath}`;
      if (!normalizedPath) return;

      if (kind === "image") {
        setReferenceImageUrls((prev) =>
          appendMultiLineValue(prev, normalizedPath)
        );
      } else if (kind === "video") {
        setReferenceVideoUrls((prev) =>
          appendMultiLineValue(prev, normalizedPath)
        );
      } else if (kind === "audio") {
        setReferenceAudioUrls((prev) =>
          appendMultiLineValue(prev, normalizedPath)
        );
      } else {
        // 参考文件最多 1 个，直接替换
        setReferenceFileUrl(normalizedPath);
      }
      toast.success(t("video.refUploaded"));
    },
    [t]
  );

  const handleUseSelectedCanvasRefs = useCallback(() => {
    const selectedImages = selectedCanvasImages.filter(
      (item) => item.type !== "video"
    );
    const selectedVideos = selectedCanvasImages.filter(
      (item) => item.type === "video"
    );

    if (!selectedImages.length && !selectedVideos.length) {
      toast.error(t("video.noCanvasRefSelected"));
      return;
    }

    const hasFrame = Boolean(firstFrameUrl.trim() || lastFrameUrl.trim());
    const blockRefImages = hasFrame;

    let applied = false;

    if (selectedImages.length > 0) {
      if (blockRefImages) {
        toast.error(t("video.refsLockedByFramesHint"));
      } else {
        setReferenceImageUrls((prev) => {
          let next = prev;
          selectedImages.forEach((item) => {
            next = appendMultiLineValue(next, toServerPath(item.src));
          });
          return next;
        });
        applied = true;
      }
    }

    if (selectedVideos.length > 0) {
      setReferenceVideoUrls((prev) => {
        let next = prev;
        selectedVideos.forEach((item) => {
          next = appendMultiLineValue(next, toServerPath(item.src));
        });
        return next;
      });
      applied = true;
    }

    if (applied) {
      toast.success(t("video.canvasRefsApplied"));
    }
  }, [selectedCanvasImages, t, firstFrameUrl, lastFrameUrl]);

  const handleUseCanvasAsFirstFrame = useCallback(() => {
    const source = selectedCanvasImage?.src;
    if (!source) {
      toast.error(t("video.noCanvasRefSelected"));
      return;
    }
    setFirstFrameUrl(toServerPath(source));
  }, [selectedCanvasImage, t]);

  const handleUseCanvasAsLastFrame = useCallback(() => {
    const source = selectedCanvasImage?.src;
    if (!source) {
      toast.error(t("video.noCanvasRefSelected"));
      return;
    }
    setLastFrameUrl(toServerPath(source));
  }, [selectedCanvasImage, t]);

  const handleGenerate = useCallback(async () => {
    if (!prompt.trim() || isGenerating) return;

    const canvasImageCount = canvasImages.filter(
      (i) => (i.type ?? "image") !== "video"
    ).length;
    const canvasVideoCount = canvasImages.filter(
      (i) => i.type === "video"
    ).length;

    const imageSlotCheck = validatePromptCanvasImageSlots(
      prompt.trim(),
      canvasImageCount
    );
    if (!imageSlotCheck.ok) {
      setCreateError(
        t("intelligenceHub.invalidCanvasSlot", {
          label: canvasImageSlotLabel(imageSlotCheck.invalidSlot, imageSlotPrefix),
          rangeStart: canvasImageSlotLabel(1, imageSlotPrefix),
          rangeEnd: canvasImageSlotLabel(canvasImageCount, imageSlotPrefix),
          max: canvasImageCount,
        })
      );
      return;
    }

    const videoSlotCheck = validatePromptCanvasVideoSlots(
      prompt.trim(),
      canvasVideoCount
    );
    if (!videoSlotCheck.ok) {
      setCreateError(
        t("intelligenceHub.invalidCanvasSlot", {
          label: canvasVideoSlotLabel(videoSlotCheck.invalidSlot, videoSlotPrefix),
          rangeStart: canvasVideoSlotLabel(1, videoSlotPrefix),
          rangeEnd: canvasVideoSlotLabel(canvasVideoCount, videoSlotPrefix),
          max: canvasVideoCount,
        })
      );
      return;
    }

    const parsedRefImages = parseMultiLineUrls(referenceImageUrls);
    const slotRefImagePaths = resolveImagesFromPromptSlots(
      canvasImages,
      prompt.trim()
    )
      .map((img) => toServerPath(img.src))
      .filter(Boolean);
    const mergedRefImages = [...parsedRefImages];
    for (const p of slotRefImagePaths) {
      if (p && !mergedRefImages.includes(p)) mergedRefImages.push(p);
    }

    const parsedRefVideos = parseMultiLineUrls(referenceVideoUrls);
    const slotRefVideoPaths = resolveVideosFromPromptSlots(
      canvasImages,
      prompt.trim()
    )
      .map((v) => toServerPath(v.src))
      .filter(Boolean);
    const mergedRefVideos = [...parsedRefVideos];
    for (const p of slotRefVideoPaths) {
      if (p && !mergedRefVideos.includes(p)) mergedRefVideos.push(p);
    }

    // Kling 4.5 Preview 不支持参考图/参考视频/参考音频，统一丢弃
    const refMediaAllowed = supportsReferenceMedia(model);
    const effectiveRefImages = refMediaAllowed ? mergedRefImages : [];
    const effectiveRefVideos = refMediaAllowed ? mergedRefVideos : [];

    // 参考语音：仅后端支持的模型才发送（seedance 系 / minimax-h3 / wan3.0-video）
    const parsedRefAudios =
      refMediaAllowed && supportsReferenceAudio(model)
        ? parseMultiLineUrls(referenceAudioUrls)
        : [];
    // 参考文件：仅 wan3.0-video 支持，最多 1 个
    const refFile = isWan3Model(model) ? referenceFileUrl.trim() : "";
    const safeDuration = Number(
      pickDurationInOptions(duration, durationOptions)
    );

    // 首帧/尾帧/中间关键帧（按模型能力过滤：Flash 不支持尾帧，中间关键帧仅 kling-v4）
    const firstFrameValue = firstFrameUrl.trim();
    const lastFrameValue = supportsLastFrame(model) ? lastFrameUrl.trim() : "";
    const parsedMiddleFrames = supportsMiddleFrames(model)
      ? parseMultiLineUrls(middleFrameUrls)
      : [];
    if (isKlingV4Model(model)) {
      if (parsedMiddleFrames.length > 0 && !firstFrameValue) {
        setCreateError(t("video.klingV4MiddleFramesNeedFirst"));
        return;
      }
      const keyframeCount =
        (firstFrameValue ? 1 : 0) +
        (lastFrameValue ? 1 : 0) +
        parsedMiddleFrames.length;
      if (keyframeCount > 10) {
        setCreateError(t("video.klingV4TooManyKeyframes"));
        return;
      }
    }
    if (isKlingV45Model(model) && lastFrameValue && !firstFrameValue) {
      setCreateError(t("video.klingV45LastFrameNeedFirst"));
      return;
    }

    const hasFrame = Boolean(firstFrameValue || lastFrameValue);
    // Omni / MiniMax-H3 / Wan 3.0 均支持 first_frame + reference_image 同时使用
    if (
      !isBaseParamsOnlyModel(model) &&
      hasFrame &&
      effectiveRefImages.length > 0
    ) {
      setCreateError(t("video.realPersonConflictFramesRefs"));
      return;
    }

    const totalImages =
      (firstFrameValue ? 1 : 0) +
      (lastFrameValue ? 1 : 0) +
      effectiveRefImages.length;
    const maxRefImages = getMaxRefImages(model);
    if (totalImages > maxRefImages) {
      setCreateError(t("video.tooManyRefImages", { max: maxRefImages }));
      return;
    }
    if (effectiveRefVideos.length > 3) {
      setCreateError(t("video.tooManyRefVideos"));
      return;
    }

    const baseParams: CreateVideoParams = {
      prompt: prompt.trim(),
      model,
      duration: safeDuration,
      ratio: normalizeVideoRatio(ratio),
      resolution,
      first_frame_url: firstFrameValue || undefined,
      last_frame_url: lastFrameValue || undefined,
      middle_frame_urls:
        parsedMiddleFrames.length > 0 ? parsedMiddleFrames : undefined,
      prompt_mode: isKlingV45Model(model) ? promptMode : undefined,
      reference_image_urls:
        effectiveRefImages.length > 0 ? effectiveRefImages : undefined,
      reference_video_urls:
        effectiveRefVideos.length > 0 ? effectiveRefVideos : undefined,
      reference_audio_urls:
        parsedRefAudios.length > 0 ? parsedRefAudios : undefined,
      reference_file_url: refFile || undefined,
      asset_group_id: assetGroupId || undefined,
    };

    // Omni / MiniMax-H3 / Wan 3.0 只发送基本参数，不发送 Seedance 特有参数
    const params: CreateVideoParams = isBaseParamsOnlyModel(model)
      ? baseParams
      : {
          ...baseParams,
          generate_audio: supportsGenerateAudio(model) ? generateAudio : false,
          watermark,
        };

    try {
      // Enter loading immediately when calling /video/generations
      setIsCreating(true);
      setCreateError("");
      resetPolling();

      const res = await createVideoTask(params);
      const cost = res.pricing?.estimated_cost ?? null;
      setEstimatedCost(cost);
      setTaskId(res.task_id);
      startPolling(res.task_id);
      toast.info(t("video.taskCreated", { cost: cost ?? "-" }));
    } catch (err) {
      resetPolling();
      setCreateError(getErrorMessage(err, t("video.createFailed")));
    } finally {
      setIsCreating(false);
    }
  }, [
    prompt,
    isGenerating,
    model,
    duration,
    ratio,
    resolution,
    generateAudio,
    watermark,
    promptMode,
    firstFrameUrl,
    lastFrameUrl,
    middleFrameUrls,
    referenceImageUrls,
    referenceVideoUrls,
    referenceAudioUrls,
    referenceFileUrl,
    assetGroupId,
    durationOptions,
    canvasImages,
    imageSlotPrefix,
    videoSlotPrefix,
    t,
    resetPolling,
    startPolling,
  ]);

  // 过渡页 initialRequest 自动提交闸门：等视频配置加载完成后，仅触发一次。
  // handleGenerate 是 useCallback（上方定义，闭包在运行时调用），靠 ref 保证单次。
  const videoAutoFiredRef = React.useRef(false);
  React.useEffect(() => {
    if (!initialRequest || videoAutoFiredRef.current) return;
    if (!configReady) return;
    if (!prompt.trim()) return;
    videoAutoFiredRef.current = true;
    onInitialRequestConsumed?.();
    void handleGenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRequest, configReady, prompt]);

  const handleNewTask = () => {
    resetPolling();
    setIsCreating(false);
    setTaskId("");
    setCreateError("");
    setPrompt("");
    setFirstFrameUrl("");
    setLastFrameUrl("");
    setMiddleFrameUrls("");
    setReferenceImageUrls("");
    setReferenceVideoUrls("");
    setReferenceAudioUrls("");
    setReferenceFileUrl("");
    setResolution("720p");
    setWatermark(false);
    setEstimatedCost(null);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        {isGenerating ? (
          <div className="flex flex-col items-center justify-center pt-12 gap-5 px-4">
            <div className="relative">
              <div className="w-20 h-20 border-brutal border-foreground/20 flex items-center justify-center bg-accent-purple/5">
                <Film className="w-10 h-10 text-accent-purple" />
              </div>
              <div className="absolute -inset-2 border-2 border-accent-purple/30 border-t-accent-purple animate-spin rounded-none" />
            </div>
            <div className="text-center space-y-1">
              <p className="text-sm font-bold uppercase tracking-widest">
                {t("video.generating")}
              </p>
              <p className="text-[10px] text-muted-foreground font-mono">
                {t("video.generatingHint")}
              </p>
            </div>
            <div className="w-full max-w-[260px] space-y-2">
              <Progress
                value={progress}
                className="h-2 border border-foreground/20"
              />
              <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                <span>{progress}%</span>
                {estimatedCost && (
                  <span className="text-accent-orange">
                    {t("video.pointsApprox", { points: estimatedCost })}
                  </span>
                )}
              </div>
            </div>
            <div className="flex gap-1.5 mt-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="w-1.5 h-1.5 bg-accent-purple rounded-full animate-bounce"
                  style={{
                    animationDelay: `${i * 120}ms`,
                    animationDuration: "0.8s",
                  }}
                />
              ))}
            </div>
          </div>
        ) : status === "completed" && videoUrl ? (
          <div className="space-y-4 px-4 pt-4 animate-fade-in">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-accent-green">
              <Video className="w-4 h-4" />
              {t("video.result")}
              <span className="ml-auto text-[10px] text-muted-foreground font-normal">
                ✓ {t("video.completed")}
              </span>
            </div>
            <div className="border-brutal border-foreground overflow-hidden bg-foreground/5 brutal-shadow">
              <video
                src={getVideoFullUrl(videoUrl)}
                controls
                className="w-full"
                autoPlay
                muted
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = getVideoFullUrl(videoUrl);
                  a.download = `video_${Date.now()}.mp4`;
                  a.click();
                }}
                className="flex-1 py-2.5 text-xs font-bold uppercase border-brutal border-foreground bg-accent-green text-foreground brutal-press hover:brightness-110 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                {t("video.download")}
              </button>
              <button
                onClick={handleNewTask}
                className="flex-1 py-2.5 text-xs font-bold uppercase border-brutal border-foreground bg-card text-foreground brutal-press hover:bg-secondary flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t("video.newTask")}
              </button>
            </div>
          </div>
        ) : status === "failed" || createError ? (
          <div className="flex flex-col items-center justify-center pt-12 gap-4 px-4 animate-fade-in">
            <div className="w-20 h-20 border-brutal border-accent-red/30 flex items-center justify-center bg-accent-red/10">
              <Film className="w-10 h-10 text-accent-red" />
            </div>
            <p className="text-sm font-bold uppercase tracking-wider text-accent-red">
              {t("video.failed")}
            </p>
            <p className="text-xs text-muted-foreground text-center max-w-[260px] break-words">
              {status === "failed" ? error : createError}
            </p>
            <p className="text-[10px] text-muted-foreground text-center max-w-[260px]">
              {t("intelligenceHub.genErrorHint")}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setCreateError("");
                  void handleGenerate();
                }}
                className="px-6 py-2.5 text-xs font-bold uppercase border-brutal border-foreground bg-accent-red text-card brutal-press hover:brightness-110 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t("video.retry")}
              </button>
              <button
                onClick={handleNewTask}
                className="px-6 py-2.5 text-xs font-bold uppercase border-brutal border-foreground bg-card brutal-press hover:bg-secondary flex items-center gap-1.5"
              >
                {t("video.newTask")}
              </button>
            </div>
          </div>
        ) : (
          <VideoConfigForm
            model={model}
            setModel={setModel}
            ratio={ratio}
            setRatio={setRatio}
            duration={duration}
            setDuration={setDurationClamped}
            resolution={resolution}
            setResolution={setResolution}
            generateAudio={generateAudio}
            setGenerateAudio={setGenerateAudio}
            watermark={watermark}
            setWatermark={setWatermark}
            promptMode={promptMode}
            setPromptMode={setPromptMode}
            firstFrameUrl={firstFrameUrl}
            setFirstFrameUrl={setFirstFrameUrl}
            lastFrameUrl={lastFrameUrl}
            setLastFrameUrl={setLastFrameUrl}
            middleFrameUrls={middleFrameUrls}
            setMiddleFrameUrls={setMiddleFrameUrls}
            referenceImageUrls={referenceImageUrls}
            setReferenceImageUrls={setReferenceImageUrls}
            referenceVideoUrls={referenceVideoUrls}
            setReferenceVideoUrls={setReferenceVideoUrls}
            referenceAudioUrls={referenceAudioUrls}
            setReferenceAudioUrls={setReferenceAudioUrls}
            referenceFileUrl={referenceFileUrl}
            setReferenceFileUrl={setReferenceFileUrl}
            selectedCanvasImage={selectedCanvasImage ?? null}
            selectedCanvasImages={selectedCanvasImages}
            canvasImages={canvasImages}
            modelOptions={modelOptions}
            ratioOptions={ratioOptions}
            durationOptions={durationOptions}
            resolutionOptions={resolutionOptions}
            onUploadReference={handleUploadReference}
            onUseSelectedCanvasRefs={handleUseSelectedCanvasRefs}
            onUseCanvasAsFirstFrame={handleUseCanvasAsFirstFrame}
            onUseCanvasAsLastFrame={handleUseCanvasAsLastFrame}
          />
        )}
      </div>

      {showForm && (
        <div className="border-t border-foreground/10 bg-background px-3 py-3">
          <div className="border-brutal border-foreground bg-card brutal-shadow animate-scale-in">
            <div className="flex items-center justify-between px-3 py-2 border-b border-foreground/15">
              <span className="text-[10px] font-bold uppercase text-muted-foreground">
                {t("video.prompt")}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase text-accent-purple">
                  {formatEstimatedCost(
                    calculateVideoEstimatedCost(
                      model,
                      Number(duration),
                      resolution,
                      ratio,
                      generateAudio
                    )
                  )}
                </span>
                <AssetGroupSelect
                  mode="assign"
                  value={assetGroupId}
                  onChange={setAssetGroupId}
                  className="w-40"
                />
                <a
                  href={VIDEO_TUTORIAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-bold uppercase border border-foreground/30 px-2 py-1 hover:bg-secondary"
                >
                  {t("video.tutorial")}
                </a>
              </div>
            </div>

            <div className="p-3 space-y-2.5">
              <InlineCanvasMentionEditor
                value={prompt}
                onChange={setPrompt}
                canvasImages={canvasImages}
                allowedTypes={["image", "video"]}
                placeholder={t("video.promptPlaceholder")}
                onSubmit={handleGenerate}
                enableSubmitOnEnter
                className={cn(
                  "border border-foreground/20 bg-background",
                  "focus-within:border-accent-purple"
                )}
                footerLeft={modeToggle}
              />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {t("video.charCount", { count: prompt.length })}
                  </span>
                  <span className="text-[10px] text-muted-foreground">·</span>
                  <span className="text-[10px] text-muted-foreground">
                    {t("video.shiftEnterHint")}
                  </span>
                </div>

                <button
                  onClick={handleGenerate}
                  disabled={!prompt.trim()}
                  className={cn(
                    "flex items-center gap-1.5 px-4 py-2 text-[11px] font-bold uppercase border-brutal border-foreground brutal-press transition-none",
                    prompt.trim()
                      ? "bg-accent-purple text-card hover:brightness-110"
                      : "bg-secondary text-muted-foreground opacity-50 cursor-not-allowed"
                  )}
                >
                  <Sparkles className="w-3 h-3" />
                  {t("video.generate")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export { VideoGenerationPanel };
