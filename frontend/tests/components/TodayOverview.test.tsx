import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type TodayOverview as Overview } from '@/features/admin/admin-api';
import { TodayOverview } from '@/features/admin/TodayOverview';
import { apiError, json, makeUser, renderWithApi, type Responder, signedIn } from './render';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const overview: Overview = {
  workDate: '2026-03-02',
  activeEmployees: 48,
  attendedToday: 31,
  currentlyCheckedIn: [
    {
      employee: { id: 'e1', employeeCode: 'LT-0007', fullName: 'Ravi Kumar', status: 'ACTIVE' },
      sessionId: 'old-session',
      checkInAt: '2026-02-27T03:30:00.000Z',
      exceedsMaxDuration: true,
    },
    {
      employee: { id: 'e2', employeeCode: 'LT-0042', fullName: 'Asha Rao', status: 'ACTIVE' },
      sessionId: 'new-session',
      checkInAt: '2026-03-02T03:30:00.000Z',
      exceedsMaxDuration: false,
    },
  ],
};

/** Answers the confirmation dialog that replaced window.confirm (ADR-009). */
async function answerDialog(button: 'Force close' | 'Cancel') {
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByText(/will end at the current time/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}

async function setup(
  onForceClose: Responder = () => json(200, { data: { durationSeconds: 3600 } }),
) {
  let current = overview;
  const r = renderWithApi(<TodayOverview />, {
    user: makeUser({ role: 'ADMIN' }),
    respond: async (req) => {
      if (req.method === 'GET' && req.path === '/reports/today')
        return json(200, { data: current });
      const res = await onForceClose(req);
      if (res.ok)
        current = { ...overview, currentlyCheckedIn: overview.currentlyCheckedIn.slice(1) };
      return res;
    },
  });
  await signedIn(r.store);
  await screen.findByText('Ravi Kumar');
  return r;
}

const rowOf = (name: string) => screen.getByText(name).closest('li') as HTMLElement;

describe('<TodayOverview>', () => {
  it('shows the counts and who is checked in, oldest first, flagging forgotten sessions', async () => {
    await setup();

    expect(screen.getByText('Checked in now').nextSibling?.textContent).toBe('2');
    expect(screen.getByText('Attended today').nextSibling?.textContent).toBe('31');
    expect(screen.getByText('Active employees').nextSibling?.textContent).toBe('48');

    const items = within(screen.getByRole('list', { name: 'Currently checked in' })).getAllByRole(
      'listitem',
    );
    expect(items.map((li) => within(li).getByRole('link').textContent)).toEqual([
      'Ravi Kumar',
      'Asha Rao',
    ]);
    expect(within(rowOf('Ravi Kumar')).getByText('Open too long')).toBeTruthy();
    expect(within(rowOf('Ravi Kumar')).getByText(/on Fri, 27 Feb 2026/)).toBeTruthy();
    expect(within(rowOf('Asha Rao')).queryByText('Open too long')).toBeNull();
  });

  it('force-closes a session after confirmation, then reloads the overview', async () => {
    const { requests } = await setup();

    fireEvent.click(within(rowOf('Ravi Kumar')).getByRole('button', { name: 'Force close' }));
    expect(requests.filter((r) => r.method === 'POST')).toHaveLength(0);
    await answerDialog('Force close');

    expect(await screen.findByText(/Closed Ravi Kumar's session after 1h 00m/)).toBeTruthy();
    expect(requests).toContainEqual(
      expect.objectContaining({ method: 'POST', path: '/attendance/old-session/force-close' }),
    );
    await waitFor(() => expect(screen.queryByText('Ravi Kumar')).toBeNull());
  });

  it('does nothing when the confirmation is cancelled', async () => {
    const { requests } = await setup();

    fireEvent.click(within(rowOf('Asha Rao')).getByRole('button', { name: 'Force close' }));
    await answerDialog('Cancel');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(requests.filter((r) => r.method === 'POST')).toHaveLength(0);
  });

  it('explains when the employee had already checked out (409)', async () => {
    await setup(() => apiError(409, 'NO_OPEN_SESSION'));
    fireEvent.click(within(rowOf('Asha Rao')).getByRole('button', { name: 'Force close' }));
    await answerDialog('Force close');
    expect(await screen.findByText(/Asha Rao had already checked out/)).toBeTruthy();
  });

  it('shows an empty state', async () => {
    const r = renderWithApi(<TodayOverview />, {
      user: makeUser({ role: 'ADMIN' }),
      respond: () => json(200, { data: { ...overview, currentlyCheckedIn: [] } }),
    });
    await signedIn(r.store);
    expect(await screen.findByText('Nobody is checked in right now.')).toBeTruthy();
  });
});
