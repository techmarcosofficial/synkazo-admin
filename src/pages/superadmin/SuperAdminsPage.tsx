import { Plus, Shield, ShieldAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import LifecycleConfirmDialog from './lifecycle/LifecycleConfirmDialog';
import PeopleDirectory, {
  comparePeople,
  type PeopleSortKey,
  type PersonView,
} from './people/PeopleDirectory';

import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import ManagementToolbar from '@/components/shared/ManagementToolbar';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { usePagination } from '@/hooks/usePagination';
import { useSort } from '@/hooks/useSort';
import { createIdempotencyKey } from '@/lib/idempotency';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { showToast } from '@/lib/toast';
import {
  useCreateSuperAdminMutation,
  useDeactivateSuperAdminMutation,
  useReactivateSuperAdminMutation,
  useSuperAdminDirectoryQuery,
} from '@/queries/useSuperAdmin';
import type { SuperAdminDirectoryEntry } from '@/types';

// CAP-006 / CAP-007 — Super Admin directory. Create captures a transient
// initial password + reason; deactivate requires typed-email confirm +
// reason; reactivate reason-only.

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } } };
  return e?.response?.data?.message ?? 'The request failed. Try again.';
}

const MIN_REASON = 10;
const MIN_PASSWORD = 12;

interface CreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmit: (values: {
    email: string;
    fullName: string;
    initialPassword: string;
    reason: string;
  }) => void;
}

function CreateSuperAdminDialog({
  open,
  onOpenChange,
  isSubmitting,
  errorMessage,
  onSubmit,
}: CreateDialogProps) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const nameOk = fullName.trim().length > 0;
  const pwOk = password.length >= MIN_PASSWORD;
  const reasonOk = reason.trim().length >= MIN_REASON;
  const canSubmit = emailOk && nameOk && pwOk && reasonOk && !isSubmitting;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setEmail('');
          setFullName('');
          setPassword('');
          setReason('');
        }
        onOpenChange(o);
      }}
    >
      <DialogContent className="grid-cols-[minmax(0,1fr)] [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Create super admin</DialogTitle>
          <DialogDescription>
            The invitee signs in with this email + password immediately. Share
            the password through a secure channel; it is not stored in plaintext
            server-side.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sa-email">Email</Label>
            <Input
              id="sa-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sa-name">Full name</Label>
            <Input
              id="sa-name"
              autoComplete="off"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sa-password">Initial password</Label>
            <Input
              id="sa-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="text-muted-foreground text-xs">
              Min {MIN_PASSWORD} characters.
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sa-reason">Reason</Label>
            <Textarea
              id="sa-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="field-sizing-fixed min-w-0 [overflow-wrap:anywhere]"
            />
            <div className="text-muted-foreground text-xs">
              {reason.trim().length}/{MIN_REASON} characters
            </div>
          </div>
          {errorMessage ? (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            disabled={!canSubmit}
            onClick={() =>
              onSubmit({
                email: email.trim().toLowerCase(),
                fullName: fullName.trim(),
                initialPassword: password,
                reason: reason.trim(),
              })
            }
          >
            {isSubmitting ? 'Creating…' : 'Create super admin'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function SuperAdminsPage() {
  const { currentUser } = useSynkazoAuth();
  const query = useSuperAdminDirectoryQuery();
  const createMutation = useCreateSuperAdminMutation();
  const deactivateMutation = useDeactivateSuperAdminMutation();
  const reactivateMutation = useReactivateSuperAdminMutation();

  const [createOpen, setCreateOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] =
    useState<SuperAdminDirectoryEntry | null>(null);
  const [reactivateTarget, setReactivateTarget] =
    useState<SuperAdminDirectoryEntry | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');

  const rows = useMemo(() => query.data ?? [], [query.data]);
  const activeCount = rows.filter((r) => r.isActive).length;
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (!needle ||
          row.fullName.toLowerCase().includes(needle) ||
          row.email.toLowerCase().includes(needle)) &&
        (status === 'all' ||
          (status === 'active' ? row.isActive : !row.isActive)),
    );
  }, [rows, search, status]);
  const people: PersonView[] = filtered.map((row) => {
    const cannotDeactivate = row.id === currentUser?.id || activeCount <= 1;
    return {
      id: row.id,
      name: row.fullName,
      email: row.email,
      role: 'Super Admin',
      organisation: 'Platform',
      isActive: row.isActive,
      createdAt: row.createdAt,
      actions: row.isActive ? (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          onClick={() => setDeactivateTarget(row)}
          disabled={cannotDeactivate}
          title={
            row.id === currentUser?.id
              ? 'You cannot delete your own account'
              : activeCount <= 1
                ? 'At least one active super admin is required'
                : undefined
          }
        >
          <ShieldAlert className="size-3.5" aria-hidden /> Delete
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setReactivateTarget(row)}
        >
          Restore
        </Button>
      ),
    };
  });
  const { sorted, sortKey, direction, toggleSort } = useSort<
    PersonView,
    PeopleSortKey
  >(people, comparePeople);
  const { page, setPage, pageSize, setPageSize, totalPages, pageItems, total } =
    usePagination(sorted, 10);

  useEffect(() => {
    setPage(1);
  }, [search, status, setPage]);

  const hasFilters = search.trim().length > 0 || status !== 'all';

  return (
    <div className="space-y-4">
      <ManagementCardHeader
        title="Super Admins"
        subtitle={`${activeCount} active · ${rows.length - activeCount} inactive`}
        icon={Shield}
        count={filtered.length}
        countLabel="super admins"
        isLoading={query.isLoading}
        action={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden />
            New super admin
          </Button>
        }
      >
        <ManagementToolbar
          directoryLayout
          filterCount={1}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search name or email…"
          searchLabel="Search super admins by name or email"
          filters={
            <Select
              value={status}
              onValueChange={(value: typeof status) => setStatus(value)}
            >
              <SelectTrigger
                size="sm"
                className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 [&_[data-slot=select-value]]:truncate"
                aria-label="Filter super admins by status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          }
          filtersTrailing={
            hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Clear filters"
                title="Clear filters"
                className="text-muted-foreground hover:text-foreground shrink-0 rounded-xl"
                onClick={() => {
                  setSearch('');
                  setStatus('all');
                }}
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            ) : undefined
          }
        />
      </ManagementCardHeader>

      {query.isLoading ? (
        <SkeletonList count={3} />
      ) : query.isError ? (
        <ErrorState
          title="Could not load super admins"
          description={extractErrorMessage(query.error)}
          onRetry={() => query.refetch()}
        />
      ) : people.length === 0 ? (
        <Card className="py-4">
          <EmptyState
            icon={Shield}
            title={
              rows.length === 0
                ? 'No super admins'
                : 'No matching super admins'
            }
            description={
              rows.length === 0
                ? 'Create the first platform administrator account.'
                : 'Try a different search or status.'
            }
            action={
              hasFilters
                ? {
                    label: 'Clear filters',
                    onClick: () => {
                      setSearch('');
                      setStatus('all');
                    },
                    icon: X,
                  }
                : null
            }
          />
        </Card>
      ) : (
        <PeopleDirectory
          people={pageItems}
          sortKey={sortKey}
          direction={direction}
          onSort={toggleSort}
        />
      )}

      {people.length > 0 && (
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}

      <CreateSuperAdminDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        isSubmitting={createMutation.isPending}
        errorMessage={
          createMutation.isError
            ? extractErrorMessage(createMutation.error)
            : null
        }
        onSubmit={(values) =>
          createMutation.mutate(
            { dto: values, idempotencyKey: createIdempotencyKey() },
            {
              onSuccess: () => {
                showToast.success(`Super admin ${values.email} created.`);
                setCreateOpen(false);
              },
            },
          )
        }
      />

      <LifecycleConfirmDialog
        open={deactivateTarget !== null}
        onOpenChange={(o) => (o ? undefined : setDeactivateTarget(null))}
        title="Delete super admin"
        description={
          deactivateTarget
            ? `Removes ${deactivateTarget.email}. The last active super admin is blocked server-side.`
            : 'Delete super admin'
        }
        actionLabel="Delete"
        tone="danger"
        organisationName={deactivateTarget?.email ?? ''}
        requiresNameConfirm={true}
        minReasonLength={10}
        reasonPlaceholder="Why is this super admin being deleted?"
        isSubmitting={deactivateMutation.isPending}
        errorMessage={
          deactivateMutation.isError
            ? extractErrorMessage(deactivateMutation.error)
            : null
        }
        onSubmit={({ reason }) => {
          if (!deactivateTarget) return;
          deactivateMutation.mutate(
            {
              userId: deactivateTarget.id,
              dto: { reason, confirmEmail: deactivateTarget.email },
              idempotencyKey: createIdempotencyKey(),
            },
            {
              onSuccess: () => {
                showToast.success('Super admin deleted.');
                setDeactivateTarget(null);
              },
            },
          );
        }}
      />

      <LifecycleConfirmDialog
        open={reactivateTarget !== null}
        onOpenChange={(o) => (o ? undefined : setReactivateTarget(null))}
        title="Restore super admin"
        description={
          reactivateTarget
            ? `Restores super-admin access for ${reactivateTarget.email}.`
            : 'Restore super admin'
        }
        actionLabel="Restore"
        tone="warning"
        organisationName=""
        requiresNameConfirm={false}
        minReasonLength={10}
        reasonPlaceholder="Why is this super admin being restored?"
        isSubmitting={reactivateMutation.isPending}
        errorMessage={
          reactivateMutation.isError
            ? extractErrorMessage(reactivateMutation.error)
            : null
        }
        onSubmit={({ reason }) => {
          if (!reactivateTarget) return;
          reactivateMutation.mutate(
            {
              userId: reactivateTarget.id,
              dto: { reason },
              idempotencyKey: createIdempotencyKey(),
            },
            {
              onSuccess: () => {
                showToast.success('Super admin restored.');
                setReactivateTarget(null);
              },
            },
          );
        }}
      />
    </div>
  );
}
