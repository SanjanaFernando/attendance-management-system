/**
 * Single source of server time. Every timestamp the system records (login time, attendance check-in and
 * check-out) comes from here, never from the client. Tests stub `clock.now` to control time.
 */
export const clock = {
  now: (): Date => new Date(),
};
