export interface DraftImage {
  id: string;
  blob: Blob;
}

export interface Draft {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** 1–5 ảnh — trần cứng của carousel Pinterest */
  images: DraftImage[];
  /** Ghi chú tuỳ chọn đưa vào prompt Gemini */
  note: string;
  link: string;
  title: string;
  description: string;
  altText: string;
  /** Keyword Gemini đã dệt vào description — chỉ để hiển thị */
  keywords: string[];
  boardId: string | null;
  boardName: string;
  isNewBoard: boolean;
  newBoardDesc: string;
  /** Lý do Gemini chọn/đề xuất board */
  boardReason: string;
  publishedPinId?: string;
  publishedAt?: number;
}

export interface Board {
  id: string;
  name: string;
  description?: string;
  pin_count?: number;
  privacy?: string;
}

export interface Settings {
  workerUrl: string;
  geminiKey: string;
  geminiModel: string;
}

export interface AuthState {
  /** id phiên phía worker — KV giữ refresh_token, client không bao giờ thấy nó */
  session: string;
  accessToken: string;
  expiresAt: number;
  username?: string;
}

/** Giới hạn ký tự của POST /v5/pins */
export const LIMITS = {
  title: 100,
  description: 800,
  altText: 500,
  link: 2048,
} as const;

export const MAX_IMAGES = 5;
