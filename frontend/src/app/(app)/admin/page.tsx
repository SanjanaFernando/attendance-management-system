import Link from 'next/link';
import { TodayOverview } from '@/features/admin/TodayOverview';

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

export default function AdminHomePage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Admin</h1>
      <TodayOverview />
      <div className="grid gap-4 sm:grid-cols-3">
        {SECTIONS.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-300 hover:shadow"
          >
            <h2 className="text-base font-semibold text-slate-900">{s.title} →</h2>
            <p className="mt-2 text-sm text-slate-500">{s.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
