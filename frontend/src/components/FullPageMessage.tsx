/** Centered status block for loading, redirecting and error states. */
export function FullPageMessage({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-sm text-center" role="status" aria-live="polite">
        <p className="text-base font-medium text-slate-700">{title}</p>
        {children && <div className="mt-4 text-sm text-slate-500">{children}</div>}
      </div>
    </main>
  );
}
