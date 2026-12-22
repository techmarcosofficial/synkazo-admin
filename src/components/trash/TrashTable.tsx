import { Loader2, RotateCcw, Trash2 } from 'lucide-react';

import type { TrashItem } from '@/api/trashTypes';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface TrashTableProps {
  items: TrashItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onRestore: (item: TrashItem) => void;
  onPermanentDelete?: (item: TrashItem) => void;
  busyId?: string | null;
  emptyDescription?: string;
}

const TYPE_LABEL: Record<TrashItem['type'], string> = {
  organisation: 'Organisation',
  project: 'Project',
  job: 'Job',
  user: 'User',
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function parentLabel(item: TrashItem): string {
  if (item.type === 'organisation') return '—';
  if (item.type === 'job') {
    return [item.organisationName, item.projectName]
      .filter(Boolean)
      .join(' / ');
  }
  return item.organisationName ?? '—';
}

export function TrashTable({
  items,
  isLoading,
  isError,
  onRetry,
  onRestore,
  onPermanentDelete,
  busyId,
  emptyDescription = 'Deleted organisations, projects, jobs, and users will appear here until restored or permanently deleted.',
}: TrashTableProps) {
  if (isLoading) {
    return (
      <Card className="py-12">
        <div className="text-muted-foreground flex items-center justify-center">
          <Loader2 className="size-5 animate-spin" />
          <span className="ml-2 text-sm">Loading trash…</span>
        </div>
      </Card>
    );
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Couldn’t load trash</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span>Something went wrong fetching deleted items.</span>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (items.length === 0) {
    return (
      <Card className="py-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trash2 className="size-5" aria-hidden />
            </EmptyMedia>
            <EmptyTitle>Trash is empty</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden py-0">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Belongs to</TableHead>
              <TableHead>Deleted</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const busy = busyId === item.id;
              return (
                <TableRow
                  key={`${item.type}:${item.id}`}
                  className="hover:bg-muted/30 transition-colors"
                >
                  <TableCell className="py-2.5 font-medium">
                    {item.name}
                    {item.type === 'user' && item.email ? (
                      <span className="text-muted-foreground block text-xs font-normal">
                        {item.email}
                      </span>
                    ) : null}
                    {item.deletionReason ? (
                      <span className="text-muted-foreground block text-xs font-normal">
                        {item.deletionReason}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="py-2.5">
                    <Badge variant="secondary" tone="muted">
                      {TYPE_LABEL[item.type]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground py-2.5 text-sm">
                    {parentLabel(item)}
                  </TableCell>
                  <TableCell className="text-muted-foreground py-2.5 text-sm tabular-nums">
                    {formatDate(item.deletedAt)}
                  </TableCell>
                  <TableCell className="py-2.5">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => onRestore(item)}
                      >
                        {busy ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <RotateCcw className="size-4" />
                        )}
                        Restore
                      </Button>
                      {onPermanentDelete ? (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => onPermanentDelete(item)}
                        >
                          <Trash2 className="size-4" />
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
