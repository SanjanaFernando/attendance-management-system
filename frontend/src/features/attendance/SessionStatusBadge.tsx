import { StatusBadge } from '@/components/app/StatusBadge';
import type { AttendanceSessionDTO } from '@/lib/types';

const CLOSED_BY: Record<string, string> = {
  EMPLOYEE: 'Checked out',
  ADMIN: 'Closed by admin',
  DEACTIVATION: 'Closed on deactivation',
};

export function SessionStatusBadge({ session }: { session: AttendanceSessionDTO }) {
  if (session.status === 'OPEN') {
    return (
      <StatusBadge tone="success" dot>
        In progress
      </StatusBadge>
    );
  }
  // Closed by someone other than the employee is worth noticing in a list.
  const unusual = session.closeReason !== 'EMPLOYEE';
  return (
    <StatusBadge tone={unusual ? 'warning' : 'neutral'}>
      {CLOSED_BY[session.closeReason ?? 'EMPLOYEE']}
    </StatusBadge>
  );
}
