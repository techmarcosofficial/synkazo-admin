import { format } from 'date-fns';
import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  Database,
  RefreshCw,
  Timer,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useProjectDetailContext } from '../context';

import type { ActivityLog } from '@/api/activity';
import { PlatformPair } from '@/components/platform';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import HeadingPair from '@/components/shared/HeadingPair';
import PaginationBar from '@/components/shared/PaginationBar';
import StatusBadge from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { useProjectActivityQuery } from '@/queries/useActivity';

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50];
const PAGE_SIZE_STORAGE_KEY = 'sb_activity_page_size';

function readStoredPageSize(): number {
  try {
    const stored = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    return PAGE_SIZE_OPTIONS.includes(stored) ? stored : 20;
  } catch {
    return 20;
  }
}

function statusFor(log: ActivityLog): string {
  if (log.metadata?.status) return log.metadata.status;
  if (log.level === 'success') return 'success';
  if (log.level === 'error') return 'failed';
  if (log.level === 'warn') return 'partial';
  return 'pending';
}

function titleCase(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function formatDuration(ms?: number | null): string {
  if (ms == null) return '—';
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const m = Math.floor(totalSeconds / 60);
  const s = Math.round(totalSeconds % 60);
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function triggerLabel(triggeredBy?: string): string | null {
  if (!triggeredBy) return null;
  const labels: Record<string, string> = {
    cron: 'Scheduled run',
    manual: 'Manual run',
    api: 'API run',
    resume: 'Resumed run',
    sync_all: 'All records',
    limit_sync: 'Limited run',
    webhook: 'Webhook run',
  };
  return labels[triggeredBy] ?? titleCase(triggeredBy);
}

export default function ActivityTab() {
  const { projectId, project, jobs } = useProjectDetailContext();
  const { hasPermission } = useSynkazoAuth();
  const canViewLogs = hasPermission('logs.view');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(readStoredPageSize);

  const query = useProjectActivityQuery(projectId, page, limit);
  const res = query.data;
  const logs = res?.data ?? [];
  const total = res?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  function handleLimitChange(next: number) {
    setLimit(next);
    setPage(1);
    try {
      localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(next));
    } catch {
      // localStorage unavailable (e.g. private browsing) — selection just won't persist
    }
  }

  const renderHeader = () => (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <HeadingPair
        level="h2"
        visualLevel="section"
        title="Sync activity"
        subtitle="Complete history of sync executions, record outcomes, and timings across this project."
      />
      <div className="flex items-center gap-2.5">
        <Badge variant="secondary" className="px-2.5 py-1 text-xs font-medium">
          {total.toLocaleString()} total event{total !== 1 ? 's' : ''}
        </Badge>
        <Button
          variant="outline"
          size="sm"
          onClick={() => query.refetch()}
          disabled={query.isFetching}
          className="gap-1.5"
        >
          <RefreshCw
            className={cn('size-3.5', query.isFetching && 'animate-spin')}
          />
          Refresh
        </Button>
      </div>
    </div>
  );

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        {renderHeader()}
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-3 rounded-2xl border p-3 sm:px-4 sm:py-3"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="h-5 w-18 rounded-full" />
                <Skeleton className="h-4 w-40 rounded-lg" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="h-4 w-20 rounded-md" />
                <Skeleton className="h-7 w-20 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!canViewLogs) {
    return (
      <div className="space-y-6">
        {renderHeader()}
        <ErrorState
          error={{ response: { status: 403 } }}
          description="You don't have permission to view project activity. Contact your account admin."
        />
      </div>
    );
  }

  if (query.isError && !res) {
    return (
      <div className="space-y-6">
        {renderHeader()}
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="space-y-6">
        {renderHeader()}
        <div className="rounded-3xl border">
          <EmptyState
            icon={Database}
            title="No sync activity yet"
            description="When a sync job runs, its status, record counts, and timing will appear here."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {renderHeader()}

      <div className="space-y-2">
        {logs.map((log) => {
          const matchedJob = jobs.find((j) => j.id === log.jobId);
          const jobName =
            log.metadata?.jobName ?? matchedJob?.name ?? 'Sync run';
          const sourcePlatformId =
            log.metadata?.sourcePlatformId ?? project.sourcePlatformId;
          const destPlatformId =
            log.metadata?.destPlatformId ?? project.destPlatformId;
          const entity =
            log.metadata?.sourceObject && log.metadata?.destObject
              ? `${titleCase(log.metadata.sourceObject)} → ${titleCase(log.metadata.destObject)}`
              : jobName;
          const completedAt = log.createdAt ? new Date(log.createdAt) : null;
          const hasValidDate =
            completedAt && !Number.isNaN(completedAt.getTime());
          const failedRecords = log.metadata?.recordsFailed ?? 0;
          const status = statusFor(log);
          const isFailed = status === 'failed';
          const runType = triggerLabel(log.metadata?.triggeredBy);
          const linkHref =
            log.jobId && matchedJob
              ? `/projects/${projectId}/jobs/${log.jobId}?tab=settings&section=sync-history`
              : null;

          return (
            <div
              key={log.id}
              className={cn(
                'group bg-card hover:border-border/80 hover:bg-muted/15 relative flex flex-col justify-between gap-3 rounded-2xl border p-3 transition-all duration-200 sm:flex-row sm:items-center sm:px-4 sm:py-2.5',
                isFailed && 'border-destructive/25 bg-destructive/[0.02]',
              )}
            >
              {/* Left Column: Status, Platforms & Entity flow */}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="shrink-0">
                  <StatusBadge status={status} size="sm" />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-foreground truncate text-sm font-semibold tracking-tight">
                      {entity}
                    </p>
                    {sourcePlatformId && destPlatformId && (
                      <PlatformPair
                        sourcePlatformId={sourcePlatformId}
                        destPlatformId={destPlatformId}
                        variant="text"
                        size="sm"
                        className="text-xs"
                      />
                    )}
                  </div>

                  <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    {jobName && jobName !== entity && (
                      <span className="text-foreground/80 max-w-44 truncate font-medium">
                        {jobName}
                      </span>
                    )}
                    {jobName && jobName !== entity && runType && (
                      <span aria-hidden="true">·</span>
                    )}
                    {runType && (
                      <Badge
                        variant="secondary"
                        className="h-4.5 px-1.5 text-[10px] font-medium"
                      >
                        {runType}
                      </Badge>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-[11px] tabular-nums">
                      <Clock className="text-muted-foreground size-3" />
                      {hasValidDate
                        ? format(completedAt, 'MMM d, yyyy · h:mm a')
                        : 'Time unavailable'}
                    </span>
                  </div>

                  {log.message && isFailed && (
                    <div className="text-destructive flex items-center gap-1.5 pt-0.5 text-xs">
                      <AlertCircle className="size-3.5 shrink-0" />
                      <span className="line-clamp-1">{log.message}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Middle Column: Operational Metrics */}
              <div className="flex shrink-0 flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-0.5">
                <div className="flex items-baseline gap-1 text-left sm:text-right">
                  <span className="text-foreground text-sm font-bold tabular-nums">
                    {(log.recordsProcessed ?? 0).toLocaleString()}
                  </span>
                  <span className="text-muted-foreground text-xs font-normal">
                    synced
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {failedRecords > 0 && (
                    <Badge
                      variant="secondary"
                      className="bg-destructive/10 text-destructive border-destructive/20 h-4.5 px-1.5 text-[10px] font-semibold"
                    >
                      {failedRecords.toLocaleString()} failed
                    </Badge>
                  )}
                  <span className="text-muted-foreground inline-flex items-center gap-1 text-[11px] tabular-nums">
                    <Timer className="size-3" />
                    {formatDuration(log.durationMs)}
                  </span>
                </div>
              </div>

              {/* Right Column: Direct Navigation & Action flow */}
              <div className="flex shrink-0 items-center justify-end gap-1.5 border-t pt-2 sm:border-t-0 sm:pt-0">
                {linkHref ? (
                  <>
                    {failedRecords > 0 && (
                      <Button
                        variant="ghost"
                        size="xs"
                        asChild
                        className="bg-destructive/10 text-destructive hover:bg-destructive/20 gap-1 px-2 font-medium"
                      >
                        <Link
                          to={linkHref}
                          state={{
                            jobBackTo: `/projects/${projectId}?tab=settings&section=activity`,
                            jobBackLabel: 'Back to Project Activity',
                          }}
                        >
                          <Wrench className="size-3" />
                          <span>Triage</span>
                        </Link>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="xs"
                      asChild
                      className="hover:border-primary/40 hover:bg-primary/5 hover:text-primary gap-1 font-medium transition-colors"
                    >
                      <Link
                        to={linkHref}
                        state={{
                          jobBackTo: `/projects/${projectId}?tab=settings&section=activity`,
                          jobBackLabel: 'Back to Project Activity',
                        }}
                      >
                        <span>Run details</span>
                        <ArrowUpRight className="size-3 opacity-70" />
                      </Link>
                    </Button>
                  </>
                ) : (
                  <span className="text-muted-foreground text-xs">—</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2">
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={handleLimitChange}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
        />
      </div>
    </div>
  );
}
