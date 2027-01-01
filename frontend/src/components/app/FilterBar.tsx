import { Search } from 'lucide-react';
import type { FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * A filter form. Filters apply on submit (not while typing), so each change costs one request at most.
 */
export function FilterBar({
  onSubmit,
  hint,
  children,
  className,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className={cn('flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4', className)}
    >
      {children}
      {hint && <p className="w-full text-xs text-muted-foreground">{hint}</p>}
    </form>
  );
}

/** A labelled control inside a FilterBar. */
export function FilterField({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

/** Search box with a leading icon. */
export function SearchInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <div className={cn('relative', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input type="search" className="pl-8" {...props} />
    </div>
  );
}

/** From/To date inputs (native pickers: light, and familiar on phones). */
export function DateRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  required = false,
  idPrefix = 'range',
}: {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  required?: boolean;
  idPrefix?: string;
}) {
  return (
    <>
      <FilterField label="From" htmlFor={`${idPrefix}-from`}>
        <Input
          id={`${idPrefix}-from`}
          type="date"
          required={required}
          value={from}
          max={to || undefined}
          onChange={(e) => onFromChange(e.target.value)}
          className="w-auto"
        />
      </FilterField>
      <FilterField label="To" htmlFor={`${idPrefix}-to`}>
        <Input
          id={`${idPrefix}-to`}
          type="date"
          required={required}
          value={to}
          min={from || undefined}
          onChange={(e) => onToChange(e.target.value)}
          className="w-auto"
        />
      </FilterField>
    </>
  );
}
