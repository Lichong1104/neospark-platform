export type VideoTaskStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

/** Output resolution for video generation (API `resolution` field) */
export type VideoResolution =
  | "360p"
  | "480p"
  | "720p"
  | "1080p"
  | "2k"
  | "4k"
  | "768p";

/** 由绘画消息创建的视频任务摘要（也用于消息详情里的 video_tasks） */
export interface VideoTaskSummary {
  task_id: string;
  external_task_id?: string;
  status: VideoTaskStatus;
  progress: number;
  model?: string;
  duration?: number;
  ratio?: string;
  resolution?: VideoResolution;
  generate_audio?: boolean;
  watermark?: boolean;
  video_url?: string;
  estimated_cost?: number;
  actual_cost?: number;
  error_msg?: string;
  source_message_id?: string;
  created_at: string;
  completed_at?: string;
}

/** GET /video/models */
export interface VideoModelConfig {
  id: string;
  name: string;
  description?: string;
  price_per_second: number;
}

/** 时长范围；兼容旧的全局单条格式与新的按模型 record 格式 */
export interface VideoDurationRange {
  min: number;
  max: number;
  default: number;
}

export interface VideoModelsData {
  models: VideoModelConfig[];
  ratios: string[];
  resolutions: string[] | Record<string, string[]>;
  durations: VideoDurationRange | Record<string, VideoDurationRange>;
  capabilities?: string[];
}

/** POST /video/generations */
export interface CreateVideoParams {
  prompt: string;
  model?: string;
  duration?: number;
  ratio?: string;
  /** Defaults to 720p when omitted (server / client convention) */
  resolution?: VideoResolution;
  generate_audio?: boolean;
  watermark?: boolean;
  /** Seedance 2.0 new params */
  seed?: number;
  camera_fixed?: boolean;
  return_last_frame?: boolean;
  draft?: boolean;
  frames?: number;
  fps?: number;
  service_tier?: "default" | "flex";
  tools?: Array<{ type: string }>;
  first_frame_url?: string;
  last_frame_url?: string;
  /** 中间关键帧（仅 kling-v4，需与首帧同传，首帧 + 中间帧 + 尾帧最多 10 张） */
  middle_frame_urls?: string[];
  /** 提示词模式（仅 kling-v4.5-preview：director / precision） */
  prompt_mode?: "director" | "precision";
  reference_image_urls?: string[];
  reference_video_urls?: string[];
  reference_audio_urls?: string[];
  /** 参考文件（仅 wan3.0-video，doc/xls/ppt/pdf/md 等，最多 1 个，≤100MB） */
  reference_file_url?: string;
  reference_file_path?: string;
  /** 资产组ID，任务创建后视频自动加入该组 */
  asset_group_id?: string;
}

export interface CreateVideoResponse {
  task_id: string;
  external_task_id?: string;
  status: VideoTaskStatus;
  progress: number;
  model: string;
  duration: number;
  ratio: string;
  resolution?: VideoResolution;
  pricing?: {
    estimated_cost: number;
    currency?: string;
  };
  available_points_after?: number;
  created_at: string;
  source_message_id?: string;
}

/** GET /video/generations/{task_id} */
export interface VideoTaskDetail {
  task_id: string;
  external_task_id?: string;
  status: VideoTaskStatus;
  progress: number;
  prompt?: string;
  model?: string;
  duration?: number;
  ratio?: string;
  resolution?: VideoResolution;
  generate_audio?: boolean;
  watermark?: boolean;
  video_url?: string;
  estimated_cost?: number;
  actual_cost?: number;
  error_msg?: string;
  created_at: string;
  completed_at?: string;
  source_message_id?: string;
}

/** GET /video/generations */
export interface ListVideoTasksParams {
  page?: number;
  page_size?: number;
  status?: VideoTaskStatus;
}

export interface VideoTaskListItem {
  task_id: string;
  status: VideoTaskStatus;
  progress: number;
  prompt?: string;
  model?: string;
  preview_url?: string;
  estimated_cost?: number;
  created_at: string;
}

export interface VideoTaskListData {
  items: VideoTaskListItem[];
  total: number;
  page: number;
  page_size: number;
}

/** POST /video/remove-watermark */
export interface CreateVideoWatermarkRemovalParams {
  video_url?: string;
  video_upload_id?: string;
  video_path?: string;
  duration?: number;
}

export interface CreateVideoWatermarkRemovalResponse {
  task_id: string;
  external_task_id?: string;
  status: VideoTaskStatus;
  progress: number;
  video_duration: number;
  pricing?: {
    estimated_cost: number;
    currency?: string;
    price_per_second?: number;
    minimum_charge_seconds?: number;
  };
  available_points_after?: number;
  created_at: string;
}

/** GET /video/remove-watermark/{task_id} */
export interface VideoWatermarkRemovalTaskDetail {
  task_id: string;
  external_task_id?: string;
  status: VideoTaskStatus;
  progress: number;
  source_video_url?: string;
  video_duration?: number;
  result_video_url?: string;
  estimated_cost?: number;
  actual_cost?: number;
  error_msg?: string | null;
  created_at: string;
  completed_at?: string;
}

/** GET /video/remove-watermark */
export interface ListVideoWatermarkRemovalTasksParams {
  page?: number;
  page_size?: number;
  status?: VideoTaskStatus;
}

export interface VideoWatermarkRemovalTaskListItem {
  task_id: string;
  status: VideoTaskStatus;
  progress: number;
  video_duration?: number;
  preview_url?: string;
  estimated_cost?: number;
  created_at: string;
}

export interface VideoWatermarkRemovalTaskListData {
  items: VideoWatermarkRemovalTaskListItem[];
  total: number;
  page: number;
  page_size: number;
}
