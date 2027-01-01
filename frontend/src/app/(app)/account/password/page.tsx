import { ChangePasswordForm } from '@/features/auth/ChangePasswordForm';

/** Change own password (FR-UI-07). Available to every signed-in user. */
export default function ChangePasswordPage() {
  return (
    <div className="mx-auto max-w-md space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Change password</h1>
        <p className="mt-1 text-sm text-slate-500">
          Changing your password signs you out everywhere else.
        </p>
      </header>
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <ChangePasswordForm />
      </section>
    </div>
  );
}
