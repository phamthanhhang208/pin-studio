import { ArrowLeft, Loader2, Plus, Sparkles, X } from 'lucide-react';
import { useRef } from 'react';
import type { Draft } from '../lib/types';
import { MAX_IMAGES } from '../lib/types';
import BlobImg from './BlobImg';
import s from './Compose.module.css';

interface ComposeProps {
  draft: Draft;
  busy: boolean;
  error: string;
  onBack: () => void;
  onChange: (d: Draft) => void;
  onGenerate: () => void;
}

/** Bước 1: chọn ảnh vào 5 ô cố định + ghi chú + link, rồi đưa Gemini viết. */
export default function Compose({ draft, busy, error, onBack, onChange, onGenerate }: ComposeProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const room = MAX_IMAGES - draft.images.length;
    const files = Array.from(list)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, room);
    if (!files.length) return;
    onChange({
      ...draft,
      images: [...draft.images, ...files.map((blob) => ({ id: crypto.randomUUID(), blob: blob as Blob }))],
    });
  }

  return (
    <>
      <button type="button" className="btn-back" onClick={onBack}>
        <ArrowLeft size={14} /> Về danh sách
      </button>
      <h2 className={s.h2}>Post mới</h2>

      <div className={s.slots}>
        {Array.from({ length: MAX_IMAGES }).map((_, i) => {
          const img = draft.images[i];
          return img ? (
            <div key={img.id} className={`${s.slot} ${s.slotFilled}`}>
              <BlobImg blob={img.blob} alt={`Ảnh ${i + 1}`} className={s.slotImg} />
              <span className={s.slotnum}>{String(i + 1).padStart(2, '0')}</span>
              <button
                type="button"
                className={s.slotx}
                aria-label={`Bỏ ảnh ${i + 1}`}
                onClick={() => onChange({ ...draft, images: draft.images.filter((im) => im.id !== img.id) })}
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <button
              key={`empty-${i}`}
              type="button"
              className={s.slot}
              onClick={() => inputRef.current?.click()}
              aria-label={`Thêm ảnh vào ô ${i + 1}`}
            >
              <Plus size={16} />
              <span className={s.slotnum}>{String(i + 1).padStart(2, '0')}</span>
            </button>
          );
        })}
      </div>
      <p className={s.hint}>
        {draft.images.length}/{MAX_IMAGES} ảnh — Pinterest cho tối đa {MAX_IMAGES} ảnh mỗi carousel.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <label className="field">
        <span>
          Ghi chú cho Gemini <em>tuỳ chọn</em>
        </span>
        <textarea
          rows={2}
          value={draft.note}
          onChange={(e) => onChange({ ...draft, note: e.target.value })}
          placeholder="vd: bàn phím custom gasket mount, keycap GMK, chụp ban ngày"
        />
      </label>

      <label className="field">
        <span>
          Link đích <em>tuỳ chọn — để trống nếu chỉ lưu ảnh</em>
        </span>
        <input
          type="url"
          value={draft.link}
          onChange={(e) => onChange({ ...draft, link: e.target.value })}
          placeholder="https://…"
        />
      </label>

      {error && <p className="error">{error}</p>}

      <button type="button" className="btn btn-primary btn-wide" disabled={busy} onClick={onGenerate}>
        {busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
        {busy ? 'Đang viết…' : 'Viết nội dung'}
      </button>
    </>
  );
}
