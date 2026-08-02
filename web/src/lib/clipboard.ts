import type { Draft } from './types';

// "Copy nội dung" — đường thoát khi cần pin public gấp trong lúc chờ duyệt
// Standard: copy ra rồi đăng tay trên pinterest.com.

export function draftToText(d: Draft): string {
  const lines: string[] = [d.title.trim(), '', d.description.trim()];
  if (d.altText.trim()) lines.push('', `Alt text: ${d.altText.trim()}`);
  if (d.boardName.trim()) lines.push('', `Board: ${d.boardName.trim()}`);
  if (d.link.trim()) lines.push(`Link: ${d.link.trim()}`);
  return lines.join('\n').trim();
}

export async function copyDraft(d: Draft): Promise<void> {
  await navigator.clipboard.writeText(draftToText(d));
}
