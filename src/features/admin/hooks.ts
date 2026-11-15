import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminService,
  type EmployeeCreateInput,
  type EmployeeUpdateInput,
} from '@/services/http/adminService';
import { refreshUser, useAuthStore } from '@/store/authStore';
import type { AuthUser } from '@/types';

/** Cache entries are keyed by company and user, so one account is never served another account's cached data. */
export function sessionScope(user: AuthUser | undefined): string {
  return user ? `${user.companyId}:${user.id}` : 'signed-out';
}

const useSessionScope = () => useAuthStore((s) => sessionScope(s.user));

export const adminKeys = {
  all: ['admin'] as const,
  employees: (scope: string) => ['admin', scope, 'employees'] as const,
  roles: (scope: string) => ['admin', scope, 'roles'] as const,
};

/** `enabled` stays false in demo mode (no token) or without the permission. */
export function useEmployees(enabled = true) {
  const scope = useSessionScope();
  return useQuery({ queryKey: adminKeys.employees(scope), queryFn: () => adminService.listEmployees(), enabled });
}

export function useRoleList(enabled = true) {
  const scope = useSessionScope();
  return useQuery({ queryKey: adminKeys.roles(scope), queryFn: () => adminService.listRoles(), enabled });
}

function useRefreshAdminData() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: adminKeys.all });
}

export function useCreateEmployee() {
  const refresh = useRefreshAdminData();
  return useMutation({
    mutationFn: (input: EmployeeCreateInput) => adminService.createEmployee(input),
    onSuccess: refresh,
  });
}

export function useUpdateEmployee() {
  const refresh = useRefreshAdminData();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: EmployeeUpdateInput }) => adminService.updateEmployee(id, input),
    onSuccess: refresh,
  });
}

export function useUpdateRolePermissions() {
  const refresh = useRefreshAdminData();
  return useMutation({
    mutationFn: ({ id, permissions }: { id: string; permissions: string[] }) =>
      adminService.updateRolePermissions(id, permissions),
    onSuccess: async () => {
      await refresh();
      // If the edited role is your own, your cached buttons update right away.
      void refreshUser();
    },
  });
}