import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import PasswordInput from '@/components/auth/PasswordInput';
import PasswordStrength from '@/components/auth/PasswordStrength';
import HeadingPair from '@/components/shared/HeadingPair';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { getPasswordError } from '@/lib/passwordValidation';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { showToast } from '@/lib/toast';
import {
  useChangePasswordMutation,
  useDeactivateMeMutation,
} from '@/queries/useUsers';

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data
    ?.message ?? fallback;

/**
 * Password and account-lifecycle sections composed into Profile & Account.
 */
export default function SecurityTab() {
  const { currentUser, logout, refreshUser } = useSynkazoAuth();
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const hasPassword = currentUser?.hasPassword !== false;
  const changePasswordMutation = useChangePasswordMutation();
  const deactivateMeMutation = useDeactivateMeMutation();
  const { confirm } = useConfirmDialog();

  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' });

  const handleChangePassword = async () => {
    if (hasPassword && !pwForm.current) {
      showToast.error('Enter your current password');
      return;
    }
    const passwordError = getPasswordError(pwForm.newPw);
    if (passwordError) {
      showToast.error(passwordError);
      return;
    }
    if (pwForm.newPw !== pwForm.confirm) {
      showToast.error('Passwords do not match');
      return;
    }
    try {
      await changePasswordMutation.mutateAsync({
        ...(hasPassword ? { currentPassword: pwForm.current } : {}),
        newPassword: pwForm.newPw,
      });
      await refreshUser();
      showToast.success(hasPassword ? 'Password changed.' : 'Password set.');
      setPwForm({ current: '', newPw: '', confirm: '' });
    } catch (err) {
      showToast.error(errorMessage(err, 'Failed to change password'));
    }
  };

  const handleDeleteAccount = () => {
    confirm({
      variant: 'danger',
      title: 'Delete your account?',
      requireType: 'DELETE',
      description: `You will be signed out immediately. An administrator can restore your account later.${currentUser?.role === 'super_admin' ? '' : ' Jobs you created will be paused.'}`,
      confirmLabel: 'Delete Account',
      onConfirm: async () => {
        try {
          await deactivateMeMutation.mutateAsync();
          logout();
        } catch (err) {
          showToast.error(errorMessage(err, 'Failed to delete account'));
          throw err;
        }
      },
    });
  };

  return (
    <>
      <Card className="h-full">
        <CardHeader visualLevel="section">
          <CardTitle className="flex items-center gap-2">
            <Lock className="text-muted-foreground size-4" /> Password &
            Security
          </CardTitle>
          <CardDescription>
            {hasPassword
              ? 'Protect your account with a strong, unique password.'
              : 'Set a password to also sign in with your email address.'}
          </CardDescription>
          {hasPassword && (
            <Badge
              size="md"
              className="bg-success/10 text-success mt-2 gap-1.5"
            >
              <ShieldCheck className="size-3.5" /> Account protected
            </Badge>
          )}
        </CardHeader>
        <CardContent>
          <FieldGroup>
            {hasPassword && (
              <Field>
                <FieldLabel htmlFor="current-pw" required>
                  Current Password
                </FieldLabel>
                <PasswordInput
                  id="current-pw"
                  value={pwForm.current}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, current: e.target.value }))
                  }
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="new-pw" required>
                {hasPassword ? 'New Password' : 'Password'}
              </FieldLabel>
              <PasswordInput
                id="new-pw"
                value={pwForm.newPw}
                onChange={(e) =>
                  setPwForm((f) => ({ ...f, newPw: e.target.value }))
                }
                placeholder="••••••••"
                autoComplete="new-password"
              />
              <PasswordStrength password={pwForm.newPw} />
            </Field>
            <Field>
              <FieldLabel htmlFor="confirm-pw" required>
                {hasPassword ? 'Confirm New Password' : 'Confirm Password'}
              </FieldLabel>
              <PasswordInput
                id="confirm-pw"
                value={pwForm.confirm}
                onChange={(e) =>
                  setPwForm((f) => ({ ...f, confirm: e.target.value }))
                }
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </Field>
            <Button
              className="w-fit"
              onClick={handleChangePassword}
              loading={changePasswordMutation.isPending}
            >
              {hasPassword ? 'Change Password' : 'Set Password'}
            </Button>
          </FieldGroup>
        </CardContent>
      </Card>

      {!isSuperAdmin && (
        <Card className="border-destructive/30 lg:col-span-2">
          <CardHeader visualLevel="section">
            <CardTitle className="text-destructive flex items-center gap-2">
              <ShieldAlert className="size-4" /> Danger Zone
            </CardTitle>
            <CardDescription>Manage access to your account.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="border-destructive/20 bg-destructive/5 flex flex-col gap-3 rounded-3xl border p-4 sm:flex-row sm:items-center sm:justify-between">
              <HeadingPair
                level="h3"
                visualLevel="item"
                title="Delete Account"
                subtitle="Sign out and remove your account. An administrator can restore it later."
              />
              <Button
                className="w-fit shrink-0"
                variant="destructive"
                onClick={handleDeleteAccount}
                loading={deactivateMeMutation.isPending}
              >
                Delete Account
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
