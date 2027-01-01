/**
 * Centered status block for loading, redirecting and error states. A plain <div>, not <main>: it is
 * also rendered inside the signed-in shell's <main> (e.g. by RequireRole), and landmarks must not nest.
 */
export function FullPageMessage({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-sm text-center" role="status" aria-live="polite">
        <p className="text-base font-medium text-foreground">{title}</p>
        {children && <div className="mt-3 text-sm text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}
