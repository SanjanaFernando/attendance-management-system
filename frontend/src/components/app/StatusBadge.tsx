import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONES: Record<StatusTone, string> = {
  success: 'bg-success-soft text-success-text border-success/25',
  warning: 'bg-warning-soft text-warning-text border-warning/30',
  danger: 'bg-destructive-soft text-destructive-text border-destructive/20',
  info: 'bg-info-soft text-primary border-primary/20',
  // slate-600 rather than muted-foreground: muted text on the muted fill would fall below 4.5:1.
  neutral: 'bg-secondary text-slate-600 border-border',
};

const DOTS: Record<StatusTone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-primary',
  neutral: 'bg-slate-400',
};

/** Small status pill. Colour is never the only signal: the label always says the status. */
export function StatusBadge({
  tone,
  dot = false,
  children,
  className,
}: {
  tone: StatusTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn('gap-1.5', TONES[tone], className)}>
      {dot && <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOTS[tone])} />}
      {children}
    </Badge>
  );
}
