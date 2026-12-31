import type { Role, UserStatus } from '@/lib/types';

export function UserStatusBadge({ status }: { status: UserStatus }) {
  return status === 'ACTIVE' ? (
    <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
      Active
    </span>
  ) : (
    <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-300">
      Inactive
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return role === 'ADMIN' ? (
    <span className="inline-flex rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
      Admin
    </span>
  ) : (
    <span className="text-xs text-slate-500">Employee</span>
  );
}
