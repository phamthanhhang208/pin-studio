import { useRef, useState } from 'react';
import { copyDraft } from '../lib/clipboard';
import { generateDraft } from '../lib/gemini';
import { blobToResizedBase64, PIN_JPEG_QUALITY, PIN_MAX_DIM } from '../lib/images';
import { createBoard, createPin } from '../lib/pinterest';
import type { Board, Draft } from '../lib/types';
import { LIMITS, MAX_IMAGES } from '../lib/types';
import BlobImg from './BlobImg';
import BoardPicker from './BoardPicker';
import CharCounter from './CharCounter';
import Preview from './Preview';
import s from './Compose.module.css';

interface ComposeProps {
  draft: Draft;
  boards: Board[];
  connected: boolean;
  onBack: () => void;
  onChange: (d: Draft) => void;
  onSaveNow: (d: Draft) => Promise<void>;
  onRefreshBoards: (manual?: boolean) => Promise<void>;
  onToast: (text: string, error?: boolean) => void;
}

function validate(d: Draft): string | null {
  if (d.images.length === 0 || d.images.length > MAX_IMAGES) return 'Cần 1–5 ảnh';
  if (!d.title.trim()) return 'Thiếu tiêu đề';
  if (d.title.length > LIMITS.title) return `Tiêu đề vượt ${LIMITS.title} ký tự`;
  if (d.description.length > LIMITS.description) return `Description vượt ${LIMITS.description} ký tự`;
  if (d.altText.length > LIMITS.altText) return `Alt text vượt ${LIMITS.altText} ký tự`;
  if (d.link.trim().length > LIMITS.link) return `Link vượt ${LIMITS.link} ký tự`;
  if (!d.boardId && !d.boardName.trim()) return 'Chọn board hoặc đặt tên board mới';
  return null;
}

export default function Compose({
  draft,
  boards,
  connected,
  onBack,
  onChange,
  onSaveNow,
  onRefreshBoards,
  onToast,
}: ComposeProps) {
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [result, setResult] = useState<{ status: number; id: string } | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    onChange({ ...draft, [key]: value });
  }

  function addMore(files: FileList | null) {
    if (!files) return;
    const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    const merged = [...draft.images, ...imgs.map((blob) => ({ id: crypto.randomUUID(), blob: blob as Blob }))];
    if (merged.length > MAX_IMAGES) onToast(`Tối đa ${MAX_IMAGES} ảnh một pin — phần thừa bị bỏ`, true);
    onChange({ ...draft, images: merged.slice(0, MAX_IMAGES) });
  }

  function removeImage(id: string) {
    onChange({ ...draft, images: draft.images.filter((i) => i.id !== id) });
  }

  async function generate() {
    if (!draft.images.length) {
      onToast('Chưa có ảnh để gửi Gemini', true);
      return;
    }
    setGenerating(true);
    try {
      const out = await generateDraft(
        draft.images.map((i) => i.blob),
        boards.map((b) => b.name),
      );
      const match = boards.find((b) => b.name.trim().toLowerCase() === out.board_name.trim().toLowerCase());
      const useExisting = !out.is_new_board && !!match;
      onChange({
        ...draft,
        title: out.title,
        description: out.description,
        altText: out.alt_text,
        boardId: useExisting ? match.id : null,
        boardName: useExisting ? match.name : out.board_name,
        isNewBoard: !useExisting,
      });
      setSuggested(out.board_name);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gemini lỗi không rõ', true);
    } finally {
      setGenerating(false);
    }
  }

  async function publish() {
    if (!connected) {
      onToast('Kết nối Pinterest trước đã (hoặc dùng Copy nội dung để đăng tay)', true);
      return;
    }
    const problem = validate(draft);
    if (problem) {
      onToast(problem, true);
      return;
    }
    setPublishing(true);
    try {
      // Board mới chỉ tạo lúc submit: POST /boards → lấy board_id → POST /pins
      let boardId = draft.boardId;
      let boardName = draft.boardName;
      if (!boardId) {
        const board = await createBoard(draft.boardName.trim());
        boardId = board.id;
        boardName = board.name;
        void onRefreshBoards(false);
      }
      const imagesBase64 = await Promise.all(
        draft.images.map((i) => blobToResizedBase64(i.blob, PIN_MAX_DIM, PIN_JPEG_QUALITY)),
      );
      const res = await createPin({
        boardId,
        title: draft.title.trim(),
        description: draft.description.trim(),
        altText: draft.altText.trim(),
        link: draft.link,
        imagesBase64,
      });
      setResult(res);
      // Pin đã lên Pinterest — trạng thái "đã đăng" phải nằm chắc trong IndexedDB
      await onSaveNow({ ...draft, boardId, boardName, isNewBoard: false, publishedPinId: res.id });
      onToast(`Đã đăng pin — ${res.status}, id ${res.id}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Đăng pin thất bại', true);
    } finally {
      setPublishing(false);
    }
  }

  async function saveAndBack() {
    // Ghi IndexedDB ngay (autosave khi gõ có debounce 400ms — nút bấm thì không được đợi)
    await onSaveNow({ ...draft });
    onToast('Đã lưu nháp');
    onBack();
  }

  async function copy() {
    try {
      await copyDraft(draft);
      onToast('Đã copy nội dung — dán vào Pinterest khi đăng tay');
    } catch {
      onToast('Không copy được vào clipboard', true);
    }
  }

  return (
    <div className={s.wrap}>
      <div className={s.topbar}>
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          ← Nháp
        </button>
        <h2 className={s.heading}>Soạn pin</h2>
      </div>

      {!connected && (
        <p className={s.notice}>
          Chưa kết nối Pinterest — vẫn soạn và copy nội dung được, chỉ chưa đăng trực tiếp.
        </p>
      )}

      <div className={s.grid}>
        <div>
          {/* Dải ảnh kiểu contact sheet */}
          <div className={s.sheet} aria-label="Ảnh trong pin">
            {draft.images.map((img, idx) => (
              <div key={img.id} className={s.frame}>
                <BlobImg blob={img.blob} alt={`Ảnh ${idx + 1}`} className={s.frameImg} />
                <span className={s.frameIndex}>{String(idx + 1).padStart(2, '0')}</span>
                <button
                  type="button"
                  className={s.frameRemove}
                  onClick={() => removeImage(img.id)}
                  aria-label={`Bỏ ảnh ${idx + 1}`}
                >
                  ×
                </button>
              </div>
            ))}
            {draft.images.length < MAX_IMAGES && (
              <button
                type="button"
                className={s.addTile}
                onClick={() => addInputRef.current?.click()}
                aria-label="Thêm ảnh"
              >
                +
              </button>
            )}
            <input
              ref={addInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                addMore(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {/* Bước 2 của flow: up hình xong thì gen nội dung, rồi mới sửa tay */}
          <div className={s.genRow}>
            <button type="button" className="btn btn-primary" onClick={generate} disabled={generating}>
              {generating ? 'Gemini đang viết…' : '✦ Gemini viết nội dung'}
            </button>
            <p className={s.genHint}>Gemini đọc ảnh rồi tự viết tiêu đề, description, alt text và chọn board.</p>
          </div>

          <div className={s.form}>
            <div className="field">
              <label htmlFor="pin-title">
                Tiêu đề
                <CharCounter value={draft.title} limit={LIMITS.title} />
              </label>
              <input
                id="pin-title"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="Tiêu đề pin"
              />
            </div>

            <div className="field">
              <label htmlFor="pin-desc">
                Description
                <CharCounter value={draft.description} limit={LIMITS.description} />
              </label>
              <textarea
                id="pin-desc"
                value={draft.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="Văn xuôi có keyword — không hashtag, không liệt kê"
                rows={6}
              />
            </div>

            <div className="field">
              <label htmlFor="pin-alt">
                Alt text
                <CharCounter value={draft.altText} limit={LIMITS.altText} />
              </label>
              <textarea
                id="pin-alt"
                value={draft.altText}
                onChange={(e) => set('altText', e.target.value)}
                placeholder="Mô tả hình ảnh cho screen reader"
                rows={3}
              />
            </div>

            <div className="field">
              <label htmlFor="pin-link">
                Link (tuỳ chọn)
                <CharCounter value={draft.link} limit={LIMITS.link} />
              </label>
              <input
                id="pin-link"
                type="url"
                value={draft.link}
                onChange={(e) => set('link', e.target.value)}
                placeholder="https://…"
              />
            </div>

            <BoardPicker
              boards={boards}
              boardId={draft.boardId}
              boardName={draft.boardName}
              isNewBoard={draft.isNewBoard}
              suggested={suggested}
              onChange={(v) => onChange({ ...draft, ...v })}
              onRefresh={() => void onRefreshBoards()}
            />
          </div>

          <div className={s.actions}>
            <button type="button" className="btn btn-primary" onClick={publish} disabled={publishing}>
              {publishing ? 'Đang đăng…' : 'Đăng pin'}
            </button>
            <button type="button" className="btn" onClick={() => void saveAndBack()}>
              Lưu nháp
            </button>
            <button type="button" className="btn btn-ghost" onClick={copy}>
              Copy nội dung
            </button>
            {draft.publishedPinId && !result && (
              <span className={s.published}>đã đăng · pin {draft.publishedPinId}</span>
            )}
          </div>

          {result && (
            <div className={s.result} role="status">
              <code className={s.resultCode}>
                POST /v5/pins → {result.status} Created · pin_id {result.id}
              </code>
              <a href={`https://www.pinterest.com/pin/${result.id}/`} target="_blank" rel="noreferrer">
                Mở pin trên Pinterest
              </a>
              <p className={s.resultNote}>
                Ở Trial access pin là sandbox — chỉ mình bạn thấy. Khi app được duyệt Standard, pin tạo mới sẽ công
                khai, không phải sửa code.
              </p>
            </div>
          )}
        </div>

        <Preview draft={draft} />
      </div>
    </div>
  );
}
