interface CharCounterProps {
  value: string;
  limit: number;
}

export default function CharCounter({ value, limit }: CharCounterProps) {
  const over = value.length > limit;
  const near = value.length > limit * 0.92;
  const cls = over ? 'counter counter-over' : near ? 'counter counter-warn' : 'counter';
  return (
    <span className={cls} aria-live="polite">
      {value.length}/{limit}
    </span>
  );
}
