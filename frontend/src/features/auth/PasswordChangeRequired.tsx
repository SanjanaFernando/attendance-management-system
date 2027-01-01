'use client';

import { CarTaxiFront, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { UserDTO } from '@/lib/types';
import { ChangePasswordForm } from './ChangePasswordForm';

/**
 * Shown instead of the app while the user still has an admin-set temporary password (FR-AUTH-07).
 * The API refuses every other request with 403 PASSWORD_CHANGE_REQUIRED, so this screen is for
 * usability only. Once the password is changed the store clears the flag and the normal app appears.
 */
export function PasswordChangeRequired({
  user,
  onSignOut,
}: {
  user: UserDTO;
  onSignOut: () => void;
}) {
  const firstName = user.fullName.split(' ')[0] ?? user.fullName;

  return (
    <main
      id="main-content"
      className="flex flex-1 items-center justify-center px-4 py-12"
      aria-labelledby="password-change-title"
    >
      <div className="w-full max-w-md duration-300 ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand text-brand-foreground">
            <CarTaxiFront aria-hidden="true" className="size-5" />
          </span>
          <p className="mt-4 text-sm font-semibold text-brand">LessTaxi</p>
          <h1
            id="password-change-title"
            className="mt-1 text-2xl font-semibold tracking-tight text-foreground"
          >
            Set your new password
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Welcome, {firstName}. You signed in with a temporary password from your administrator.
            Choose your own password to continue.
          </p>
        </div>
        <Card className="gap-0 p-6">
          <ChangePasswordForm
            temporary
            onChanged={() => toast.success('Password changed. You’re all set.')}
          />
        </Card>
        <div className="mt-6 flex justify-center">
          <Button type="button" variant="ghost" size="sm" onClick={onSignOut}>
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </div>
    </main>
  );
}
