import { Check, Copy, ImageIcon, Loader2, Plus, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Draft } from '../lib/types';
import { MAX_IMAGES } from '../lib/types';
import BlobImg from './BlobImg';
import s from './Home.module.css';

interface HomeProps {
  posts: Draft[];
  sendingIds: Set<string>;
  onNew: () => void;
  onOpen: (id: string) => void;
  onSubmit: (post: Draft) => void;
  onDelete: (post: Draft) => void;
  onCopy: (post: Draft) => void;
}

const timeFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export default function Home({ posts, sendingIds, onNew, onOpen, onSubmit, onDelete, onCopy }: HomeProps) {
  const [tab, setTab] = useState<'draft' | 'sent'>('draft');
  const drafts = posts.filter((p) => !p.publishedPinId);
  const published = posts.filter((p) => p.publishedPinId);
  const shown = tab === 'draft' ? drafts : published;

  return (
    <>
      <div className={s.rowhead}>
        <div className={s.tabs} role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'draft'}
            className={tab === 'draft' ? s.isOn : ''}
            onClick={() => setTab('draft')}
          >
            Bản nháp <span className={s.count}>{drafts.length}</span>
          </button>
          <button
            role="tab"
            aria-selected={tab === 'sent'}
            className={tab === 'sent' ? s.isOn : ''}
            onClick={() => setTab('sent')}
          >
            Đã đăng <span className={s.count}>{published.length}</span>
          </button>
        </div>
        <button type="button" className="btn btn-primary" onClick={onNew}>
          <Plus size={15} /> Post mới
        </button>
      </div>

      {shown.length === 0 ? (
        <div className={s.empty}>
          <ImageIcon size={22} />
          <p>
            {tab === 'draft'
              ? `Chưa có bản nháp nào. Thả tối đa ${MAX_IMAGES} ảnh vào một post, Gemini sẽ viết title và description.`
              : 'Chưa đăng pin nào. Pin sau khi đăng sẽ chuyển sang đây.'}
          </p>
        </div>
      ) : (
        <ul className={s.list}>
          {shown.map((p) => {
            const sending = sendingIds.has(p.id);
            return (
              <li key={p.id} className={`${s.card}${p.publishedPinId ? ` ${s.isSent}` : ''}`}>
                <div
                  className={s.clickable}
                  role="button"
                  tabIndex={0}
                  aria-label={`Mở "${p.title || 'bản nháp'}"`}
                  onClick={() => onOpen(p.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpen(p.id);
                    }
                  }}
                >
                  <div className="strip">
                    {p.images.map((img, i) => (
                      <BlobImg key={img.id} blob={img.blob} alt={`Ảnh ${i + 1}`} />
                    ))}
                  </div>
                  <div className={s.cardbody}>
                    <span className={s.board}>
                      {p.boardName || '(chưa có board)'}
                      {p.isNewBoard && ' · mới'}
                    </span>
                    <h3>{p.title || '(chưa có tiêu đề)'}</h3>
                    <p className={s.desc}>{p.description}</p>
                    {p.publishedPinId && (
                      <p className={s.pinid}>
                        <span className={s.vis}>201</span>
                        <a
                          href={`https://www.pinterest.com/pin/${p.publishedPinId}/`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          pin {p.publishedPinId}
                        </a>
                        {p.publishedAt ? ` · ${timeFmt.format(p.publishedAt)}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className={s.cardfoot}>
                  <span className={s.footleft}>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={p.publishedPinId ? 'Bỏ khỏi danh sách' : 'Xoá bản nháp'}
                      onClick={() => onDelete(p)}
                    >
                      <Trash2 size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label="Copy nội dung để đăng tay"
                      title="Copy nội dung"
                      onClick={() => onCopy(p)}
                    >
                      <Copy size={14} />
                    </button>
                  </span>
                  {p.publishedPinId ? (
                    <span className={s.sentmark}>
                      <Check size={14} /> Đã đăng
                    </span>
                  ) : (
                    <button type="button" className="btn btn-primary" disabled={sending} onClick={() => onSubmit(p)}>
                      {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                      {sending ? 'Đang đăng…' : 'Đăng pin này'}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
