import type { Draft } from '../lib/types';
import BlobImg from './BlobImg';
import s from './Preview.module.css';

interface PreviewProps {
  draft: Draft;
}

/**
 * Xem trước cỡ thật: card rộng đúng một cột pin trên feed, ảnh giữ nguyên
 * tỷ lệ gốc (không crop). Feed chỉ hiện ảnh + title; description nằm ở
 * trang chi tiết pin nên tách xuống khối dưới để soát chữ.
 */
export default function Preview({ draft }: PreviewProps) {
  const first = draft.images[0];
  return (
    <aside className={s.card} aria-label="Xem trước pin">
      <p className={s.tag}>xem trước · cỡ thật trên feed</p>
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
        {draft.boardName && (
          <div>
            <span className="badge-plum">{draft.boardName}</span>
          </div>
        )}
      </div>
      <div className={s.detail}>
        <p className={s.detailLabel}>description — hiện ở trang chi tiết pin</p>
        <p className={s.desc}>{draft.description || 'Description sẽ hiện ở đây.'}</p>
        {draft.link.trim() && <p className={s.link}>{draft.link.trim()}</p>}
      </div>
    </aside>
  );
}
