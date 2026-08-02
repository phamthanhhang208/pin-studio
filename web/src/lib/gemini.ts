// Gemini gọi thẳng từ client, key do user nhập (bring-your-own-key).
// Nhớ khoá HTTP referrer cho key trong Google AI Studio.

import { blobToResizedBase64, GEMINI_JPEG_QUALITY, GEMINI_MAX_DIM } from './images';
import { getSettings } from './storage';
import { LIMITS } from './types';

export interface GeminiDraft {
  title: string;
  description: string;
  alt_text: string;
  board_name: string;
  is_new_board: boolean;
}

// Hợp đồng với UI — chỉnh prompt thoải mái nhưng giữ nguyên schema này.
export const responseSchema = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING', description: `Tiêu đề pin, tối đa ${LIMITS.title} ký tự` },
    description: {
      type: 'STRING',
      description: `Văn xuôi có keyword, tối đa ${LIMITS.description} ký tự, không hashtag`,
    },
    alt_text: { type: 'STRING', description: `Mô tả hình ảnh cho screen reader, tối đa ${LIMITS.altText} ký tự` },
    board_name: { type: 'STRING', description: 'Tên board được chọn từ danh sách, hoặc tên board mới đề xuất' },
    is_new_board: { type: 'BOOLEAN', description: 'true nếu board_name là board mới cần tạo' },
  },
  required: ['title', 'description', 'alt_text', 'board_name', 'is_new_board'],
  propertyOrdering: ['title', 'description', 'alt_text', 'board_name', 'is_new_board'],
} as const;

export function buildPrompt(boardNames: string[]): string {
  const boardList = boardNames.length ? boardNames.map((b) => `- ${b}`).join('\n') : '(chưa có board nào)';
  return `Bạn viết nội dung Pinterest cho một pin gồm 1–5 ảnh (nhiều ảnh = carousel, coi tất cả là một chủ đề chung).

Trả về JSON đúng schema. Quy tắc:

- title: tối đa ${LIMITS.title} ký tự. Cụ thể và tìm kiếm được — nêu rõ chủ thể, phong cách hoặc mục đích dùng. Không giật tít, không emoji, không VIẾT HOA TOÀN BỘ.
- description: 300–700 ký tự văn xuôi tự nhiên. Lồng vào những từ người ta thực sự gõ khi tìm ảnh kiểu này: chủ thể, phong cách, màu sắc, chất liệu, dịp, địa điểm. Pinterest đọc description như văn bản search, nên viết thành câu trôi chảy — tuyệt đối không hashtag, không liệt kê, không gạch đầu dòng.
- alt_text: tối đa ${LIMITS.altText} ký tự. Mô tả trung thực những gì có trong ảnh cho người dùng screen reader: chủ thể, bố cục, màu sắc, bối cảnh. Không dùng ngôn ngữ quảng cáo.
- Board hiện có:
${boardList}
  Nếu có board phù hợp rõ ràng: trả về tên đúng nguyên văn và is_new_board=false. Nếu không board nào hợp: đề xuất tên board mới ngắn gọn (2–4 từ) và is_new_board=true.
- Ngôn ngữ: viết bằng ngôn ngữ mà người tìm kiếm nội dung này nhiều khả năng dùng nhất; nếu không rõ thì dùng tiếng Việt.`;
}

export async function generateDraft(images: Blob[], boardNames: string[]): Promise<GeminiDraft> {
  const { geminiKey, geminiModel } = getSettings();
  if (!geminiKey.trim()) throw new Error('Chưa nhập Gemini API key trong Cài đặt');

  const parts: unknown[] = [{ text: buildPrompt(boardNames) }];
  for (const img of images) {
    parts.push({
      inline_data: {
        mime_type: 'image/jpeg',
        data: await blobToResizedBase64(img, GEMINI_MAX_DIM, GEMINI_JPEG_QUALITY),
      },
    });
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      geminiModel,
    )}:generateContent?key=${encodeURIComponent(geminiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', responseSchema },
      }),
    },
  );

  if (!res.ok) {
    // 403 gần như luôn là referrer restriction, không phải key sai.
    if (res.status === 403) {
      throw new Error(
        'Gemini trả về 403 — thường do key bị giới hạn HTTP referrer trong Google AI Studio. Thêm origin của app này vào danh sách cho phép.',
      );
    }
    if (res.status === 400) throw new Error('Gemini trả về 400 — kiểm tra lại API key và tên model.');
    if (res.status === 429) throw new Error('Gemini trả về 429 — hết quota, thử lại sau.');
    throw new Error(`Gemini trả về ${res.status}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini không trả về nội dung');
  return JSON.parse(text) as GeminiDraft;
}
