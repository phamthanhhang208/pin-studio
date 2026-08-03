interface CounterProps {
  label: string;
  value: string;
  max: number;
}

/** Nhãn + số đếm + thanh tiến độ — số chuyển đỏ khi vượt 92% giới hạn. */
export default function Counter({ label, value, max }: CounterProps) {
  const pct = Math.min(100, (value.length / max) * 100);
  return (
    <div className="counter">
      <span className="lab">{label}</span>
      <span className="num" data-warn={value.length > max * 0.92 ? 'true' : 'false'}>
        {value.length}/{max}
      </span>
      <span className="bar">
        <i style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}
