import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Clock,
  Copy,
  Database,
  Edit2,
  FileText,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SkipForward,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { jobsApi } from '@/api/jobs';
import { superAdminOperationsApi } from '@/api/superAdminOperations';
import type { SyncPageLog } from '@/api/syncLogs';
import { PlatformPair } from '@/components/platform';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import HeadingPair from '@/components/shared/HeadingPair';
import ListStack from '@/components/shared/list/ListStack';
import PaginationBar from '@/components/shared/PaginationBar';
import StatusBadge from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RecordReason } from '@/features/jobs/components/detail/tabs/RecordReason';
import {
  analyzeRecordDiagnosis,
  DIAGNOSIS_ICONS,
  type RecordFixAction,
} from '@/features/jobs/utils/recordDiagnosis';
import { cn } from '@/lib/utils';
import { useSuperAdminJobRunsQuery } from '@/queries/useSuperAdmin';
import type { SyncLogRecord } from '@/types';
import type { SuperAdminJobRunListItem } from '@/types/superAdmin';

const ALL_FILTER_VALUE = '__all__';
const DEFAULT_RECORDS_PER_PAGE = 25;
const RECORDS_PER_PAGE_OPTIONS = [10, 25, 50, 100];
const PAGE_RECORD_FILTERS = [
  'all',
  'created',
  'updated',
  'failed',
  'skipped',
] as const;

type PageRecordFilter = (typeof PAGE_RECORD_FILTERS)[number];

const RUN_STATUS_OPTIONS = [
  { value: 'success', label: 'Success' },
  { value: 'failed', label: 'Failed' },
  { value: 'partial', label: 'Partial' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'limit_reached', label: 'Limit reached' },
  { value: 'time_limit_reached', label: 'Time limit reached' },
  { value: 'running', label: 'Running' },
];

const RUN_TRIGGER_OPTIONS = [
  { value: 'manual', label: 'Manual' },
  { value: 'sync_all', label: 'All records' },
  { value: 'limit_sync', label: 'Limited run' },
  { value: 'cron', label: 'Automatic schedule' },
  { value: 'resume', label: 'Resumed' },
  { value: 'webhook', label: 'Webhook' },
  { value: 'api', label: 'API' },
];

const RUN_PERIOD_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
];

const ACTION_CONFIG = {
  created: {
    className: 'text-success',
    badgeClassName: 'bg-success/10 text-success',
    icon: Plus,
    label: 'Created',
  },
  updated: {
    className: 'text-info',
    badgeClassName: 'bg-info/10 text-info',
    icon: Edit2,
    label: 'Updated',
  },
  skipped: {
    className: 'text-muted-foreground',
    badgeClassName: 'bg-muted text-muted-foreground',
    icon: SkipForward,
    label: 'Skipped',
  },
  failed: {
    className: 'text-destructive',
    badgeClassName: 'bg-destructive/10 text-destructive',
    icon: XCircle,
    label: 'Failed',
  },
};

function enumLabel(value: string): string {
  return value
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function getRunStatus(run: SuperAdminJobRunListItem): string {
  const executionStatus = run.executionStatus;
  if (
    executionStatus === 'cancelled' ||
    executionStatus === 'limit_reached' ||
    executionStatus === 'time_limit_reached'
  ) {
    return executionStatus;
  }
  if (run.status === 'completed' && (run.failedCount ?? 0) > 0) {
    return 'partial';
  }
  if (run.status === 'completed') return 'success';
  return run.status;
}

function getTriggerLabel(triggeredBy?: string): string {
  return (
    RUN_TRIGGER_OPTIONS.find((option) => option.value === triggeredBy)?.label ??
    enumLabel(triggeredBy || 'manual')
  );
}

function formatDuration(durationMs?: number | null): string {
  if (!durationMs) return '—';
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

function formatPageDuration(durationMs: number | null): string {
  if (durationMs == null) return '—';
  if (durationMs < 1000) return `${durationMs}ms`;
  return formatDuration(durationMs);
}

function friendlyRunMessage(message?: string | null): string | null {
  if (!message) return null;
  const normalized = message.toLowerCase();
  if (normalized.includes('monthly') && normalized.includes('limit')) {
    return 'This run stopped when the monthly record limit was reached. The remaining records were not changed.';
  }
  if (normalized.includes('execution window')) {
    return 'This run paused when its execution window ended. It will continue automatically from the saved position.';
  }
  if (normalized.includes('paused or deleted')) {
    return 'This run stopped because the sync job was paused or removed.';
  }
  if (
    normalized.includes('unauthorized') ||
    normalized.includes('authentication') ||
    normalized.includes('auth error')
  ) {
    return 'The platform connection needs attention. Reconnect it, then try the run again.';
  }
  if (normalized.includes('rate limit')) {
    return 'The platform temporarily limited requests. Wait a moment, then try again.';
  }
  if (normalized.includes('timeout') || normalized.includes('network')) {
    return 'The platform could not be reached reliably. Check the connection, then try again.';
  }
  return 'This run could not be completed. Review the failed records below, then try again.';
}

function readRetryError(error: unknown, fallback: string): string {
  const response = (
    error as { response?: { data?: { message?: string | string[] } } }
  )?.response?.data;
  const message = response?.message;
  if (Array.isArray(message)) return message.join(' ');
  if (typeof message === 'string' && message.trim()) return message;
  return error instanceof Error ? error.message : fallback;
}

function ExpandChevron({
  open,
  loading,
  bordered,
}: {
  open: boolean;
  loading?: boolean;
  bordered?: boolean;
}) {
  if (loading) {
    return (
      <RefreshCw className="text-muted-foreground size-3 shrink-0 animate-spin" />
    );
  }
  return (
    <div
      className={cn(
        'text-muted-foreground group-hover:text-foreground flex w-4 shrink-0 items-center justify-center transition-colors',
        bordered &&
          'border-border/60 bg-muted/50 group-hover:border-border size-6 w-6 rounded-full border',
      )}
    >
      <ChevronRight
        className={cn(
          bordered ? 'size-3.5' : 'size-2.5',
          'transition-transform duration-200',
          open && 'rotate-90',
        )}
      />
    </div>
  );
}

function SuperAdminTriageDrawer({
  open,
  onOpenChange,
  organisationId,
  projectId,
  jobId,
  run,
  onRefreshHistory,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organisationId: string;
  projectId: string;
  jobId: string;
  run: SuperAdminJobRunListItem | null;
  onRefreshHistory?: () => void;
}) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'failed' | 'skipped'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [records, setRecords] = useState<SyncLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryJobId, setRetryJobId] = useState<string | null>(null);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [remainingFailed, setRemainingFailed] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setRetryJobId(null);
    setRetryMessage(null);
    setRetryError(null);
    setRemainingFailed(null);
    setRetrying(false);
  }, [run?.id]);

  useEffect(() => {
    if (!open || !run) {
      setRecords([]);
      setSearchQuery('');
      return;
    }

    let isMounted = true;
    setLoading(true);
    const actionParam =
      filter === 'failed'
        ? 'failed'
        : filter === 'skipped'
          ? 'skipped'
          : undefined;

    superAdminOperationsApi
      .listJobRunRecords(organisationId, projectId, jobId, run.id, {
        action: actionParam,
        unresolvedOnly: filter === 'failed',
        limit: 100,
      })
      .then((res) => {
        if (!isMounted) return;
        setRecords(res?.data || []);
        if (typeof res?.remainingFailed === 'number') {
          setRemainingFailed(res.remainingFailed);
        }
      })
      .catch(() => {
        if (!isMounted) return;
        toast.error('Could not load record details for this run.');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, run, filter, organisationId, projectId, jobId, reloadKey]);

  useEffect(() => {
    if (!retryJobId || !run) return;
    let cancelled = false;
    let inFlight = false;
    let finished = false;
    const poll = async () => {
      if (inFlight || finished) return;
      inFlight = true;
      try {
        const result = await superAdminOperationsApi.getRetryFailedStatus(
          organisationId,
          projectId,
          jobId,
          run.id,
          retryJobId,
        );
        if (cancelled) return;
        setRetryError(null);
        setRemainingFailed(result.remainingFailed);
        if (result.state === 'failed' || result.runStatus === 'failed') {
          finished = true;
          setRetryError(
            result.runError ||
              result.error ||
              'The retry failed. Please review the run history.',
          );
          setRetryMessage(null);
          setRetrying(false);
          setRetryJobId(null);
          setReloadKey((key) => key + 1);
          onRefreshHistory?.();
        } else if (result.state === 'completed') {
          finished = true;
          const synced = result.createdCount + result.updatedCount;
          if (result.remainingFailed > 0) {
            setRetryError(
              `${synced} record(s) synced; ${result.remainingFailed} still failed. Review the latest retry run for details.`,
            );
            setRetryMessage(null);
          } else {
            setRetryMessage(
              `${synced} record(s) synced. No failed records remain.`,
            );
          }
          setRetrying(false);
          setRetryJobId(null);
          setReloadKey((key) => key + 1);
          onRefreshHistory?.();
        }
      } catch (error) {
        if (cancelled) return;
        setRetryError(
          `${readRetryError(error, 'Could not check retry progress.')} Checking again…`,
        );
      } finally {
        inFlight = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [retryJobId, run, organisationId, projectId, jobId, onRefreshHistory]);

  const handleRetryRun = async () => {
    if (
      retrying ||
      !run ||
      (remainingFailed ?? run.failedCount ?? 0) === 0
    ) {
      return;
    }
    setRetrying(true);
    setRetryError(null);
    setRetryMessage('Retrying failed records…');
    try {
      const result = await superAdminOperationsApi.retryFailedJobRun(
        organisationId,
        projectId,
        jobId,
        run.id,
      );
      if (result.bullJobId) {
        setRetryJobId(result.bullJobId);
      } else {
        setRemainingFailed(0);
        setRetryMessage('No failed records remain to retry.');
        setReloadKey((key) => key + 1);
        setRetrying(false);
      }
    } catch (error) {
      setRetryError(readRetryError(error, 'Could not start the retry.'));
      setRetryMessage(null);
      setRetrying(false);
    }
  };

  const handleAction = async (action: RecordFixAction) => {
    if (action.destination === 'mapping') {
      onOpenChange(false);
      const q = new URLSearchParams();
      q.set('tab', 'field-mapping');
      if (action.deepLink?.field) q.set('field', action.deepLink.field);
      if (action.deepLink?.action) q.set('action', action.deepLink.action);
      navigate(
        `/super-admin/organisations/${organisationId}/projects/${projectId}/jobs/${jobId}?${q.toString()}`,
      );
    } else if (action.destination === 'connections') {
      onOpenChange(false);
      navigate(
        `/super-admin/organisations/${organisationId}/projects/${projectId}?tab=connections`,
      );
    } else if (action.destination === 'retry') {
      await handleRetryRun();
    }
  };

  const filteredRecords = useMemo(() => {
    if (!searchQuery.trim()) return records;
    const q = searchQuery.toLowerCase().trim();
    return records.filter((r) => {
      const srcId = (r.sourceRecordId || '').toLowerCase();
      const destId = (r.destRecordId || '').toLowerCase();
      const failReason = (r.failReason || '').toLowerCase();
      const failDetail = (r.failReasonDetail || '').toLowerCase();
      const skipReason = (r.skipReason || '').toLowerCase();
      const skipDetail = (r.skipReasonDetail || '').toLowerCase();
      return (
        srcId.includes(q) ||
        destId.includes(q) ||
        failReason.includes(q) ||
        failDetail.includes(q) ||
        skipReason.includes(q) ||
        skipDetail.includes(q)
      );
    });
  }, [records, searchQuery]);

  if (!run) return null;

  const currentFailed = remainingFailed ?? run.failedCount ?? 0;
  const totalIssues = (run.failedCount || 0) + (run.skippedCount || 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="flex flex-col p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[540px]"
      >
        <SheetHeader className="shrink-0 border-b px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-2xl',
                  (run.failedCount ?? 0) > 0
                    ? 'bg-destructive/10 text-destructive'
                    : 'bg-warning/10 text-warning',
                )}
              >
                <Wrench className="size-4" />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <SheetTitle>Triage &amp; Recovery</SheetTitle>
                <SheetDescription className="truncate">
                  Run ID: {run.id} · {totalIssues} affected record
                  {totalIssues !== 1 ? 's' : ''}
                </SheetDescription>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {currentFailed > 0 && (
                <Button
                  size="sm"
                  onClick={() => void handleRetryRun()}
                  disabled={retrying}
                  aria-label={`Retry ${currentFailed} failed records`}
                  className="shrink-0 gap-1.5 text-xs"
                >
                  {retrying ? (
                    <RefreshCw className="size-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="size-3.5" />
                  )}
                  {retrying ? 'Retrying…' : 'Retry Failed'}
                </Button>
              )}
              <SheetClose asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close triage sidebar"
                >
                  <X className="size-4" />
                </Button>
              </SheetClose>
            </div>
          </div>
          {retryMessage && (
            <p role="status" className="text-muted-foreground text-xs">
              {retryMessage}
            </p>
          )}
          {retryError && (
            <p role="alert" className="text-destructive text-xs">
              {retryError}
            </p>
          )}
        </SheetHeader>

        <div className="bg-muted/20 flex shrink-0 flex-col justify-between gap-2 border-b px-5 py-2.5 sm:flex-row sm:items-center">
          <Tabs
            value={filter}
            onValueChange={(v) => setFilter(v as 'all' | 'failed' | 'skipped')}
            className="w-auto"
          >
            <TabsList className="h-7 text-xs">
              <TabsTrigger value="all" className="h-5 px-2 text-[11px]">
                All ({totalIssues})
              </TabsTrigger>
              <TabsTrigger value="failed" className="h-5 px-2 text-[11px]">
                Failed ({currentFailed})
              </TabsTrigger>
              <TabsTrigger value="skipped" className="h-5 px-2 text-[11px]">
                Skipped ({run.skippedCount || 0})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative flex-1 sm:max-w-[200px]">
            <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter records..."
              uiSize="sm"
              className="pl-7"
            />
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="space-y-2 rounded-2xl border border-dashed p-8 text-center">
              <AlertTriangle className="text-muted-foreground mx-auto size-6 opacity-40" />
              <p className="text-foreground text-xs font-medium">
                No affected records found
              </p>
              <p className="text-muted-foreground text-[11px]">
                {searchQuery
                  ? 'No records match your search filter.'
                  : filter === 'failed'
                    ? 'No failed records remain for this run.'
                    : filter === 'skipped'
                      ? 'No skipped records in this run.'
                      : 'No affected records in this run.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRecords.map((rec) => {
                const isFailed = rec.action === 'failed' && !rec.resolved;
                const diagnosis = analyzeRecordDiagnosis(rec);

                return (
                  <div
                    key={rec.id}
                    className={cn(
                      'bg-card/60 hover:bg-card space-y-2 rounded-2xl border p-3.5 transition-colors',
                      isFailed
                        ? 'border-destructive/20 hover:border-destructive/40'
                        : 'border-warning/20 hover:border-warning/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 font-mono text-xs">
                        <span className="text-foreground truncate font-semibold">
                          {rec.sourceRecordId}
                        </span>
                        {rec.destRecordId && (
                          <>
                            <span className="text-muted-foreground">→</span>
                            <span className="text-muted-foreground truncate">
                              {rec.destRecordId}
                            </span>
                          </>
                        )}
                      </div>

                      <Badge
                        variant="secondary"
                        tone={isFailed ? 'danger' : 'warning'}
                        className={cn(
                          'shrink-0 px-2 py-0 text-[10px] font-semibold capitalize',
                          isFailed
                            ? 'bg-destructive/10 text-destructive border-destructive/20 border'
                            : 'bg-warning/10 text-warning border-warning/20 border',
                        )}
                      >
                        {rec.resolved ? 'Recovered' : rec.action}
                      </Badge>
                    </div>

                    <div className="space-y-1">
                      <p className="text-foreground text-xs leading-relaxed font-medium break-words">
                        {diagnosis.humanExplanation}
                      </p>
                      {diagnosis.rawDetail && (
                        <p className="text-muted-foreground text-[11px] leading-relaxed break-words">
                          {diagnosis.rawDetail}
                        </p>
                      )}
                    </div>

                    {diagnosis.actions.length > 0 && (
                      <div className="border-border/50 flex flex-wrap items-center gap-1.5 border-t pt-2">
                        <span className="text-muted-foreground text-[11px] font-medium">
                          Possible fixes:
                        </span>
                        {diagnosis.actions.map((fix) => {
                          const Icon = DIAGNOSIS_ICONS[fix.iconName] || Wrench;
                          return (
                            <Button
                              key={fix.label}
                              variant="outline"
                              size="xs"
                              onClick={() => void handleAction(fix)}
                              title={fix.hint}
                              className="hover:bg-primary/10 hover:text-primary hover:border-primary/30 h-6 cursor-pointer gap-1 px-2 text-[11px] transition-colors"
                            >
                              <Icon className="text-primary size-3" />
                              <span>{fix.label}</span>
                              <ArrowRight className="size-2.5 opacity-60" />
                            </Button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function PageRow({
  pg,
  organisationId,
  projectId,
  jobId,
  runId,
  recordSearch,
  recordContext,
}: {
  pg: SyncPageLog;
  organisationId: string;
  projectId: string;
  jobId: string;
  runId: string;
  recordSearch?: string;
  recordContext?: {
    sourceObject?: string;
    destObject?: string;
    sourcePlatform?: string;
    destPlatform?: string;
  };
}) {
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState<SyncLogRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [recordPage, setRecordPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_RECORDS_PER_PAGE);
  const [filter, setFilter] = useState<PageRecordFilter>('all');
  const [requestVersion, setRequestVersion] = useState(0);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    superAdminOperationsApi
      .listJobRunRecords(organisationId, projectId, jobId, runId, {
        pageNumber: pg.pageNumber,
        action: filter === 'all' ? undefined : filter,
        search: recordSearch,
        limit: pageSize,
        page: recordPage,
      })
      .then((res) => {
        if (cancelled) return;
        setRecords(res.data || []);
        setTotal(res.total || 0);
      })
      .catch(() => {
        if (cancelled) return;
        setRecords([]);
        setTotal(0);
        setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    filter,
    jobId,
    open,
    organisationId,
    pg.pageNumber,
    pageSize,
    projectId,
    recordPage,
    recordSearch,
    requestVersion,
    runId,
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFailed = pg.failedCount > 0;
  const loggedRecordCount =
    pg.createdCount + pg.updatedCount + pg.skippedCount + pg.failedCount;
  const filterCounts: Record<PageRecordFilter, number> = {
    all: loggedRecordCount,
    created: pg.createdCount,
    updated: pg.updatedCount,
    failed: pg.failedCount,
    skipped: pg.skippedCount,
  };
  const metrics = [
    { label: 'Fetched', value: pg.recordsFetched, className: '' },
    { label: 'Created', value: pg.createdCount, className: 'text-success' },
    { label: 'Updated', value: pg.updatedCount, className: 'text-info' },
    {
      label: 'Skipped',
      value: pg.skippedCount,
      className: 'text-muted-foreground',
    },
    {
      label: 'Failed',
      value: pg.failedCount,
      className: hasFailed ? 'text-destructive' : 'text-muted-foreground',
    },
  ];

  const changeFilter = (nextFilter: PageRecordFilter) => {
    if (nextFilter === filter) return;
    setLoading(true);
    setLoadError(false);
    setRecords([]);
    setRecordPage(1);
    setFilter(nextFilter);
  };

  const changeRecordPage = (nextPage: number) => {
    setRecords([]);
    setRecordPage(nextPage);
  };

  const changePageSize = (nextPageSize: number) => {
    setRecords([]);
    setRecordPage(1);
    setPageSize(nextPageSize);
  };

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn(
        'bg-card overflow-hidden rounded-2xl border',
        hasFailed && 'border-destructive/30',
      )}
    >
      <div
        className={cn(
          'flex w-full flex-nowrap items-center gap-1.5 px-2.5 py-1 text-xs transition-colors',
          hasFailed && 'bg-destructive/5',
        )}
      >
        <CollapsibleTrigger className="group hover:text-foreground flex min-w-0 flex-1 items-center gap-x-2.5 overflow-x-auto text-left whitespace-nowrap transition-colors">
          <span className="flex shrink-0 items-center gap-1.5 font-medium">
            <FileText className="text-muted-foreground size-3.5" />
            Page {pg.pageNumber}
          </span>
          {metrics.map((metric) => (
            <span
              key={metric.label}
              className={cn(
                'shrink-0 tabular-nums',
                metric.label === 'Fetched'
                  ? 'text-muted-foreground'
                  : metric.className,
              )}
            >
              {metric.value.toLocaleString()} {metric.label.toLowerCase()}
            </span>
          ))}
          <span className="text-muted-foreground flex shrink-0 items-center gap-1 tabular-nums">
            <Clock className="size-3" />
            {formatPageDuration(pg.fetchDurationMs)}
          </span>
        </CollapsibleTrigger>

        {open && (
          <>
            <div
              className="ml-auto flex max-w-[58vw] shrink-0 items-center justify-end gap-1 overflow-x-auto"
              role="group"
              aria-label={`Page ${pg.pageNumber} record filters`}
            >
              {PAGE_RECORD_FILTERS.map((option) => {
                const active = filter === option;
                const actionConfig =
                  option === 'all' ? null : ACTION_CONFIG[option];
                return (
                  <Button
                    key={option}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="xs"
                    className={cn(
                      'px-2 text-[11px]',
                      active && actionConfig?.className,
                    )}
                    aria-pressed={active}
                    onClick={() => changeFilter(option)}
                  >
                    {option === 'all' ? 'All' : actionConfig?.label}
                    <span className="text-muted-foreground tabular-nums">
                      {filterCounts[option].toLocaleString()}
                    </span>
                  </Button>
                );
              })}
            </div>
            <Separator orientation="vertical" className="my-auto mr-1 h-4" />
          </>
        )}

        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            shape="pill"
            className="group shrink-0"
            aria-label={`${open ? 'Collapse' : 'Expand'} page ${pg.pageNumber} records`}
          >
            <ExpandChevron open={open} />
          </Button>
        </CollapsibleTrigger>
      </div>

      <CollapsibleContent>
        <div className="bg-card overflow-hidden border-t">
          {loadError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-4">
              <span className="text-muted-foreground text-xs">
                Could not load records for this page.
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setRequestVersion((version) => version + 1)}
              >
                <RefreshCw /> Try again
              </Button>
            </div>
          ) : loading && records.length === 0 ? (
            <div className="space-y-1.5 p-3" aria-label="Loading page records">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-8 w-full rounded-lg" />
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="text-muted-foreground px-3 py-4 text-xs">
              {recordSearch
                ? 'No record IDs match this search on this page.'
                : filterCounts[filter] > 0
                  ? 'Record details are no longer available for this page. The page counts above are retained.'
                  : `No ${filter === 'all' ? '' : `${filter} `}record logs for this page.`}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table className="w-full min-w-[720px] text-left text-xs">
                <TableHeader className="bg-muted/60 text-muted-foreground">
                  <TableRow>
                    <TableHead className="w-12 py-1.5">#</TableHead>
                    <TableHead className="py-1.5">Source ID</TableHead>
                    <TableHead className="py-1.5">Status</TableHead>
                    <TableHead className="py-1.5">Destination ID</TableHead>
                    <TableHead className="py-1.5">Error / reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="align-middle">
                  {records.map((record, index) => {
                    const actionConfig =
                      ACTION_CONFIG[record.action] || ACTION_CONFIG.created;
                    return (
                      <TableRow
                        key={record.id}
                        className={cn(
                          'align-middle',
                          record.action === 'failed' &&
                            'bg-destructive/[0.025] hover:bg-destructive/[0.05]',
                        )}
                      >
                        <TableCell className="text-muted-foreground px-3 py-1.5 tabular-nums">
                          {(recordPage - 1) * pageSize + index + 1}
                        </TableCell>
                        <TableCell
                          className="max-w-56 truncate px-3 py-1.5 font-mono"
                          title={record.sourceRecordId}
                        >
                          {record.sourceRecordId}
                        </TableCell>
                        <TableCell className="px-3 py-1.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              'border-transparent font-normal',
                              actionConfig.badgeClassName,
                            )}
                          >
                            {actionConfig.label}
                          </Badge>
                        </TableCell>
                        <TableCell
                          className="text-muted-foreground max-w-56 truncate px-3 py-1.5 font-mono"
                          title={record.destRecordId ?? undefined}
                        >
                          {record.destRecordId || '—'}
                        </TableCell>
                        <TableCell className="max-w-sm px-3 py-1.5 whitespace-normal">
                          <RecordReason
                            rec={record}
                            context={recordContext}
                            projectId={projectId}
                            jobId={jobId}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {!loadError && total > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2">
              <span className="text-muted-foreground text-xs tabular-nums">
                Showing {(recordPage - 1) * pageSize + 1}–
                {Math.min(recordPage * pageSize, total)} of{' '}
                {total.toLocaleString()}
              </span>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
                <label
                  className="text-muted-foreground text-xs"
                  htmlFor={`sa-page-${pg.id}-page-size`}
                >
                  Rows per page
                </label>
                <Select
                  value={String(pageSize)}
                  onValueChange={(value) => changePageSize(Number(value))}
                >
                  <SelectTrigger
                    id={`sa-page-${pg.id}-page-size`}
                    size="sm"
                    aria-label={`Rows per page for sync page ${pg.pageNumber}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RECORDS_PER_PAGE_OPTIONS.map((option) => (
                      <SelectItem key={option} value={String(option)}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Separator orientation="vertical" className="my-auto h-5" />
                <Button
                  variant="outline"
                  size="xs"
                  disabled={loading || recordPage <= 1}
                  onClick={() => changeRecordPage(recordPage - 1)}
                  aria-label={`Previous records for page ${pg.pageNumber}`}
                >
                  <ArrowLeft /> Previous
                </Button>
                <span className="text-muted-foreground min-w-20 text-center text-xs tabular-nums">
                  Page {recordPage} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={loading || recordPage >= totalPages}
                  onClick={() => changeRecordPage(recordPage + 1)}
                  aria-label={`Next records for page ${pg.pageNumber}`}
                >
                  Next <ArrowRight />
                </Button>
              </div>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function RunLogRow({
  run,
  organisationId,
  projectId,
  jobId,
  fallbackSourceObject,
  fallbackDestObject,
  fallbackSourcePlatform,
  fallbackDestPlatform,
  recordSearch,
  onRefresh,
  initiallyExpanded = false,
}: {
  run: SuperAdminJobRunListItem;
  organisationId: string;
  projectId: string;
  jobId: string;
  fallbackSourceObject?: string;
  fallbackDestObject?: string;
  fallbackSourcePlatform?: string;
  fallbackDestPlatform?: string;
  recordSearch?: string;
  onRefresh?: () => void | Promise<void>;
  initiallyExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [pages, setPages] = useState<SyncPageLog[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [stoppingRun, setStoppingRun] = useState(false);
  const [showTriage, setShowTriage] = useState(false);

  useEffect(() => {
    if (initiallyExpanded && pages.length === 0) {
      setExpanded(true);
      setLoadingDetails(true);
      setDetailError(false);
      superAdminOperationsApi
        .listJobRunPages(organisationId, projectId, jobId, run.id)
        .then((pagesData) => {
          setPages(pagesData || []);
        })
        .catch(() => {
          setDetailError(true);
        })
        .finally(() => {
          setLoadingDetails(false);
        });
    }
  }, [initiallyExpanded, pages.length, organisationId, projectId, jobId, run.id]);

  const sourceObject = run.sourceObject ?? fallbackSourceObject;
  const destObject = run.destObject ?? fallbackDestObject;
  const sourcePlatform = run.sourcePlatform ?? fallbackSourcePlatform;
  const destPlatform = run.destPlatform ?? fallbackDestPlatform;

  const displayStatus = getRunStatus(run);
  const recordsSynced = (run.createdCount ?? 0) + (run.updatedCount ?? 0);
  const runMessage = friendlyRunMessage(run.errorMessage);

  const handleStopRun = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setStoppingRun(true);
    try {
      await jobsApi.stopJob(projectId, jobId);
      await new Promise((resolve) => {
        const check = async () => {
          try {
            const updated = await superAdminOperationsApi.getJob(
              organisationId,
              projectId,
              jobId,
            );
            if (!updated.isRunning || updated.status !== 'active') {
              resolve(updated);
              return;
            }
          } catch {
            resolve(null);
            return;
          }
          setTimeout(check, 1500);
        };
        check();
      });
      await onRefresh?.();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(
        e?.response?.data?.message ??
          'Failed to stop the sync run. Please try again.',
      );
    }
    setStoppingRun(false);
  };

  const handleOpenChange = async (next: boolean) => {
    if (next && pages.length === 0) {
      setLoadingDetails(true);
      setDetailError(false);
      try {
        const pagesData = await superAdminOperationsApi.listJobRunPages(
          organisationId,
          projectId,
          jobId,
          run.id,
        );
        setPages(pagesData || []);
      } catch {
        setDetailError(true);
      }
      setLoadingDetails(false);
    }
    setExpanded(next);
  };

  return (
    <>
      <Collapsible
        id={`sa-run-row-${run.id}`}
        open={expanded}
        onOpenChange={(next) => void handleOpenChange(next)}
        className="bg-card overflow-hidden rounded-4xl border"
      >
        <div className="hover:bg-muted/30 flex items-stretch transition-colors">
          <CollapsibleTrigger
            className="group flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left"
            title={`Run ID: ${run.id}`}
          >
            <StatusBadge status={displayStatus} size="sm" />

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {sourceObject && destObject
                  ? `${enumLabel(sourceObject)} → ${enumLabel(destObject)}`
                  : `${getTriggerLabel(run.triggeredBy)} sync`}
              </p>
              <div className="text-muted-foreground mt-1 flex min-w-0 flex-wrap items-center gap-2 text-xs">
                <span>{getTriggerLabel(run.triggeredBy)}</span>
                {sourcePlatform && destPlatform && (
                  <>
                    <span aria-hidden="true">·</span>
                    <PlatformPair
                      sourcePlatformId={sourcePlatform}
                      destPlatformId={destPlatform}
                      variant="text"
                      size="sm"
                      className="min-w-0"
                      arrowClassName="mx-0"
                    />
                  </>
                )}
              </div>
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-1.5 text-xs lg:hidden">
                <span>
                  {run.startedAt
                    ? format(new Date(run.startedAt), 'MMM d · h:mm a')
                    : 'Start time unavailable'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{recordsSynced.toLocaleString()} synced</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(run.durationMs)}</span>
              </div>
            </div>

            <div className="hidden shrink-0 items-center divide-x lg:flex">
              <div className="min-w-36 px-4">
                <p className="text-muted-foreground text-xs">Started</p>
                <p className="mt-0.5 text-sm font-medium">
                  {run.startedAt
                    ? format(new Date(run.startedAt), 'MMM d, yyyy · h:mm a')
                    : '—'}
                </p>
              </div>
              <div className="min-w-28 px-4">
                <p className="text-muted-foreground text-xs">Records synced</p>
                <p className="mt-0.5 text-sm font-medium">
                  {recordsSynced.toLocaleString()}
                </p>
              </div>
              <div className="min-w-24 px-4">
                <p className="text-muted-foreground text-xs">Duration</p>
                <p className="mt-0.5 text-sm font-medium">
                  {formatDuration(run.durationMs)}
                </p>
              </div>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
              {((run.failedCount ?? 0) > 0 || (run.skippedCount ?? 0) > 0) && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowTriage(true);
                  }}
                  className={cn(
                    'h-6 gap-1 px-2 text-[11px]',
                    (run.failedCount ?? 0) > 0
                      ? 'bg-destructive/10 text-destructive hover:bg-destructive/20'
                      : 'bg-warning/10 text-warning hover:bg-warning/20',
                  )}
                  title="Triage issues for this run"
                >
                  <Wrench className="size-3" /> Triage
                </Button>
              )}
              {loadingDetails && (
                <RefreshCw className="text-muted-foreground size-3 animate-spin" />
              )}
              <ExpandChevron open={expanded} bordered />
            </div>
          </CollapsibleTrigger>

          {run.status === 'running' && (
            <div className="flex items-center pr-3">
              <Separator orientation="vertical" className="mr-3 h-7" />
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => void handleStopRun(e)}
                disabled={stoppingRun}
                className="bg-warning/10 text-warning hover:bg-warning/20 h-6 shrink-0 px-2.5 text-xs"
                title="Stop this sync run"
              >
                {stoppingRun ? (
                  <>
                    <RefreshCw className="animate-spin" /> Stopping…
                  </>
                ) : (
                  <>
                    <XCircle /> Stop
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        <CollapsibleContent className="bg-muted/35 border-t">
          <div className="space-y-4 p-4">
            <section>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  {
                    label: 'Processed',
                    value: run.totalFetched ?? 0,
                    icon: FileText,
                    iconClassName: 'text-muted-foreground',
                  },
                  {
                    label: 'Created',
                    value: run.createdCount ?? 0,
                    icon: Plus,
                    iconClassName: 'text-success',
                  },
                  {
                    label: 'Updated',
                    value: run.updatedCount ?? 0,
                    icon: Edit2,
                    iconClassName: 'text-info',
                  },
                  {
                    label: 'Skipped',
                    value: run.skippedCount ?? 0,
                    icon: SkipForward,
                    iconClassName: 'text-warning',
                  },
                  {
                    label: 'Failed',
                    value: run.failedCount ?? 0,
                    icon: CircleAlert,
                    iconClassName: 'text-destructive',
                  },
                ].map(({ label, value, icon: MetricIcon, iconClassName }) => (
                  <div
                    key={label}
                    className="bg-card flex items-center gap-2.5 rounded-2xl border px-3 py-2.5"
                  >
                    <div className="bg-muted flex size-7 shrink-0 items-center justify-center rounded-full">
                      <MetricIcon className={cn('size-3.5', iconClassName)} />
                    </div>
                    <div>
                      <p className="text-base leading-none font-semibold">
                        {Number(value).toLocaleString()}
                      </p>
                      <p className="text-muted-foreground mt-1 text-xs">
                        {label}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {((run.failedCount ?? 0) > 0 || (run.skippedCount ?? 0) > 0) && (
              <div className="border-destructive/20 bg-destructive/5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5">
                <div className="flex items-center gap-2.5">
                  <Wrench className="text-destructive size-4 shrink-0" />
                  <div>
                    <p className="text-foreground text-sm font-semibold">
                      {(run.failedCount ?? 0) > 0
                        ? `${run.failedCount} record${run.failedCount !== 1 ? 's' : ''} failed during sync`
                        : `${run.skippedCount} record${run.skippedCount !== 1 ? 's' : ''} skipped`}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Review root cause diagnosis and recover failed records
                      with 1 click.
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowTriage(true)}
                  className="border-destructive/30 text-destructive hover:bg-destructive/10 gap-1.5 text-xs"
                >
                  <Wrench className="size-3.5" />
                  Triage Issues (
                  {(run.failedCount ?? 0) + (run.skippedCount ?? 0)})
                </Button>
              </div>
            )}

            {runMessage && (
              <div
                className={cn(
                  'flex gap-2.5 rounded-2xl border px-3.5 py-2.5',
                  displayStatus === 'failed'
                    ? 'border-destructive/25 bg-destructive/5'
                    : 'border-warning/25 bg-warning/5',
                )}
              >
                <CircleAlert
                  className={cn(
                    'mt-0.5 size-4 shrink-0',
                    displayStatus === 'failed'
                      ? 'text-destructive'
                      : 'text-warning',
                  )}
                />
                <div>
                  <p className="text-sm font-semibold">
                    {displayStatus === 'failed'
                      ? 'Why this run failed'
                      : 'Why this run stopped early'}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {runMessage}
                  </p>
                </div>
              </div>
            )}

            {detailError ? (
              <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-3xl border px-4 py-4">
                <div>
                  <p className="text-sm font-medium">
                    Could not load run details
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Check your connection and try again.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleOpenChange(true)}
                >
                  <RefreshCw /> Try again
                </Button>
              </div>
            ) : pages.length > 0 ? (
              <section>
                <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                  <HeadingPair
                    visualLevel="card"
                    level="h3"
                    title="Page Breakdown"
                    subtitle="Expand a page to review and filter only its records."
                  />
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground flex min-w-0 items-center gap-1.5 text-xs transition-colors"
                    onClick={() => {
                      navigator.clipboard.writeText(run.id);
                      toast.success('Run ID copied');
                    }}
                  >
                    <span className="max-w-56 truncate">Run ID: {run.id}</span>
                    <Copy className="size-3.5 shrink-0" />
                  </button>
                </div>
                <div className="space-y-1">
                  {pages.map((pageLog) => (
                    <PageRow
                      key={pageLog.id}
                      pg={pageLog}
                      organisationId={organisationId}
                      projectId={projectId}
                      jobId={jobId}
                      runId={run.id}
                      recordSearch={recordSearch}
                      recordContext={{
                        sourceObject,
                        destObject,
                        sourcePlatform,
                        destPlatform,
                      }}
                    />
                  ))}
                </div>
              </section>
            ) : (
              !loadingDetails && (
                <div className="bg-card text-muted-foreground rounded-3xl border px-4 py-4 text-sm">
                  {(run.totalFetched ?? 0) === 0
                    ? 'No matching records were found for this run. Nothing was changed.'
                    : 'Detailed record logs are not available for this run.'}
                </div>
              )
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
      <SuperAdminTriageDrawer
        open={showTriage}
        onOpenChange={setShowTriage}
        organisationId={organisationId}
        projectId={projectId}
        jobId={jobId}
        run={run}
        onRefreshHistory={onRefresh}
      />
    </>
  );
}

export default function OrganisationJobSyncHistorySection({
  organisationId,
  projectId,
  jobId,
  sourceObject,
  destObject,
  sourcePlatformId,
  destPlatformId,
  onJobRefresh,
}: {
  organisationId: string;
  projectId: string;
  jobId: string;
  sourceObject?: string;
  destObject?: string;
  sourcePlatformId?: string | null;
  destPlatformId?: string | null;
  onJobRefresh: () => void | Promise<void>;
}) {
  const [searchParams] = useSearchParams();
  const targetRunId = searchParams.get('runId');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState(ALL_FILTER_VALUE);
  const [triggeredBy, setTriggeredBy] = useState(ALL_FILTER_VALUE);
  const [period, setPeriod] = useState('all');
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const timeout = setTimeout(() => setSearch(searchDraft.trim()), 400);
    return () => clearTimeout(timeout);
  }, [searchDraft]);

  const since = useMemo(() => {
    if (period === 'all') return undefined;
    const date = new Date();
    date.setDate(date.getDate() - Number(period));
    return date.toISOString();
  }, [period]);

  const runFilters = useMemo(
    () => ({
      status: status === ALL_FILTER_VALUE ? undefined : status,
      triggeredBy: triggeredBy === ALL_FILTER_VALUE ? undefined : triggeredBy,
      since,
      search: search || undefined,
    }),
    [search, since, status, triggeredBy],
  );

  const runLogsQuery = useSuperAdminJobRunsQuery(
    organisationId,
    projectId,
    jobId,
    page,
    pageSize,
    runFilters,
  );

  const hasFilters =
    status !== ALL_FILTER_VALUE ||
    triggeredBy !== ALL_FILTER_VALUE ||
    period !== 'all' ||
    !!search;

  useEffect(() => {
    setPage(1);
  }, [status, triggeredBy, period, search]);

  function handlePageSizeChange(size: number) {
    setPageSize(size);
    setPage(1);
  }

  const handleRefresh = async () => {
    await onJobRefresh();
    await runLogsQuery.refetch();
  };

  const runLogs = runLogsQuery.data?.data ?? [];
  const total = runLogsQuery.data?.total ?? runLogs.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!targetRunId || runLogsQuery.isLoading) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`sa-run-row-${targetRunId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 200);
    return () => clearTimeout(timer);
  }, [targetRunId, runLogsQuery.isLoading, runLogs]);

  const clearFilters = () => {
    setStatus(ALL_FILTER_VALUE);
    setTriggeredBy(ALL_FILTER_VALUE);
    setPeriod('all');
    setSearchDraft('');
    setSearch('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 pb-2 xl:flex-row xl:items-center xl:justify-between">
        <div className="shrink-0">
          <HeadingPair
            level="h2"
            visualLevel="section"
            title="Run History"
            subtitle="Review each sync run and expand it for page and record details."
          />
        </div>

        <div
          className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end"
          aria-label="Run History filters"
        >
          <div className="relative min-w-56 flex-1 xl:w-72 xl:flex-none">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Search run or record ID…"
              aria-label="Search Run History"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value={ALL_FILTER_VALUE}>All statuses</SelectItem>
                {RUN_STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={triggeredBy} onValueChange={setTriggeredBy}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Sync type" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value={ALL_FILTER_VALUE}>All sync types</SelectItem>
                {RUN_TRIGGER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={period} onValueChange={setPeriod}>
              <SelectTrigger className="w-40">
                <CalendarDays className="text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {RUN_PERIOD_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X /> Clear
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-info/5 text-muted-foreground border-info/10 flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs">
          <Info className="text-info size-3.5 shrink-0" />
          Run filters narrow this history. Record filters stay scoped to the
          page you expand.
        </div>

        {runLogsQuery.isError ? (
          <ErrorState
            error={runLogsQuery.error}
            onRetry={() => void runLogsQuery.refetch()}
          />
        ) : runLogsQuery.isLoading ? (
          <div className="space-y-3" aria-label="Loading run history">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-20 w-full rounded-3xl" />
            ))}
          </div>
        ) : runLogs.length === 0 ? (
          <EmptyState
            icon={hasFilters ? Search : Database}
            title={hasFilters ? 'No matching runs' : 'No sync runs yet'}
            description={
              hasFilters
                ? 'Try a different record ID, status, run type, or date range.'
                : 'Run this sync job to see its history and record details here.'
            }
            action={
              hasFilters
                ? { label: 'Clear filters', onClick: clearFilters, icon: X }
                : null
            }
          />
        ) : (
          <>
            <ListStack>
              {runLogs.map((run) => (
                <RunLogRow
                  key={run.id}
                  run={run}
                  organisationId={organisationId}
                  projectId={projectId}
                  jobId={jobId}
                  fallbackSourceObject={sourceObject}
                  fallbackDestObject={destObject}
                  fallbackSourcePlatform={sourcePlatformId ?? undefined}
                  fallbackDestPlatform={destPlatformId ?? undefined}
                  recordSearch={search}
                  onRefresh={handleRefresh}
                  initiallyExpanded={run.id === targetRunId}
                />
              ))}
            </ListStack>
            <PaginationBar
              page={page}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={handlePageSizeChange}
              disabled={runLogsQuery.isFetching}
            />
          </>
        )}
      </div>
    </div>
  );
}
