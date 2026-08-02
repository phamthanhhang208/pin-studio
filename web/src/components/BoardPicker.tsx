import type { Board } from '../lib/types';
import s from './BoardPicker.module.css';

const NEW_BOARD = '__new__';

interface BoardPickerProps {
  boards: Board[];
  boardId: string | null;
  boardName: string;
  isNewBoard: boolean;
  /** tên board Gemini vừa đề xuất — hiện badge plum */
  suggested: string | null;
  onChange: (v: { boardId: string | null; boardName: string; isNewBoard: boolean }) => void;
  onRefresh: () => void;
}

export default function BoardPicker({
  boards,
  boardId,
  boardName,
  isNewBoard,
  suggested,
  onChange,
  onRefresh,
}: BoardPickerProps) {
  const value = isNewBoard ? NEW_BOARD : (boardId ?? '');

  return (
    <div className="field">
      <label htmlFor="board-select">
        Board
        {suggested && <span className="badge-plum">Gemini đề xuất: {suggested}</span>}
      </label>
      <div className={s.row}>
        <select
          id="board-select"
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            if (v === NEW_BOARD) {
              onChange({ boardId: null, boardName: isNewBoard ? boardName : '', isNewBoard: true });
            } else {
              const board = boards.find((b) => b.id === v);
              onChange({ boardId: v, boardName: board?.name ?? '', isNewBoard: false });
            }
          }}
        >
          <option value="" disabled>
            — chọn board —
          </option>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
          <option value={NEW_BOARD}>+ Board mới…</option>
        </select>
        <button type="button" className="btn btn-ghost" onClick={onRefresh} title="Tải lại board từ Pinterest">
          ↻
        </button>
      </div>
      {isNewBoard && (
        <input
          aria-label="Tên board mới"
          placeholder="Tên board mới (tạo lúc đăng pin)"
          value={boardName}
          onChange={(e) => onChange({ boardId: null, boardName: e.target.value, isNewBoard: true })}
        />
      )}
    </div>
  );
}
