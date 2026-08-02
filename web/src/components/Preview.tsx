import type { Draft } from '../lib/types';
import BlobImg from './BlobImg';
import s from './Preview.module.css';

interface PreviewProps {
  draft: Draft;
}

/** Mô phỏng pin trên feed — để soát nội dung trước khi đăng. */
export default function Preview({ draft }: PreviewProps) {
  const first = draft.images[0];
  return (
    <aside className={s.card} aria-label="Xem trước pin">
      <div className={s.imageWrap}>
        {first ? (
          <BlobImg blob={first.blob} alt={draft.altText || 'Ảnh pin'} className={s.image} />
        ) : (
          <div className={s.empty}>Chưa có ảnh</div>
        )}
        {draft.images.length > 1 && <span className={s.count}>1/{draft.images.length}</span>}
      </div>
      <div className={s.body}>
        <h3 className={s.title}>{draft.title || 'Tiêu đề pin…'}</h3>
        <p className={s.desc}>{draft.description || 'Description sẽ hiện ở đây.'}</p>
        {draft.boardName && (
          <div>
            <span className="badge-plum">{draft.boardName}</span>
          </div>
        )}
        {draft.link.trim() && <p className={s.link}>{draft.link.trim()}</p>}
      </div>
    </aside>
  );
}
