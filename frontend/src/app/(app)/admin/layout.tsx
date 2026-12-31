import { RequireRole } from '@/features/auth/RequireRole';

/** Every /admin/* page is for administrators only. */
export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  return <RequireRole role="ADMIN">{children}</RequireRole>;
}
