import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { LoadingState, TableSkeleton } from './LoadingState';

/**
 * The frame around a server-paginated table: a skeleton until the first response, an empty state when
 * there are no rows, the table (dimmed while a new page or filter loads, previous rows kept), and a
 * footer such as Pagination.
 */
export function DataTable({
  ready,
  loading,
  empty,
  footer,
  skeletonColumns = 5,
  children,
  className,
}: {
  /** The first response has arrived. */
  ready: boolean;
  loading: boolean;
  /** Rendered instead of the table when there are no rows. */
  empty?: React.ReactNode;
  footer?: React.ReactNode;
  skeletonColumns?: number;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('gap-0 overflow-hidden py-0', className)} aria-busy={loading}>
      {!ready ? (
        <LoadingState>
          <TableSkeleton columns={skeletonColumns} />
        </LoadingState>
      ) : empty ? (
        empty
      ) : (
        <>
          <div className={cn('transition-opacity duration-200', loading && 'opacity-60')}>
            {children}
          </div>
          {footer && <div className="border-t px-4 py-3">{footer}</div>}
        </>
      )}
    </Card>
  );
}
