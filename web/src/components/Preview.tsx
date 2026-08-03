import { ArrowLeft, Check, Loader2, Sparkles } from 'lucide-react';
import type { Board, Draft } from '../lib/types';
import { LIMITS } from '../lib/types';
import BlobImg from './BlobImg';
import BoardPicker from './BoardPicker';
import Counter from './Counter';
import s from './Preview.module.css';

interface PreviewProps {
  draft: Draft;
  boards: Board[];
  busy: boolean;
  onBack: () => void;
  onChange: (d: Draft) => void;
  onRegenerate: () => void;
  onSave: () => void;
}

/** Bước 2: soát và sửa nội dung Gemini viết, chốt board, rồi lưu vào danh sách. */
export default function Preview({ draft, boards, busy, onBack, onChange, onRegenerate, onSave }: PreviewProps) {
  return (
    <>
      <button type="button" className="btn-back" onClick={onBack}>
        <ArrowLeft size={14} /> Sửa ảnh
      </button>
      <h2 className={s.h2}>Xem trước</h2>

      <div className="strip strip-lg">
        {draft.images.map((img, i) => (
          <BlobImg key={img.id} blob={img.blob} alt={`Ảnh ${i + 1}`} />
        ))}
      </div>

      <Counter label="Title" value={draft.title} max={LIMITS.title} />
      <input
        className="input"
        aria-label="Title"
        value={draft.title}
        maxLength={LIMITS.title}
        onChange={(e) => onChange({ ...draft, title: e.target.value })}
      />

      <Counter label="Description" value={draft.description} max={LIMITS.description} />
      <textarea
        className="input"
        aria-label="Description"
        rows={6}
        value={draft.description}
        maxLength={LIMITS.description}
        onChange={(e) => onChange({ ...draft, description: e.target.value })}
      />

      <Counter label="Alt text" value={draft.altText} max={LIMITS.altText} />
      <textarea
        className="input"
        aria-label="Alt text"
        rows={2}
        value={draft.altText}
        maxLength={LIMITS.altText}
        onChange={(e) => onChange({ ...draft, altText: e.target.value })}
      />

      {draft.keywords.length > 0 && (
        <div className={s.kw}>
          <span className="lab">Keyword đã dệt vào description</span>
          <div>
            {draft.keywords.map((k) => (
              <span key={k} className="chip">
                {k}
              </span>
            ))}
          </div>
        </div>
      )}

      <BoardPicker
        boards={boards}
        value={{
          boardId: draft.boardId,
          boardName: draft.boardName,
          isNewBoard: draft.isNewBoard,
          newBoardDesc: draft.newBoardDesc,
        }}
        reason={draft.boardReason}
        onChange={(v) => onChange({ ...draft, ...v })}
      />

      <div className={s.actions}>
        <button type="button" className="btn" disabled={busy} onClick={onRegenerate}>
          {busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Viết lại
        </button>
        <button type="button" className="btn btn-primary" onClick={onSave}>
          <Check size={15} /> Lưu vào danh sách
        </button>
      </div>
    </>
  );
}
