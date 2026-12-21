import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from './queryKeys';

import { authApi } from '@/api/auth';
import type { UpdateUserPayload } from '@/api/users';
import { usersApi } from '@/api/users';
import type { User } from '@/types';

/**
 * Lists platform users. Pass `organisationId` from any page meant to show one org's team
 * (e.g. the Organisation tab) — without it, a super_admin caller gets every user on the
 * platform (see UsersController.findAll), which is correct for platform-wide admin tooling
 * but was being used by mistake for org-scoped member lists (item 42).
 */
export function useUsersQuery(organisationId?: string) {
  return useQuery({
    queryKey: organisationId
      ? [...queryKeys.users.all, organisationId]
      : queryKeys.users.all,
    queryFn: () => usersApi.listUsers(organisationId),
  });
}

export function useUpdateUserMutation(organisationId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateUserPayload }) =>
      usersApi.updateUser(id, data),
    onSuccess: async (_data, { id }) => {
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: queryKeys.users.all }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.users.projectAccess(id),
        }),
      ];
      if (organisationId) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: queryKeys.superAdmin.members.all(organisationId),
          }),
        );
      }
      await Promise.all(invalidations);
    },
  });
}

export function useUserProjectAccessQuery(
  userId: string | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.users.projectAccess(userId ?? ''),
    queryFn: () => usersApi.getUserProjectAccess(userId!),
    enabled: !!userId && (options?.enabled ?? true),
  });
}

export function useUpdateMeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<User>) => usersApi.updateMe(data),
    // Keeps any member list showing this user in step. `currentUser` itself
    // lives in SynkazoAuthProvider's own state rather than the query cache, so
    // callers that render it also await refreshUser() — without that, a saved
    // value only reappeared after a full reload.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
    },
  });
}

export function useChangePasswordMutation() {
  return useMutation({
    mutationFn: (payload: { currentPassword?: string; newPassword: string }) =>
      authApi.changePassword(payload),
  });
}

export function useResetPasswordByAdminMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword?: string }) =>
      usersApi.resetPassword(id, newPassword),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
    },
  });
}

export function useMyOwnershipSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.users.ownershipSummary,
    queryFn: usersApi.getMyOwnershipSummary,
    enabled: false,
  });
}

export function useDeactivateMeMutation() {
  return useMutation({
    mutationFn: () => usersApi.deactivateMe(),
  });
}

export function useDeleteUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      usersApi.deleteUser(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.superAdmin.trash.all,
      });
    },
  });
}
