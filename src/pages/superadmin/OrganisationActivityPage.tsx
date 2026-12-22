import { formatDistanceToNow } from 'date-fns';
import { Activity, RefreshCw, User, X } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import DateRangePicker from '@/components/shared/DateRangePicker';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import ManagementToolbar from '@/components/shared/ManagementToolbar';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonTable from '@/components/shared/skeletons/SkeletonTable';
import StatusBadge from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { cn } from '@/lib/utils';
import { useSuperAdminActivityQuery } from '@/queries/useSuperAdmin';

type SeverityFilter = 'all' | 'info' | 'warning' | 'critical';

const SEVERITY_OPTIONS: Array<{
  value: SeverityFilter;
  label: string;
  shortLabel: string;
}> = [
  { value: 'all', label: 'All severities', shortLabel: 'Severity' },
  { value: 'info', label: 'Info', shortLabel: 'Info' },
  { value: 'warning', label: 'Warning', shortLabel: 'Warning' },
  { value: 'critical', label: 'Critical', shortLabel: 'Critical' },
];

const RESOURCE_OPTIONS: Array<{
  value: string;
  label: string;
  shortLabel: string;
}> = [
  { value: 'all', label: 'All resources', shortLabel: 'Resource' },
  { value: 'organisation', label: 'Organisation', shortLabel: 'Org' },
  { value: 'organisation_note', label: 'Notes', shortLabel: 'Notes' },
  { value: 'user', label: 'User', shortLabel: 'User' },
  { value: 'invitation', label: 'Invitation', shortLabel: 'Invite' },
  { value: 'project', label: 'Project', shortLabel: 'Project' },
  { value: 'job', label: 'Job', shortLabel: 'Job' },
  { value: 'subscription', label: 'Subscription', shortLabel: 'Billing' },
];

export default function OrganisationActivityPage() {
  const { organisationId = '' } = useParams<{ organisationId: string }>();
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState<SeverityFilter>('all');
  const [resource, setResource] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const query = useSuperAdminActivityQuery(organisationId, {
    page,
    limit: pageSize,
    search: debouncedSearch || undefined,
    resource: resource === 'all' ? undefined : resource,
    severity: severity === 'all' ? undefined : severity,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  });

  const rows = query.data?.data ?? [];
  const total = query.data?.total ?? 0;
  const hasActiveFilters =
    search.trim() !== '' ||
    severity !== 'all' ||
    resource !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearFilters = () => {
    setSearch('');
    setSeverity('all');
    setResource('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const selectedSeverity = SEVERITY_OPTIONS.find((o) => o.value === severity);
  const selectedResource = RESOURCE_OPTIONS.find((o) => o.value === resource);

  return (
    <div className="flex w-full flex-1 flex-col">
      <section className="flex flex-1 flex-col space-y-3" aria-label="Audit trail">
        <ManagementCardHeader
          title="Audit trail"
          subtitle="Review actions, resources, actors, and severity across this organisation."
          icon={Activity}
          count={total}
          countLabel={total === 1 ? 'event' : 'events'}
          isLoading={query.isLoading}
          action={
            <Button
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                className={cn(
                  'size-3.5',
                  query.isFetching && 'animate-spin',
                )}
                aria-hidden="true"
              />
              Refresh
            </Button>
          }
        >
          <ManagementToolbar
            directoryLayout
            filterCount={2}
            searchValue={search}
            onSearchChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            searchPlaceholder="Search action, resource, or actor…"
            searchLabel="Search audit trail"
            filters={
              <>
                <Select
                  value={severity}
                  onValueChange={(value: SeverityFilter) => {
                    setSeverity(value);
                    setPage(1);
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 gap-1 px-1.5 sm:px-2.5 [&_[data-slot=select-value]]:truncate"
                    aria-label="Filter activity by severity"
                  >
                    <SelectValue>
                      <span className="sm:hidden">
                        {selectedSeverity?.shortLabel}
                      </span>
                      <span className="hidden sm:inline">
                        {selectedSeverity?.label}
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {SEVERITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={resource}
                  onValueChange={(value) => {
                    setResource(value);
                    setPage(1);
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 gap-1 px-1.5 sm:px-2.5 [&_[data-slot=select-value]]:truncate"
                    aria-label="Filter activity by resource"
                  >
                    <SelectValue>
                      <span className="sm:hidden">
                        {selectedResource?.shortLabel}
                      </span>
                      <span className="hidden sm:inline">
                        {selectedResource?.label}
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {RESOURCE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            }
            sort={
              <DateRangePicker
                value={{
                  from: dateFrom || undefined,
                  to: dateTo || undefined,
                }}
                onChange={(range) => {
                  setDateFrom(range.from ?? '');
                  setDateTo(range.to ?? '');
                  setPage(1);
                }}
                placeholder="Date range"
                className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card h-8 w-full rounded-xl sm:w-auto"
              />
            }
            filtersTrailing={
              hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Clear filters"
                  title="Clear filters"
                  onClick={clearFilters}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              ) : null
            }
          />
        </ManagementCardHeader>

        {query.isLoading ? (
          <Card size="sm" className="overflow-hidden py-0">
            <SkeletonTable rows={8} columns={5} />
          </Card>
        ) : query.isError ? (
          <ErrorState
            title="Could not load activity"
            error={query.error}
            onRetry={() => query.refetch()}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={hasActiveFilters ? 'No matching activity' : 'No activity yet'}
            description={
              hasActiveFilters
                ? 'Try clearing or adjusting your active filters.'
                : 'Audit events for this organisation will appear here.'
            }
            action={
              hasActiveFilters
                ? { label: 'Clear filters', onClick: clearFilters }
                : null
            }
          />
        ) : (
          <Card size="sm" className="py-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">Severity</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Resource</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead className="text-right">When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <StatusBadge status={entry.severity} size="sm" />
                      </TableCell>
                      <TableCell>
                        <code className="bg-muted/70 text-foreground rounded-md px-2 py-0.5 font-mono text-xs font-medium">
                          {entry.action}
                        </code>
                      </TableCell>
                      <TableCell>
                        {entry.resource ? (
                          <Badge
                            variant="secondary"
                            size="sm"
                            className="capitalize"
                          >
                            {entry.resource.replace(/_/g, ' ')}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2 text-sm">
                          <User
                            className="text-muted-foreground size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-foreground truncate">
                            {entry.actor?.email ?? 'System'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell
                        className="text-muted-foreground text-right text-sm whitespace-nowrap"
                        title={new Date(entry.createdAt).toLocaleString()}
                      >
                        {formatDistanceToNow(new Date(entry.createdAt), {
                          addSuffix: true,
                        }).replace('about ', '')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {total > 0 && (
          <div className="mt-auto pt-4">
            <PaginationBar
              page={page}
              totalPages={Math.max(1, Math.ceil(total / pageSize))}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[10, 20, 50]}
              pageSizeLabel="Events per page"
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}
