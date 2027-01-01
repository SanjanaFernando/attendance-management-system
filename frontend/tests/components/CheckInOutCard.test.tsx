import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CurrentAttendance } from '@/features/attendance/attendance-api';
import { CheckInOutCard } from '@/features/attendance/CheckInOutCard';
import type { AttendanceSessionDTO } from '@/lib/types';
import { apiError, json, makeUser, renderWithApi, type Responder, signedIn } from './render';

const NOW = new Date('2026-03-02T09:00:00.000Z');

const openSession: AttendanceSessionDTO = {
  id: 's1',
  employeeId: 'u1',
  workDate: '2026-03-02',
  // 1 h 5 min 9 s before NOW.
  checkInAt: '2026-03-02T07:54:51.000Z',
  checkOutAt: null,
  status: 'OPEN',
  durationSeconds: null,
  closeReason: null,
};

const current = (open: AttendanceSessionDTO | null): CurrentAttendance => ({
  openSession: open,
  today: { workDate: '2026-03-02', sessions: open ? 1 : 0, totalSeconds: 0 },
});

async function setup(open: AttendanceSessionDTO | null, respond?: Responder) {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
  const onChanged = vi.fn();
  const r = renderWithApi(<CheckInOutCard current={current(open)} onChanged={onChanged} />, {
    user: makeUser(),
    respond,
  });
  await signedIn(r.store);
  return { ...r, onChanged };
}

describe('<CheckInOutCard>', () => {
  it('shows the check-in button when there is no open session', async () => {
    await setup(null);
    expect(screen.getByText('Not checked in')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check in' })).toBeTruthy();
  });

  it('shows the elapsed time and the check-out button while a session is open', async () => {
    await setup(openSession);
    expect(screen.getByText('Checked in')).toBeTruthy();
    expect(await screen.findByText('1:05:09')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check out' })).toBeTruthy();
  });

  it('checks in, then asks the parent to reload the server state', async () => {
    const { requests, onChanged } = await setup(null, () =>
      json(201, { data: { ...openSession } }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(requests).toEqual([
      expect.objectContaining({ method: 'POST', path: '/attendance/check-in', body: undefined }),
    ]);
  });

  it('disables the button while the request is in flight, so a double click sends one request', async () => {
    let release!: (r: Response) => void;
    const { requests, onChanged } = await setup(
      null,
      () => new Promise<Response>((resolve) => (release = resolve)),
    );

    const button = screen.getByRole('button', { name: 'Check in' });
    fireEvent.click(button);
    const busy = await screen.findByRole('button', { name: 'Checking in…' });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(busy);
    fireEvent.click(busy);

    release(json(201, { data: openSession }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(requests).toHaveLength(1);
  });

  it('explains a 409 ALREADY_CHECKED_IN (another tab acted) and reloads', async () => {
    const { onChanged } = await setup(null, () =>
      apiError(409, 'ALREADY_CHECKED_IN', { openSession }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));

    expect(await screen.findByText(/already checked in \(perhaps from another tab\)/)).toBeTruthy();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('explains a 409 NO_OPEN_SESSION on check-out', async () => {
    await setup(openSession, () => apiError(409, 'NO_OPEN_SESSION'));
    fireEvent.click(screen.getByRole('button', { name: 'Check out' }));
    expect(await screen.findByText(/session was already closed/)).toBeTruthy();
  });

  it('shows a generic error for unexpected failures', async () => {
    await setup(null, () => apiError(500, 'INTERNAL_ERROR'));
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('warns about a session left open since an earlier day', async () => {
    await setup({ ...openSession, workDate: '2026-02-27', checkInAt: '2026-02-27T03:30:00.000Z' });
    expect(screen.getByText(/started on .* and is still open/)).toBeTruthy();
  });
});
