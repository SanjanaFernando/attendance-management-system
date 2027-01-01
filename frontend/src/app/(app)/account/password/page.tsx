import { KeyRound } from 'lucide-react';
import { PageHeader } from '@/components/app/PageHeader';
import { Card } from '@/components/ui/card';
import { ChangePasswordForm } from '@/features/auth/ChangePasswordForm';

/** Change own password (FR-UI-07). Available to every signed-in user. */
export default function ChangePasswordPage() {
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <PageHeader
        title="Change password"
        description="Changing your password signs you out everywhere else."
      />
      <Card className="gap-5 p-6">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-info-soft text-primary"
          >
            <KeyRound className="size-4" />
          </span>
          <p className="text-sm text-muted-foreground">
            Enter your current password, then choose a new one. You stay signed in on this device.
          </p>
        </div>
        <ChangePasswordForm />
      </Card>
    </div>
  );
}
