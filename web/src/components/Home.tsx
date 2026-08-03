import { useRef, useState } from 'react';
import { copyDraft } from '../lib/clipboard';
import type { AuthState, Draft, Settings } from '../lib/types';
import { MAX_IMAGES } from '../lib/types';
import BlobImg from './BlobImg';
import s from './Home.module.css';

interface HomeProps {
  settings: Settings;
  onSaveSettings: (s: Settings) => void;
  auth: AuthState | null;
  onConnect: () => void;
  onDisconnect: () => void;
  drafts: Draft[];
  onAddImages: (files: Blob[]) => void;
  onOpenDraft: (id: string) => void;
  onDeleteDraft: (id: string) => void;
  onToast: (text: string, error?: boolean) => void;
}

const timeFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export default function Home({
  settings,
  onSaveSettings,
  auth,
  onConnect,
  onDisconnect,
  drafts,
  onAddImages,
  onOpenDraft,
  onDeleteDraft,
  onToast,
}: HomeProps) {
  // Panel cài đặt tự mở khi còn thiếu cấu hình bắt buộc
  const [showSettings, setShowSettings] = useState(!settings.workerUrl || !settings.geminiKey);
  const [form, setForm] = useState<Settings>(settings);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFiles(list: FileList | null) {
    if (!list?.length) return;
    const imgs = Array.from(list).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) {
      onToast('Chỉ nhận file ảnh', true);
      return;
    }
    if (imgs.length > MAX_IMAGES) onToast(`Tối đa ${MAX_IMAGES} ảnh một pin — phần thừa bị bỏ`, true);
    onAddImages(imgs.slice(0, MAX_IMAGES));
  }

  async function copy(d: Draft) {
    try {
      await copyDraft(d);
      onToast('Đã copy nội dung — dán vào Pinterest khi đăng tay');
    } catch {
      onToast('Không copy được vào clipboard', true);
    }
  }

  const pending = drafts.filter((d) => !d.publishedPinId);
  const published = drafts.filter((d) => d.publishedPinId);

  return (
    <div className={s.wrap}>
      <header className={s.header}>
        <h1 className={s.title}>Pin Studio</h1>
        <span className={s.spacer} />
        {auth ? (
          <span className={s.account}>
            <span className="badge-plum">@{auth.username ?? 'đã kết nối'}</span>
            <button type="button" className="btn btn-ghost" onClick={onDisconnect}>
              Ngắt
            </button>
          </span>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onConnect}>
            Kết nối Pinterest
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((v) => !v)}
        >
          Cài đặt
        </button>
      </header>

      {showSettings && (
        <section className={s.settings} aria-label="Cài đặt">
          <div className={s.settingsGrid}>
            <div className="field">
              <label htmlFor="set-worker">Worker URL</label>
              <input
                id="set-worker"
                type="url"
                placeholder="https://pin-studio-worker.….workers.dev"
                value={form.workerUrl}
                onChange={(e) => setForm({ ...form, workerUrl: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="set-gemini">Gemini API key</label>
              <input
                id="set-gemini"
                type="password"
                placeholder="AIza…"
                value={form.geminiKey}
                onChange={(e) => setForm({ ...form, geminiKey: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="set-model">Gemini model</label>
              <input
                id="set-model"
                value={form.geminiModel}
                onChange={(e) => setForm({ ...form, geminiModel: e.target.value })}
              />
            </div>
          </div>
          <p className={s.hint}>
            Key Gemini nằm ở client nên phải khoá HTTP referrer trong Google AI Studio. Gemini báo 403 thì gần như
            chắc là do referrer chưa được cho phép, không phải key sai.
          </p>
          <div>
            <button type="button" className="btn btn-primary" onClick={() => onSaveSettings(form)}>
              Lưu cài đặt
            </button>
          </div>
        </section>
      )}

      <div
        className={`${s.drop}${dragOver ? ` ${s.dropActive}` : ''}`}
        role="button"
        tabIndex={0}
        aria-label="Thả 1–5 ảnh hoặc bấm để chọn"
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
      >
        <p className={s.dropTitle}>Thả 1–5 ảnh vào đây</p>
        <p className={s.dropSub}>hoặc bấm để chọn từ máy · trên Android có thể share thẳng vào app</p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {!auth && (
        <p className={s.offline}>
          Chưa kết nối Pinterest — vẫn soạn nháp và copy nội dung để đăng tay được.
        </p>
      )}

      <h2 className={s.sectionTitle}>Nháp ({pending.length})</h2>
      {pending.length === 0 ? (
        <p className={s.empty}>Chưa có bản nháp nào. Thả ảnh vào để bắt đầu.</p>
      ) : (
        <div className={s.cards}>{pending.map(renderCard)}</div>
      )}

      {published.length > 0 && (
        <>
          <h2 className={s.sectionTitle}>Đã đăng ({published.length})</h2>
          <div className={s.cards}>{published.map(renderCard)}</div>
        </>
      )}
    </div>
  );

  function renderCard(d: Draft) {
    return (
      <article key={d.id} className={s.card}>
        {d.images[0] ? (
          <BlobImg blob={d.images[0].blob} alt={d.altText || d.title || 'Ảnh nháp'} className={s.thumb} />
        ) : (
          <div className={s.thumbEmpty}>—</div>
        )}
        <div className={s.cardBody}>
          <p className={s.cardTitle}>{d.title || '(chưa có tiêu đề)'}</p>
          <p className={s.cardMeta}>
            <span>{d.images.length} ảnh</span>
            <span>·</span>
            <span>{timeFmt.format(d.updatedAt)}</span>
          </p>
        </div>
        <div className={s.cardActions}>
          <button type="button" className="btn" onClick={() => onOpenDraft(d.id)}>
            Mở
          </button>
          {d.publishedPinId && (
            <a
              className="btn btn-ghost"
              href={`https://www.pinterest.com/pin/${d.publishedPinId}/`}
              target="_blank"
              rel="noreferrer"
            >
              Mở pin ↗
            </a>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => void copy(d)}>
            Copy nội dung
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (window.confirm(d.publishedPinId ? 'Xoá bản ghi này? (Pin trên Pinterest không bị xoá)' : 'Xoá bản nháp này?'))
                onDeleteDraft(d.id);
            }}
          >
            Xoá
          </button>
        </div>
      </article>
    );
  }
}
