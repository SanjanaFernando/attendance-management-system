import { Inbox, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Shown instead of an empty list or table: what is missing and, optionally, what to do next. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center duration-200 motion-safe:animate-in motion-safe:fade-in-0',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="mb-1.5 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        <Icon className="size-5" />
      </span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
