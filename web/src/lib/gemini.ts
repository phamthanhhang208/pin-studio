// Gemini gọi thẳng từ client, key do user nhập (bring-your-own-key).
// Nhớ khoá HTTP referrer cho key trong Google AI Studio.

import { blobToResizedBase64, GEMINI_JPEG_QUALITY, GEMINI_MAX_DIM } from './images';
import { getSettings } from './storage';
import type { Board } from './types';
import { LIMITS } from './types';

export interface GeminiDraft {
  title: string;
  description: string;
  alt_text: string;
  keywords: string[];
  board_name: string;
  is_new_board: boolean;
  new_board_desc?: string;
  board_reason?: string;
}

// Hợp đồng với UI — chỉnh prompt thoải mái nhưng giữ nguyên schema này.
export const responseSchema = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    description: { type: 'STRING' },
    alt_text: { type: 'STRING' },
    keywords: { type: 'ARRAY', items: { type: 'STRING' } },
    board_name: { type: 'STRING' },
    is_new_board: { type: 'BOOLEAN' },
    new_board_desc: { type: 'STRING' },
    board_reason: { type: 'STRING' },
  },
  required: ['title', 'description', 'alt_text', 'keywords', 'board_name', 'is_new_board', 'board_reason'],
} as const;

export function buildPrompt(boards: Board[], note: string): string {
  const boardList = boards.length
    ? boards.map((b) => `- ${b.name}: ${b.description ?? ''}`).join('\n')
    : '(chưa có board nào)';
  return `Bạn đang soạn nội dung cho một pin trên Pinterest. Pinterest là công cụ tìm kiếm bằng hình ảnh — nội dung phải tối ưu cho search.

Các ảnh dưới đây thuộc CÙNG MỘT pin (carousel). Viết một bộ nội dung chung cho cả nhóm.

Board hiện có:
${boardList}

Quy tắc:
- title <= ${LIMITS.title} ký tự, cụ thể, keyword chính nằm ngay đầu câu.
- description <= ${LIMITS.description} ký tự. Văn xuôi tự nhiên, dệt keyword vào mạch văn. Không liệt kê khô kiểu "a, b, c", không hashtag.
- alt_text <= ${LIMITS.altText} ký tự, mô tả đúng thứ nhìn thấy, phục vụ screen reader.
- Chọn board hợp nhất trong danh sách. Chỉ đề xuất board mới (is_new_board = true) khi thật sự không board nào phù hợp, kèm new_board_desc.
${note.trim() ? `\nGhi chú từ người dùng: ${note.trim()}` : ''}

Chỉ trả về JSON đúng schema.`;
}

export async function generateDraft(images: Blob[], boards: Board[], note: string): Promise<GeminiDraft> {
  const { geminiKey, geminiModel } = getSettings();
  if (!geminiKey.trim()) throw new Error('Chưa có Gemini API key — dán vào ô trên header.');

  const parts: unknown[] = [{ text: buildPrompt(boards, note) }];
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
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.9,
        },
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
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!raw) throw new Error('Gemini không trả về nội dung');
  return JSON.parse(raw.replace(/```json|```/g, '').trim()) as GeminiDraft;
}
