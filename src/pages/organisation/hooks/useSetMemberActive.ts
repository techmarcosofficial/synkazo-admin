import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { showToast } from '@/lib/toast';
import {
  useDeleteUserMutation,
  useUpdateUserMutation,
} from '@/queries/useUsers';
import type { User } from '@/types';

/**
 * Confirm-then-toggle a member's access. Shared by the Members and Invitations
 * tabs. Delete moves the member to the platform Trash; inactive members can be reactivated.
 */
export function useSetMemberActive() {
  const { confirm } = useConfirmDialog();
  const updateUserMutation = useUpdateUserMutation();
  const deleteUserMutation = useDeleteUserMutation();

  const setMemberActive = (member: User, active: boolean) => {
    const who = member.fullName || member.email;
    confirm({
      variant: active ? 'info' : 'danger',
      title: active ? `Reactivate ${who}?` : `Delete ${who}?`,
      description: active
        ? 'They will regain access to this organisation.'
        : 'They will lose access to this organisation, and any projects or jobs they created will be paused.',
      confirmLabel: active ? 'Yes, reactivate' : 'Yes, delete',
      onConfirm: async () => {
        try {
          if (active) {
            await updateUserMutation.mutateAsync({
              id: member.id,
              data: { isActive: true },
            });
          } else {
            await deleteUserMutation.mutateAsync({ id: member.id });
          }
          showToast.success(
            active ? 'Member reactivated.' : 'Member moved to Trash.',
          );
        } catch (err) {
          const e = err as { response?: { data?: { message?: string } } };
          showToast.error(
            e?.response?.data?.message ?? 'Something went wrong.',
          );
        }
      },
    });
  };

  return {
    setMemberActive,
    isPending: updateUserMutation.isPending || deleteUserMutation.isPending,
  };
}
