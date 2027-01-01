import { Suspense } from 'react';
import { EmployeeDetail, EmployeeDetailSkeleton } from '@/features/employees/EmployeeDetail';

/**
 * The id is only known at request time (no generateStaticParams), so with Cache Components it must be
 * read inside a Suspense boundary; the rest of the page shell stays prerendered.
 */
export default function EmployeePage({ params }: PageProps<'/admin/employees/[id]'>) {
  return (
    <Suspense fallback={<EmployeeDetailSkeleton />}>
      {params.then(({ id }) => (
        <EmployeeDetail id={id} />
      ))}
    </Suspense>
  );
}
