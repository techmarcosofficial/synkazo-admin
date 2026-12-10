import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { showToast } from '@/lib/toast';
import { useUpdateUserMutation } from '@/queries/useUsers';
import type { User } from '@/types';

/**
 * Confirm-then-toggle a member's access. Shared by the Members and Invitations
 * tabs. Soft-deletes preserve audit history and let an admin restore the member.
 */
export function useSetMemberActive() {
  const { confirm } = useConfirmDialog();
  const updateUserMutation = useUpdateUserMutation();

  const setMemberActive = (member: User, active: boolean) => {
    const who = member.fullName || member.email;
    confirm({
      variant: active ? 'info' : 'danger',
      title: active ? `Restore ${who}?` : `Delete ${who}?`,
      description: active
        ? 'They will regain access to this organisation.'
        : 'They will lose access to this organisation, and any projects or jobs they created will be paused.',
      confirmLabel: active ? 'Yes, restore' : 'Yes, delete',
      onConfirm: async () => {
        try {
          await updateUserMutation.mutateAsync({
            id: member.id,
            data: { isActive: active },
          });
          showToast.success(
            active ? 'Member restored.' : 'Member deleted.',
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

  return { setMemberActive, isPending: updateUserMutation.isPending };
}
