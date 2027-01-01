import { redirect } from 'next/navigation';

/** The admin home was merged into /dashboard; keep old links and bookmarks working. */
export default function AdminHomePage() {
  redirect('/dashboard');
}
