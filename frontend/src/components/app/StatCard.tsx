import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'blue' | 'teal' | 'green' | 'navy';

const ICON_TONES: Record<Tone, string> = {
  blue: 'bg-info-soft text-primary',
  teal: 'bg-teal/10 text-teal-text',
  green: 'bg-success-soft text-success-text',
  navy: 'bg-brand/8 text-brand',
};

/** A `<dl>` grid for StatCards. */
export function StatGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <dl className={cn('grid grid-cols-2 gap-3 lg:grid-cols-4', className)}>{children}</dl>;
}

/**
 * One figure with its label. Markup is `<dt>` immediately followed by `<dd>` (tests and screen readers
 * rely on it), so the icon and hint come after the value. Must be inside a `<dl>` (StatGrid).
 */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'blue',
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={cn('relative min-w-0 rounded-xl border bg-card p-4', className)}>
      <dt className={cn('text-[13px] font-medium text-muted-foreground', Icon && 'pr-9')}>
        {label}
      </dt>
      <dd className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
        {value}
      </dd>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {Icon && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-3.5 right-3.5 flex size-7 items-center justify-center rounded-md',
            ICON_TONES[tone],
          )}
        >
          <Icon className="size-4" />
        </span>
      )}
    </div>
  );
}
