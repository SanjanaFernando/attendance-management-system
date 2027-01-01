import { CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'error' | 'warning' | 'info' | 'success';

const TONES: Record<Tone, { className: string; icon: LucideIcon }> = {
  error: {
    className: 'border-destructive/25 bg-destructive-soft text-destructive-text',
    icon: CircleAlert,
  },
  warning: {
    className: 'border-warning/30 bg-warning-soft text-warning-text',
    icon: TriangleAlert,
  },
  info: { className: 'border-primary/20 bg-info-soft text-brand', icon: Info },
  success: {
    className: 'border-success/30 bg-success-soft text-success-text',
    icon: CircleCheck,
  },
};

/**
 * Inline message next to the thing it is about. Errors are `role="alert"`, the rest `role="status"`.
 * The icon is decorative, so the element's text is exactly the message (and the action, if any).
 */
export function Alert({
  tone = 'info',
  children,
  action,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const { className: toneClass, icon: Icon } = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-4 py-3 text-sm duration-200 motion-safe:animate-in motion-safe:fade-in-0',
        toneClass,
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
