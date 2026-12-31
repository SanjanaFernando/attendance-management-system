import type { AttendanceSessionDTO } from '@/lib/types';

const CLOSED_BY: Record<string, string> = {
  EMPLOYEE: 'Checked out',
  ADMIN: 'Closed by admin',
  DEACTIVATION: 'Closed on deactivation',
};

export function SessionStatusBadge({ session }: { session: AttendanceSessionDTO }) {
  if (session.status === 'OPEN') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
        <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        In progress
      </span>
    );
  }
  const unusual = session.closeReason !== 'EMPLOYEE';
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        unusual
          ? 'bg-amber-50 text-amber-800 ring-amber-200'
          : 'bg-slate-50 text-slate-600 ring-slate-200'
      }`}
    >
      {CLOSED_BY[session.closeReason ?? 'EMPLOYEE']}
    </span>
  );
}
