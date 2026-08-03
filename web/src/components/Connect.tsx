import { Link2 } from 'lucide-react';
import s from './Connect.module.css';

interface ConnectProps {
  workerUrl: string;
  onWorkerUrl: (url: string) => void;
  onConnect: () => void;
  onSkip: () => void;
}

/** Màn gate: kết nối Pinterest thật qua worker, hoặc vào dùng không kết nối. */
export default function Connect({ workerUrl, onWorkerUrl, onConnect, onSkip }: ConnectProps) {
  return (
    <div className={s.gate}>
      <span className="mark mark-lg" aria-hidden="true" />
      <h1 className={s.title}>Pin Studio</h1>
      <p className={s.sub}>Soạn pin bằng Gemini, xem trước, đăng từng cái lên Pinterest.</p>

      <label className={s.worker}>
        <span className="lab">Worker URL</span>
        <input
          className="input"
          type="url"
          value={workerUrl}
          placeholder="https://pin-studio-worker.….workers.dev"
          onChange={(e) => onWorkerUrl(e.target.value)}
        />
      </label>

      <button type="button" className="btn btn-primary btn-wide" disabled={!workerUrl.trim()} onClick={onConnect}>
        <Link2 size={15} /> Kết nối Pinterest
      </button>

      <button type="button" className={s.skip} onClick={onSkip}>
        Dùng không kết nối — chỉ soạn nháp và copy →
      </button>

      <p className={s.note}>
        Bấm kết nối sẽ sang trang consent thật của Pinterest (qua <code>/oauth/start</code> trên Cloudflare Worker).
        Refresh token nằm trong KV phía worker, trình duyệt chỉ giữ access token ngắn hạn.
      </p>
    </div>
  );
}
