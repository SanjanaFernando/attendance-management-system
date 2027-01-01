import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/app.js';
import { User, type UserDocument } from '../../../src/modules/users/user.model.js';
import { api } from '../../helpers/api.js';
import { bearer, tokenFor } from '../../helpers/auth.js';
import { testConfig } from '../../helpers/config.js';
import { useTestDatabase } from '../../helpers/db.js';
import { createAdmin, createUser } from '../../helpers/factories.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

/**
 * BR-12 under concurrency: the only two active admins remove each other at the same moment.
 * Both requests pass the last-admin pre-check (each sees two active admins) before either writes.
 * Without the post-write re-check, both would succeed and leave zero active admins.
 */
let adminA: UserDocument;
let adminB: UserDocument;

beforeEach(async () => {
  adminA = (await createAdmin({ email: 'a@lesstaxi.test' })).user;
  adminB = (await createAdmin({ email: 'b@lesstaxi.test' })).user;
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Makes the first `n` User.countDocuments calls wait until all `n` have started, then run for real.
 * That forces every request's pre-check to read before any request writes: the race, made deterministic.
 * Later calls (the post-write re-checks) run normally.
 */
function holdFirstCounts(n: number): void {
  const realCount = User.countDocuments.bind(User);
  let arrived = 0;
  let releaseAll!: () => void;
  const allArrived = new Promise<void>((resolve) => {
    releaseAll = resolve;
  });

  vi.spyOn(User, 'countDocuments').mockImplementation(((
    ...args: Parameters<typeof User.countDocuments>
  ) => {
    if (arrived >= n) return realCount(...args);
    arrived += 1;
    if (arrived === n) releaseAll();
    return allArrived.then(() => realCount(...args));
  }) as never);
}

const activeAdmins = () => User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' });
const errorCode = (body: unknown) => (body as { error: { code: string } }).error.code;

const deactivate = (by: UserDocument, target: UserDocument) =>
  api(app)
    .post(`/api/v1/employees/${target._id.toString()}/deactivate`)
    .set('Authorization', bearer(tokenFor(by, config)));

const patch = (by: UserDocument, target: UserDocument, body: object) =>
  api(app)
    .patch(`/api/v1/employees/${target._id.toString()}`)
    .set('Authorization', bearer(tokenFor(by, config)))
    .send(body);

describe('last active admin guard under concurrency (BR-12)', () => {
  it('two admins deactivating each other at once never leave zero active admins', async () => {
    holdFirstCounts(2);

    const responses = await Promise.all([deactivate(adminA, adminB), deactivate(adminB, adminA)]);

    expect(responses.map((r) => r.status)).not.toEqual([200, 200]);
    for (const res of responses.filter((r) => r.status !== 200)) {
      expect(res.status).toBe(409);
      expect(errorCode(res.body)).toBe('LAST_ADMIN');
    }
    vi.restoreAllMocks();
    expect(await activeAdmins()).toBeGreaterThanOrEqual(1);

    // A refused deactivation is fully undone: no half-deactivated admin is left behind.
    for (const user of await User.find({ role: 'ADMIN', status: 'ACTIVE' })) {
      expect(user.deactivatedAt).toBeNull();
      expect(user.deactivatedBy).toBeNull();
    }
  });

  it('two admins demoting each other at once never leave zero active admins', async () => {
    holdFirstCounts(2);

    const responses = await Promise.all([
      patch(adminA, adminB, { role: 'EMPLOYEE' }),
      patch(adminB, adminA, { role: 'EMPLOYEE' }),
    ]);

    expect(responses.map((r) => r.status)).not.toEqual([200, 200]);
    for (const res of responses.filter((r) => r.status !== 200)) {
      expect(res.status).toBe(409);
      expect(errorCode(res.body)).toBe('LAST_ADMIN');
    }
    vi.restoreAllMocks();
    expect(await activeAdmins()).toBeGreaterThanOrEqual(1);
  });

  it('a demotion whose other fields are rejected keeps the admin role (no partial update)', async () => {
    const { user: other } = await createUser({ email: 'taken@lesstaxi.test' });

    const res = await patch(adminA, adminB, { role: 'EMPLOYEE', email: other.email });

    expect(res.status).toBe(409);
    expect(errorCode(res.body)).toBe('DUPLICATE_EMAIL');
    const after = await User.findById(adminB._id).orFail();
    expect(after.role).toBe('ADMIN');
    expect(after.email).toBe('b@lesstaxi.test');
  });
});
