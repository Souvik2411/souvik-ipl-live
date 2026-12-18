const SIZES = {
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-10 w-10 text-[11px]',
  lg: 'h-12 w-12 text-xs',
};

export function TeamBadge({ short, size = 'md' }: { short: string; size?: keyof typeof SIZES }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-panel font-black tracking-wide text-white ${SIZES[size]}`}
    >
      {short}
    </span>
  );
}
