import { ShieldCheck } from 'lucide-react';
import { StatusBadge } from '@/components/app/StatusBadge';
import type { Role, UserStatus } from '@/lib/types';

export function UserStatusBadge({ status }: { status: UserStatus }) {
  return status === 'ACTIVE' ? (
    <StatusBadge tone="success" dot>
      Active
    </StatusBadge>
  ) : (
    <StatusBadge tone="neutral" dot>
      Inactive
    </StatusBadge>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return role === 'ADMIN' ? (
    <StatusBadge tone="info">
      <ShieldCheck aria-hidden="true" />
      Admin
    </StatusBadge>
  ) : (
    <span className="text-xs text-muted-foreground">Employee</span>
  );
}
