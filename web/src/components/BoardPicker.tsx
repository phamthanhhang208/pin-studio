import { FolderPlus, Pencil } from 'lucide-react';
import { useState } from 'react';
import type { Board } from '../lib/types';
import s from './BoardPicker.module.css';

const NEW_BOARD = '__new__';

export interface BoardChoice {
  boardId: string | null;
  boardName: string;
  isNewBoard: boolean;
  newBoardDesc: string;
}

interface BoardPickerProps {
  boards: Board[];
  value: BoardChoice;
  /** Lý do Gemini chọn/đề xuất — chỉ hiển thị */
  reason: string;
  onChange: (v: BoardChoice) => void;
}

export default function BoardPicker({ boards, value, reason, onChange }: BoardPickerProps) {
  const [editing, setEditing] = useState(false);
  const { boardId, boardName, isNewBoard, newBoardDesc } = value;

  return (
    <div className={`${s.box}${isNewBoard ? ` ${s.isNew}` : ''}`}>
      <div className={s.head}>
        <span className="lab">
          {isNewBoard ? (
            <>
              <FolderPlus size={12} /> Gemini đề xuất board mới
            </>
          ) : (
            'Board'
          )}
        </span>
        <button type="button" className="btn-icon" onClick={() => setEditing((v) => !v)} aria-label="Sửa board">
          <Pencil size={13} />
        </button>
      </div>

      {editing ? (
        <>
          <select
            className="input"
            aria-label="Chọn board"
            value={isNewBoard ? NEW_BOARD : (boardId ?? '')}
            onChange={(e) => {
              const v = e.target.value;
              if (v === NEW_BOARD) {
                onChange({ ...value, boardId: null, isNewBoard: true });
              } else {
                const board = boards.find((b) => b.id === v);
                onChange({ boardId: v, boardName: board?.name ?? '', isNewBoard: false, newBoardDesc: '' });
              }
            }}
          >
            <option value="" disabled>
              — chọn board —
            </option>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {typeof b.pin_count === 'number' ? ` (${b.pin_count})` : ''}
              </option>
            ))}
            <option value={NEW_BOARD}>+ Tạo board mới…</option>
          </select>
          {isNewBoard && (
            <>
              <input
                className="input"
                value={boardName}
                placeholder="Tên board"
                aria-label="Tên board mới"
                onChange={(e) => onChange({ ...value, boardName: e.target.value })}
              />
              <input
                className="input"
                value={newBoardDesc}
                placeholder="Mô tả board — chỗ này ăn keyword rất tốt"
                aria-label="Mô tả board mới"
                onChange={(e) => onChange({ ...value, newBoardDesc: e.target.value })}
              />
            </>
          )}
        </>
      ) : (
        <>
          <p className={s.name}>{boardName || '(chưa chọn board)'}</p>
          {isNewBoard && newBoardDesc && <p className={s.desc}>{newBoardDesc}</p>}
          {reason && <p className={s.reason}>{reason}</p>}
        </>
      )}
    </div>
  );
}
