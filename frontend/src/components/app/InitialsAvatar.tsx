import { cn } from '@/lib/utils';

const TINTS = [
  'bg-blue-50 text-blue-700',
  'bg-teal-50 text-teal-700',
  'bg-indigo-50 text-indigo-700',
  'bg-sky-50 text-sky-800',
  'bg-slate-100 text-slate-700',
] as const;

const SIZES = { sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-12 text-base' } as const;

/** "Asha Rao" → "AR". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/**
 * Initials in a tinted circle (there are no profile photos). Decorative: the name is always shown next
 * to it. The tint is derived from the name, so a person keeps the same colour everywhere.
 */
export function InitialsAvatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none',
        SIZES[size],
        TINTS[hash % TINTS.length],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
