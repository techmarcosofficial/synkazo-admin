import { Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import type { TrashEntityType, TrashItem } from '@/api/trashTypes';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import ManagementToolbar from '@/components/shared/ManagementToolbar';
import PaginationBar from '@/components/shared/PaginationBar';
import { PermanentDeleteTrashDialog } from '@/components/trash/PermanentDeleteTrashDialog';
import { TrashTable } from '@/components/trash/TrashTable';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  useEmptyTrashMutation,
  usePermanentDeleteTrashMutation,
  useRestoreTrashMutation,
  useSuperAdminTrashQuery,
} from '@/queries/useSuperAdminTrash';

type TypeFilter = 'all' | TrashEntityType;

export default function TrashPage() {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [deleteTarget, setDeleteTarget] = useState<TrashItem | null>(null);
  const [emptyConfirmOpen, setEmptyConfirmOpen] = useState(false);

  const query = useSuperAdminTrashQuery({
    type: typeFilter === 'all' ? undefined : typeFilter,
    search: debouncedSearch || undefined,
    page,
    limit: pageSize,
  });
  const totalUnfilteredQuery = useSuperAdminTrashQuery({ page: 1, limit: 1 });
  const restore = useRestoreTrashMutation();
  const permanentDelete = usePermanentDeleteTrashMutation();
  const emptyTrash = useEmptyTrashMutation();
  const { confirm } = useConfirmDialog();

  useEffect(() => {
    setPage(1);
  }, [typeFilter, debouncedSearch]);

  const items = query.data?.data ?? [];
  const total = query.data?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const totalTrashed = totalUnfilteredQuery.data?.total ?? total;
  const hasFilters = typeFilter !== 'all' || search.trim().length > 0;

  const handleRestore = (item: TrashItem) => {
    confirm({
      variant: 'warning',
      title: `Restore ${item.name}?`,
      description:
        item.type === 'organisation'
          ? 'The organisation and everything deleted with it will be restored. Jobs come back paused.'
          : 'This item and everything deleted with it will be restored.',
      confirmLabel: 'Restore',
      onConfirm: async () => {
        await restore.mutateAsync({ type: item.type, id: item.id });
        toast.success(`${item.name} restored`);
      },
    });
  };

  const handlePermanentDelete = async (reason: string) => {
    if (!deleteTarget) return;
    await permanentDelete.mutateAsync({
      type: deleteTarget.type,
      id: deleteTarget.id,
      reason: reason || undefined,
    });
    toast.success(`${deleteTarget.name} permanently deleted`);
    setDeleteTarget(null);
  };

  const handleEmptyTrash = async (reason: string) => {
    const result = await emptyTrash.mutateAsync(reason || undefined);
    toast.success(
      result.totalDeleted === 0
        ? 'Trash is already empty'
        : `Emptied trash (${result.totalDeleted} item${result.totalDeleted === 1 ? '' : 's'} permanently deleted)`,
    );
    setEmptyConfirmOpen(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <ManagementCardHeader
        title="Trash"
        subtitle="Deleted organisations, projects, jobs, and users across every tenant."
        icon={Trash2}
        count={total}
        countLabel="trashed items"
        isLoading={query.isLoading}
        action={
          totalTrashed > 0 ? (
            <Button
              variant="destructive"
              onClick={() => setEmptyConfirmOpen(true)}
              disabled={emptyTrash.isPending}
            >
              <Trash2 aria-hidden />
              Empty trash
            </Button>
          ) : undefined
        }
      >
        <ManagementToolbar
          directoryLayout
          filterCount={1}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name or email…"
          searchLabel="Search trash by name or email"
          filters={
            <Select
              value={typeFilter}
              onValueChange={(v) => setTypeFilter(v as TypeFilter)}
            >
              <SelectTrigger
                size="sm"
                className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 [&_[data-slot=select-value]]:truncate"
                aria-label="Filter trash by type"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="organisation">Organisations</SelectItem>
                <SelectItem value="project">Projects</SelectItem>
                <SelectItem value="job">Jobs</SelectItem>
                <SelectItem value="user">Users</SelectItem>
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
                  setTypeFilter('all');
                  setSearch('');
                }}
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            ) : undefined
          }
        />
      </ManagementCardHeader>

      <TrashTable
        items={items}
        isLoading={query.isLoading}
        isError={query.isError}
        onRetry={() => query.refetch()}
        onRestore={handleRestore}
        onPermanentDelete={setDeleteTarget}
        busyId={
          restore.isPending
            ? restore.variables?.id
            : permanentDelete.isPending
              ? permanentDelete.variables?.id
              : null
        }
        emptyDescription={
          hasFilters
            ? 'No trashed items match your current search or type filter.'
            : undefined
        }
      />

      {total > 0 && (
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
          disabled={query.isFetching}
        />
      )}

      <PermanentDeleteTrashDialog
        item={deleteTarget}
        emptyCount={deleteTarget ? undefined : totalTrashed}
        open={deleteTarget !== null || emptyConfirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setEmptyConfirmOpen(false);
          }
        }}
        onConfirm={deleteTarget ? handlePermanentDelete : handleEmptyTrash}
        isDeleting={
          deleteTarget ? permanentDelete.isPending : emptyTrash.isPending
        }
      />
    </div>
  );
}
