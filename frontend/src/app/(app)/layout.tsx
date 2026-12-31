import { AppShell } from '@/features/auth/AppShell';

/** Every route in the (app) group requires a signed-in user. */
export default function SignedInLayout({ children }: LayoutProps<'/'>) {
  return <AppShell>{children}</AppShell>;
}
