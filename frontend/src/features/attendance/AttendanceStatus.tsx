import { cn } from '@/lib/utils';

/**
 * "Checked in" / "Not checked in" with a status dot. The colour eases between states; the dot never
 * pulses (no continuous animation next to the main action).
 */
export function AttendanceStatus({ checkedIn }: { checkedIn: boolean }) {
  return (
    <p
      className={cn(
        'inline-flex items-center gap-2 text-sm font-medium transition-colors duration-200',
        checkedIn ? 'text-success-text' : 'text-muted-foreground',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full transition-colors duration-200',
          checkedIn ? 'bg-success' : 'bg-slate-300',
        )}
      />
      {checkedIn ? 'Checked in' : 'Not checked in'}
    </p>
  );
}
