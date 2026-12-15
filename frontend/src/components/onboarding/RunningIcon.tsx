// A runner mid-stride, drawn like the lucide icons around it (24×24,
// stroked, round caps) — lucide has no running figure.
export default function RunningIcon({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="15.5" cy="4" r="2" />
      <path d="M13.5 8 11 14" />
      <path d="M7 10.5 10 8.5l3.5-.5 2.5 3 3 .5" />
      <path d="m11 14 3.5 2.5L13 21" />
      <path d="m11 14-2.5 4-4 .5" />
    </svg>
  );
}
