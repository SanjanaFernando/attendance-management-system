import { describe, expect, it, vi } from 'vitest';
import { applyQuery } from '@/lib/use-api-resource';

describe('applyQuery', () => {
  it('reloads instead of setting when the filters did not change', () => {
    const setQuery = vi.fn();
    const reload = vi.fn();
    applyQuery(
      { from: '2026-12-01', to: '2026-12-31', page: 1, limit: 50 },
      { from: '2026-12-01', to: '2026-12-31', employeeId: undefined, page: 1, limit: 50 },
      setQuery,
      reload,
    );
    expect(reload).toHaveBeenCalledOnce();
    expect(setQuery).not.toHaveBeenCalled();
  });

  it('sets the new query when a filter changed', () => {
    const setQuery = vi.fn();
    const reload = vi.fn();
    const next = {
      from: '2026-12-01',
      to: '2026-12-31',
      department: 'Finance',
      page: 1,
      limit: 50,
    };
    applyQuery(
      { from: '2026-12-01', to: '2026-12-31', page: 1, limit: 50 },
      next,
      setQuery,
      reload,
    );
    expect(setQuery).toHaveBeenCalledWith(next);
    expect(reload).not.toHaveBeenCalled();
  });

  it('treats returning to page 1 as a change', () => {
    const setQuery = vi.fn();
    const reload = vi.fn();
    applyQuery({ page: 3, limit: 20 }, { page: 1, limit: 20 }, setQuery, reload);
    expect(setQuery).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });
});
