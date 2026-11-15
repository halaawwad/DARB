import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/types';

vi.mock('@/services/http/authService', () => ({ fetchMe: vi.fn(), requestLogin: vi.fn(), requestRegister: vi.fn() }));
vi.mock('@/services/secureStorage', () => ({ secureStorage: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock('@/services/storage', () => ({ appStorage: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock('@/store/preferencesStore', () => {
  const state = { role: undefined as string | undefined, setRole: (role?: string) => { state.role = role; } };
  return { usePreferencesStore: { getState: () => state } };
});

import { fetchMe, requestLogin } from '@/services/http/authService';
import { adminKeys, sessionScope } from '@/features/admin/hooks';
import { refreshUser, useAuthStore } from '@/store/authStore';

const user = (id: string, companyId: string): AuthUser => ({
  id, companyId, companyName: companyId, email: `${id}@x.com`, fullName: id,
  roleName: 'manager', role: 'manager', permissions: ['users:read'],
});

describe('auth session isolation', () => {
  beforeEach(() => {
    vi.mocked(fetchMe).mockReset();
    vi.mocked(requestLogin).mockReset();
    useAuthStore.setState({ status: 'signedOut', mode: undefined, token: undefined, user: undefined });
  });

  it('ignores a refresh that finishes after a newer login', async () => {
    useAuthStore.setState({ status: 'signedIn', mode: 'server', token: 'tokenA', user: user('a', 'companyA') });
    let finishOld!: (u: AuthUser) => void;
    vi.mocked(fetchMe).mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
    const staleRefresh = refreshUser();

    await useAuthStore.getState().signOut();
    vi.mocked(requestLogin).mockResolvedValueOnce('tokenB');
    vi.mocked(fetchMe).mockResolvedValueOnce(user('b', 'companyB'));
    await useAuthStore.getState().signIn({ email: 'b@x.com', password: 'x' });

    finishOld(user('a', 'companyA'));
    await staleRefresh;
    expect(useAuthStore.getState().user?.id).toBe('b');
    expect(useAuthStore.getState().token).toBe('tokenB');
  });

  it('keeps admin cache entries separate for every company and user', () => {
    const scopeA = sessionScope(user('a', 'companyA'));
    const scopeB = sessionScope(user('b', 'companyB'));
    expect(adminKeys.employees(scopeA)).not.toEqual(adminKeys.employees(scopeB));
    expect(adminKeys.roles(scopeA)).not.toEqual(adminKeys.roles(scopeB));
    expect(sessionScope(undefined)).not.toBe(scopeA);
  });
});