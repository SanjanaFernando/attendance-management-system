import Link from 'next/link';
import { TodayOverview } from './TodayOverview';

const SECTIONS = [
  {
    href: '/admin/employees',
    title: 'Employees',
    text: 'Add employees, edit their details and deactivate leavers.',
  },
  {
    href: '/admin/attendance',
    title: 'Attendance',
    text: 'Browse everyone’s check-ins and check-outs by employee, date and status.',
  },
  {
    href: '/admin/reports',
    title: 'Reports',
    text: 'Worked time per employee per day, with open and forgotten sessions flagged.',
  },
] as const;

/**
 * The admin part of the dashboard: the team's Today overview (with force-close) and links to the
 * admin pages. Shown only to admins; the API enforces access either way.
 */
export function AdminPanel() {
  return (
    <section aria-labelledby="admin-heading" className="space-y-4">
      <h2 id="admin-heading" className="text-lg font-semibold text-slate-900">
        Team
      </h2>
      <TodayOverview />
      <div className="grid gap-4 sm:grid-cols-3">
        {SECTIONS.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-300 hover:shadow"
          >
            <h3 className="text-base font-semibold text-slate-900">{s.title} →</h3>
            <p className="mt-2 text-sm text-slate-500">{s.text}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
