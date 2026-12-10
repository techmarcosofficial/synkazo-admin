import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronRight,
  Info,
  Play,
  Sliders,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { jobsApi, type SyncRunDirection } from '@/api/jobs';
import { syncLogsApi } from '@/api/syncLogs';
import UpgradeRequiredDialog from '@/components/shared/UpgradeRequiredDialog';
import SyncRunProgress from '@/components/sync/SyncRunProgress';
import InfoTip from '@/components/shared/InfoTip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Spinner } from '@/components/ui/spinner';
import { sseClient } from '@/lib/sseClient';
import { mergeSyncProgress } from '@/lib/mergeSyncProgress';
import { cn } from '@/lib/utils';
import type {
  Job,
  ProjectEnvironment,
  SyncProgressEvent,
  SyncRun,
} from '@/types';
import { useGuideSpot, useIsGuidedJob } from '@/features/guide';

const MAX_POLL_COUNT = 180;
const STUCK_THRESHOLD = 30;

function defaultBatchSizeForLimit(recordLimit: number): number {
  return recordLimit < 100 ? 10 : 100;
}

function combineDateTime(date: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const combined = new Date(date);
  combined.setHours(hours, minutes, 0, 0);
  return combined;
}

interface LimitSyncModalProps {
  projectId: string;
  jobId: string;
  job?: Job;
  environment?: ProjectEnvironment;
  sourcePlatformId?: string | null;
  onStarted?: () => void;
  onDone?: () => void;
  onClose: () => void;
  onViewDetails?: (runId?: string) => void;
  onStepChange?: (step: 'config' | 'running' | 'done') => void;
  pipelineRequired?: boolean;
  pipelineConfigured?: boolean;
  onGoToPipeline?: () => void;
  /** Render as plain tab content (no Dialog/overlay/close button) — used inside StartSyncModal. */
  embedded?: boolean;
  /** Uses the parent section heading and moves technical fields behind disclosure. */
  compact?: boolean;
  disabled?: boolean;
  onFooterChange?: (footer: ReactNode) => void;
  /** Active limited sync run in progress (restores live progress after page refresh). */
  activeRun?: SyncRun | null;
  /** Two-way jobs: which leg the limited run syncs. */
  direction?: SyncRunDirection;
}

// DialogTitle requires Radix Dialog context — swap for a plain equivalent when embedded.
function Title({
  embedded,
  className,
  children,
}: {
  embedded: boolean;
  className?: string;
  children: ReactNode;
}) {
  return embedded ? (
    <div
      className={cn(
        'font-heading text-base leading-none font-medium',
        className,
      )}
    >
      {children}
    </div>
  ) : (
    <DialogTitle className={className}>{children}</DialogTitle>
  );
}

// Wraps step content in a Dialog when standalone, or a plain scrollable div when
// embedded as a StartSyncModal tab (no overlay/close button/escape handling needed —
// the parent Dialog already owns those).
function Frame({
  embedded,
  onClose,
  children,
}: {
  embedded: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  if (embedded) {
    return <div className="flex flex-col gap-4">{children}</div>;
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="md"
        padding="none"
        className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-4xl sm:max-h-[85vh]"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function LimitSyncModal({
  projectId,
  jobId,
  job,
  environment,
  sourcePlatformId,
  onStarted,
  onDone,
  onClose,
  onViewDetails,
  onStepChange,
  pipelineRequired = false,
  pipelineConfigured = true,
  onGoToPipeline,
  embedded = false,
  compact = false,
  disabled = false,
  onFooterChange,
  activeRun = null,
  direction,
}: LimitSyncModalProps) {
  const isSandbox = environment === 'sandbox';
  const isSandboxTest = isSandbox && !job?.lastSyncedAt;
  const isInactive = !job?.isEnabled;
  const runButtonLabel = isInactive
    ? isSandboxTest
      ? 'Run Test Sync'
      : 'Activate & Start Sync'
    : isSandboxTest
      ? 'Run Test Sync'
      : 'Start Limited Sync';
  const destinationLabel =
    environment === 'sandbox'
      ? 'the Test destination'
      : environment === 'production'
        ? 'the Live destination'
        : 'the destination';
  const pipelineBlocked = pipelineRequired && !pipelineConfigured;
  const contactDateRequired =
    sourcePlatformId === 'servicetitan' &&
    job?.sourceObject?.toLowerCase() === 'contacts';
  const isDataformaCustomers =
    sourcePlatformId === 'dataforma' &&
    job?.sourceObject?.toLowerCase() === 'customers' &&
    direction !== 'b_to_a';
  const isResumableActiveRun =
    !!activeRun?.id && activeRun.status === 'running';
  const [step, setStep] = useState(
    isResumableActiveRun ? 'running' : 'config',
  );

  useEffect(() => {
    onStepChange?.(step as 'config' | 'running' | 'done');
  }, [step, onStepChange]);

  const initialLimit = !job?.lastSyncedAt ? 5 : 100;
  const [limit, setLimit] = useState<number>(initialLimit);

  // First-run guide: a 5-record test, then the run button.
  const guided = useIsGuidedJob(jobId);
  useGuideSpot(
    guided &&
      step === 'config' &&
      !job?.lastSyncedAt &&
      (limit !== 5
        ? {
            id: 'test-limit',
            target: '[data-guide="limit-5"]',
            step: 'test',
            placement: 'bottom',
            title: 'Start small: 5 records',
            body: 'A five-record test shows exactly how your mapping lands in HubSpot without moving everything.',
          }
        : {
            id: 'test-run',
            target: '[data-guide="run-test-sync"]',
            step: 'test',
            placement: 'top',
            title: 'Run your test sync',
            body: "We'll sync 5 records and show you what was created or updated. It doesn't move the sync bookmark.",
          }),
  );
  const [startPage, setStartPage] = useState<number>(1);
  const [batchSize, setBatchSize] = useState<number>(() =>
    defaultBatchSizeForLimit(initialLimit),
  );
  const [batchSizeTouched, setBatchSizeTouched] = useState(false);

  const updateLimit = (nextLimit: number) => {
    setLimit(nextLimit);
    setErrors((e) => ({ ...e, limit: '' }));
    if (!batchSizeTouched) {
      setBatchSize(defaultBatchSizeForLimit(nextLimit));
    }
  };
  const [filterByDate, setFilterByDate] = useState(contactDateRequired);
  const dateFilterEnabled = contactDateRequired || filterByDate;
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [startTime, setStartTime] = useState('00:00');
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [endTime, setEndTime] = useState('23:59');
  const [startingCustomerIdInput, setStartingCustomerIdInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [runLog, setRunLog] = useState<SyncRun | null>(
    isResumableActiveRun ? activeRun : null,
  );
  const [liveProgress, setLiveProgress] = useState<SyncProgressEvent | null>(
    null,
  );
  const [stopping, setStopping] = useState(false);
  const [stuckWarning, setStuckWarning] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [upgradeDialog, setUpgradeDialog] = useState<{
    open: boolean;
    message: string;
  }>({ open: false, message: '' });
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCount = useRef(0);
  const lastFetched = useRef(0);
  const stuckCount = useRef(0);
  const activeRunId = useRef<string | null>(
    isResumableActiveRun ? activeRun.id : null,
  );
  const resumedRunIdRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    },
    [],
  );

  // Resume live polling when LimitSyncModal mounts (or updates) while a limited run is already running.
  useEffect(() => {
    if (!activeRun?.id || activeRun.status !== 'running') return;
    if (resumedRunIdRef.current === activeRun.id) return;
    if (step === 'running' && activeRunId.current === activeRun.id && pollRef.current)
      return;
    resumedRunIdRef.current = activeRun.id;
    activeRunId.current = activeRun.id;
    setRunLog((prev) => prev ?? activeRun);
    setStep('running');
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(() => pollRun(activeRun.id), 2000);
  }, [activeRun?.id, activeRun?.status]);

  useEffect(() => {
    if (step !== 'running') return;
    return sseClient.on('sync:progress', (data: unknown) => {
      if (!data || typeof data !== 'object') return;
      const event = data as SyncProgressEvent;
      if (String(event.jobId) !== String(jobId)) return;
      if (activeRunId.current && event.runId !== activeRunId.current) return;
      setLiveProgress((previous) => {
        return mergeSyncProgress(previous, event);
      });
    });
  }, [jobId, step]);

  const safeLimit = Math.max(1, limit || 1);
  const safeBatch = Math.max(10, Math.min(500, batchSize || 100));
  const safeStart = Math.max(1, startPage || 1);
  const estBatches = Math.ceil(safeLimit / safeBatch);
  const estSrcPages = Math.ceil(safeLimit / 100);
  const srcPageEnd = safeStart + estSrcPages - 1;
  const progress =
    liveProgress && (!runLog || liveProgress.runId === runLog.id)
      ? liveProgress
      : null;
  const created = Math.max(
    runLog?.createdCount ?? 0,
    progress?.createdCount ?? 0,
  );
  const updated = Math.max(
    runLog?.updatedCount ?? 0,
    progress?.updatedCount ?? 0,
  );
  const skipped = Math.max(
    runLog?.skippedCount ?? 0,
    progress?.skippedCount ?? 0,
  );
  const failed = Math.max(runLog?.failedCount ?? 0, progress?.failedCount ?? 0);
  const attempted = Math.max(
    created + updated + skipped + failed,
    progress?.recordsAttempted ?? 0,
    (progress?.recordsProcessed ?? 0) + (progress?.failedCount ?? 0),
    (runLog?.recordsProcessed ?? 0) + (runLog?.failedCount ?? 0),
  );
  const completedBatches = Math.max(
    runLog?.totalPages ?? 0,
    progress?.page ?? 0,
  );

  const validate = () => {
    const e: Record<string, string> = {};
    if (!limit || limit < 1) e.limit = 'Must be at least 1';
    if (limit > 50000) e.limit = 'Max 50 000 records per limit sync';
    if (startPage < 1) e.startPage = 'Must be at least 1';
    if (batchSize < 10) e.batchSize = 'Min batch size is 10';
    if (batchSize > 500) e.batchSize = 'Max batch size is 500';
    if (isDataformaCustomers) {
      const trimmed = startingCustomerIdInput.trim();
      if (trimmed !== '' && !/^\d+$/.test(trimmed)) {
        e.startingCustomerId =
          'Enter a valid non-negative integer Customer ID';
      }
    } else if (dateFilterEnabled) {
      if (contactDateRequired && !startDate)
        e.startDate =
          'Start Date is required for ServiceTitan Customer Contacts';
      if (!startDate && !endDate && !contactDateRequired)
        e.startDate = 'Select a Start Date or End Date';
      const start = startDate
        ? combineDateTime(startDate, startTime)
        : undefined;
      const end = endDate ? combineDateTime(endDate, endTime) : undefined;
      if (start && end && start > end)
        e.endDate = 'End Date must be after Start Date';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const pollRun = async (runLogId: string) => {
    pollCount.current += 1;

    if (pollCount.current > MAX_POLL_COUNT) {
      setTimedOut(true);
      setStep('done');
      return;
    }

    try {
      const updated = await syncLogsApi.getRunLog(projectId, jobId, runLogId);
      setRunLog(updated);

      const fetched = updated?.totalFetched ?? 0;
      if (fetched === lastFetched.current) {
        stuckCount.current += 1;
        if (stuckCount.current >= STUCK_THRESHOLD) setStuckWarning(true);
      } else {
        lastFetched.current = fetched;
        stuckCount.current = 0;
        setStuckWarning(false);
      }

      if (updated?.status === 'running') {
        pollRef.current = setTimeout(() => pollRun(runLogId), 2000);
      } else {
        onDone?.();
      }
    } catch {
      stuckCount.current += 1;
      if (stuckCount.current >= STUCK_THRESHOLD) setStuckWarning(true);
      if (pollCount.current <= MAX_POLL_COUNT) {
        pollRef.current = setTimeout(() => pollRun(runLogId), 3000);
      }
    }
  };

  const findAndPollLatestRun = async (triggerTime: number) => {
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => setTimeout(r, attempt === 0 ? 600 : 800));
      try {
        const res = await syncLogsApi.listRunLogs(projectId, jobId, {
          limit: 1,
        });
        const latest = (res.data || [])[0];
        if (latest) {
          const runStarted = latest.startedAt
            ? new Date(latest.startedAt).getTime()
            : 0;
          if (runStarted >= triggerTime - 3000) {
            activeRunId.current = latest.id;
            setRunLog(latest);
            if (latest.status === 'running') {
              if (pollRef.current) clearTimeout(pollRef.current);
              pollRef.current = setTimeout(() => pollRun(latest.id), 2000);
            } else {
              onDone?.();
            }
            return;
          }
        }
      } catch {
        /* retry */
      }
    }
    try {
      const res = await syncLogsApi.listRunLogs(projectId, jobId, { limit: 1 });
      const latest = (res.data || [])[0];
      if (latest) {
        activeRunId.current = latest.id;
        setRunLog(latest);
        if (latest.status === 'running') {
          pollRef.current = setTimeout(() => pollRun(latest.id), 2000);
          return;
        }
      }
    } catch {
      /* ignore */
    }
    onDone?.();
  };

  const handleStart = async () => {
    if (!validate()) return;
    setStep('running');
    pollCount.current = 0;
    stuckCount.current = 0;
    lastFetched.current = 0;
    setStuckWarning(false);
    setTimedOut(false);
    setLiveProgress(null);
    setRunLog(null);
    activeRunId.current = null;
    const triggerTime = Date.now();
    try {
      if (!job?.isEnabled) {
        try {
          await jobsApi.toggleJob(projectId, jobId);
          toast.success('Job activated.');
        } catch {
          // Proceed with sync attempt
        }
      }
      const trimmedCustomerId = startingCustomerIdInput.trim();
      const startingCustomerId =
        isDataformaCustomers && /^\d+$/.test(trimmedCustomerId)
          ? parseInt(trimmedCustomerId, 10)
          : undefined;
      const resp = (await jobsApi.limitSync(projectId, jobId, {
        limit: safeLimit,
        startPage: safeStart,
        batchSize: safeBatch,
        direction,
        ...(startingCustomerId !== undefined && { startingCustomerId }),
        ...(!isDataformaCustomers &&
          dateFilterEnabled &&
          startDate && {
            startDate: combineDateTime(startDate, startTime).toISOString(),
          }),
        ...(!isDataformaCustomers &&
          dateFilterEnabled &&
          endDate && {
            endDate: combineDateTime(endDate, endTime).toISOString(),
          }),
      })) as { alreadyRunning?: boolean } | undefined;
      if (resp?.alreadyRunning) {
        setStep('config');
        toast.error(
          'A sync is already in progress. Stop it first or wait for it to finish.',
        );
        return;
      }
      onStarted?.();
      await findAndPollLatestRun(triggerTime);
    } catch (err) {
      const e = err as {
        response?: { data?: { message?: string; code?: string } };
      };
      setStep('config');
      if (e?.response?.data?.code === 'PLAN_LIMIT_RECORDS') {
        setUpgradeDialog({
          open: true,
          message:
            e.response!.data!.message ??
            "You've reached your plan's monthly record sync limit.",
        });
      } else {
        toast.error(e?.response?.data?.message ?? 'Failed to start limit sync');
      }
    }
  };

  const handleStop = async () => {
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
    setStopping(true);
    try {
      await jobsApi.stopJob(projectId, jobId);
      toast.success(
        'Stop signal sent. Run will finish its current batch then stop.',
      );
      if (activeRunId.current) {
        const updated = await syncLogsApi.getRunLog(
          projectId,
          jobId,
          activeRunId.current,
        );
        setRunLog(updated);
      }
    } catch {
      toast.error('Could not send stop signal — check Run History.');
    }
    setStopping(false);
    onDone?.();
  };

  const isFinished =
    step === 'running' && !!runLog && runLog.status !== 'running';
  const runSucceeded =
    isFinished &&
    !!runLog &&
    ['completed', 'success'].includes(runLog.status) &&
    (!runLog.executionStatus ||
      ['completed', 'success'].includes(runLog.executionStatus)) &&
    failed === 0;
  const showGuidedDetails = guided && runSucceeded;
  const exitLabel = showGuidedDetails
    ? 'View details'
    : runSucceeded
      ? 'Done'
      : 'Back to overview';
  const handleExit =
    showGuidedDetails && onViewDetails
      ? () => onViewDetails(runLog?.id)
      : onClose;

  const footerNode = (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      {step === 'config' ? (
        <Button
          onClick={handleStart}
          disabled={pipelineBlocked || disabled}
          data-guide="run-test-sync"
        >
          <Play /> {runButtonLabel}
        </Button>
      ) : isFinished ? (
        <>
          <Button
            variant="outline"
            onClick={() => {
              setStep('config');
              setRunLog(null);
              setLiveProgress(null);
            }}
          >
            Run another sync
          </Button>
          <Button onClick={handleExit}>{exitLabel}</Button>
        </>
      ) : (
        <Button variant="outline" onClick={onClose}>
          {exitLabel}
        </Button>
      )}
    </div>
  );

  useEffect(() => {
    if (onFooterChange) {
      onFooterChange(footerNode);
    }
  }, [
    step,
    isFinished,
    runSucceeded,
    guided,
    runLog?.id,
    safeLimit,
    safeStart,
    safeBatch,
    dateFilterEnabled,
    startDate,
    startTime,
    endDate,
    endTime,
    startingCustomerIdInput,
    pipelineBlocked,
    disabled,
    runButtonLabel,
    direction,
    onFooterChange,
    onClose,
    onViewDetails,
  ]);

  return (
    <>
      <Frame embedded={embedded} onClose={onClose}>
        {step === 'config' && (
          <>
            {!compact && (
              <div className="border-border/60 shrink-0 border-b px-6 pt-6 pb-4">
                <DialogHeader>
                  <Title
                    embedded={embedded}
                    className="flex items-center gap-3"
                  >
                    <div className="bg-primary/10 flex size-8 items-center justify-center rounded-lg">
                      <Sliders className="text-primary size-4" />
                    </div>
                    <div>
                      <div>
                        {isSandbox ? 'Test Run' : 'Limited Run'}
                      </div>
                      <p className="text-muted-foreground flex items-center gap-1 text-xs font-normal">
                        {job?.sourceObject} <ArrowRight className="size-3" />{' '}
                        {job?.destObject}
                      </p>
                    </div>
                  </Title>
                </DialogHeader>
              </div>
            )}

            <div
              className={cn(
                'min-h-0 flex-1 space-y-2.5 overflow-y-auto',
                !embedded && 'px-5 py-3.5',
              )}
            >
              {pipelineBlocked && (
                <Alert variant="destructive" className="px-3 py-2">
                  <AlertTriangle className="size-4 shrink-0" />
                  <AlertDescription className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:justify-between [&_p:not(:last-child)]:mb-0">
                    <div className="space-y-0.5">
                      <p className="text-foreground font-semibold">
                        Pipeline not configured
                      </p>
                      <p>
                        This job syncs to <strong>{job?.destObject}</strong>,
                        which requires a HubSpot pipeline. Configure one before
                        running the sync.
                      </p>
                    </div>
                    {onGoToPipeline && (
                      <Button
                        size="xs"
                        onClick={onGoToPipeline}
                        className="shrink-0 self-start sm:self-center"
                      >
                        <ArrowRight /> Go to Pipeline
                      </Button>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              <Alert className="bg-primary/5 border-primary/20 px-3 py-2">
                <Info className="text-primary size-4 shrink-0" />
                <AlertDescription className="flex items-center gap-1.5 text-xs">
                  <span className="text-foreground font-semibold">
                    {isSandboxTest
                      ? 'Test Run (Recommended)'
                      : 'About Limited Runs'}
                  </span>
                  <InfoTip>
                    {isSandboxTest
                      ? 'Run a small sample through your field mappings. This adds or updates records in your Test destination and won’t change where your regular sync is up to.'
                      : `Process a controlled subset using this job's existing sync rules. This adds or updates records in ${destinationLabel} and won’t change where your regular sync is up to.`}
                  </InfoTip>
                </AlertDescription>
              </Alert>

              <div className="space-y-1">
                <p className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                  Quick Record Limits
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    data-guide="limit-5"
                    variant={limit === 5 ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => updateLimit(5)}
                    className="h-6.5 px-2.5 text-[11px]"
                  >
                    {isSandboxTest
                      ? '5 Records (Recommended Test)'
                      : '5 Records'}
                  </Button>
                  <Button
                    type="button"
                    variant={limit === 50 ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => updateLimit(50)}
                    className="h-6.5 px-2.5 text-[11px]"
                  >
                    50 Records
                  </Button>
                  <Button
                    type="button"
                    variant={limit === 100 ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => updateLimit(100)}
                    className="h-6.5 px-2.5 text-[11px]"
                  >
                    100 Records
                  </Button>
                </div>
              </div>

              <FieldGroup>
                <Field data-invalid={!!errors.limit}>
                  <FieldLabel htmlFor="limit-count" className="text-xs">
                    Number of records
                  </FieldLabel>
                  <Input
                    id="limit-count"
                    type="number"
                    min={1}
                    max={50000}
                    value={limit}
                    onChange={(e) => updateLimit(parseInt(e.target.value) || 0)}
                    placeholder="e.g. 100"
                    aria-invalid={!!errors.limit}
                    className="h-8 text-xs"
                  />
                  {errors.limit && (
                    <p className="text-destructive text-xs">{errors.limit}</p>
                  )}
                  <p className="text-muted-foreground text-[10px] leading-tight">
                    Max 50,000 per run
                  </p>
                </Field>
              </FieldGroup>

              <Collapsible className="space-y-2">
                <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs font-medium">
                  <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
                  Advanced (page &amp; batch size)
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="grid gap-2 sm:grid-cols-2">
                <Field data-invalid={!!errors.startPage}>
                  <FieldLabel htmlFor="start-page" className="text-xs">
                    Starting page
                  </FieldLabel>
                  <Input
                    id="start-page"
                    type="number"
                    min={1}
                    value={startPage}
                    onChange={(e) =>
                      setStartPage(parseInt(e.target.value) || 1)
                    }
                    placeholder="1"
                    aria-invalid={!!errors.startPage}
                    className="h-8 text-xs"
                  />
                  {errors.startPage && (
                    <p className="text-destructive text-xs">
                      {errors.startPage}
                    </p>
                  )}
                  <p className="text-muted-foreground text-[10px] leading-tight">
                    Source API page to start from
                  </p>
                </Field>
                <Field data-invalid={!!errors.batchSize}>
                  <FieldLabel htmlFor="batch-size" className="text-xs">
                    Records per batch
                  </FieldLabel>
                  <Input
                    id="batch-size"
                    type="number"
                    min={10}
                    max={500}
                    value={batchSize}
                    onChange={(e) => {
                      setBatchSizeTouched(true);
                      setBatchSize(
                        parseInt(e.target.value) ||
                          defaultBatchSizeForLimit(limit),
                      );
                    }}
                    placeholder={String(defaultBatchSizeForLimit(limit))}
                    aria-invalid={!!errors.batchSize}
                    className="h-8 text-xs"
                  />
                  {errors.batchSize && (
                    <p className="text-destructive text-xs">
                      {errors.batchSize}
                    </p>
                  )}
                  <p className="text-muted-foreground text-[10px] leading-tight">
                    Between 10 and 500 records
                  </p>
                </Field>
                  </FieldGroup>
                </CollapsibleContent>
              </Collapsible>

              {isDataformaCustomers ? (
                <div className="border-border/60 space-y-2 rounded-xl border p-3">
                  <Field
                    data-invalid={!!errors.startingCustomerId}
                    className="space-y-1"
                  >
                    <FieldLabel
                      htmlFor="limited-starting-customer-id"
                      className="text-xs"
                    >
                      Starting Customer ID
                    </FieldLabel>
                    <Input
                      id="limited-starting-customer-id"
                      type="number"
                      min={0}
                      step={1}
                      value={startingCustomerIdInput}
                      onChange={(e) =>
                        setStartingCustomerIdInput(e.target.value)
                      }
                      placeholder="Leave empty to sync newest records"
                      aria-invalid={!!errors.startingCustomerId}
                      className="h-8 text-xs"
                    />
                    {errors.startingCustomerId && (
                      <p className="text-destructive text-xs">
                        {errors.startingCustomerId}
                      </p>
                    )}
                    <p className="text-muted-foreground text-[10px] leading-tight">
                      High-water mark: only customers with ID greater than or
                      equal to this value will be synced.
                    </p>
                  </Field>
                </div>
              ) : (
                <div className="border-border/60 space-y-2 rounded-xl border p-3">
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id="limited-date-filter"
                      checked={dateFilterEnabled}
                      disabled={contactDateRequired}
                      onCheckedChange={(checked) =>
                        setFilterByDate(checked === true)
                      }
                    />
                    <div className="space-y-0.5">
                      <FieldLabel
                        htmlFor="limited-date-filter"
                        className="text-xs"
                      >
                        Filter by date range
                      </FieldLabel>
                      {contactDateRequired && (
                        <p className="text-muted-foreground text-[10px]">
                          Required by ServiceTitan for Customer Contacts. Select a
                          Start Date.
                        </p>
                      )}
                    </div>
                  </div>
                  {dateFilterEnabled && (
                    <FieldGroup className="grid gap-2 sm:grid-cols-2">
                      <Field
                        data-invalid={!!errors.startDate}
                        className="space-y-1"
                      >
                        <FieldLabel className="text-xs">Start Date</FieldLabel>
                        <div className="flex gap-2">
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className="h-8 min-w-0 flex-1 justify-start text-xs font-normal"
                              >
                                <CalendarIcon className="size-3.5 shrink-0" />
                                {startDate
                                  ? format(startDate, 'MMM d, yyyy')
                                  : 'Start date'}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                              <Calendar
                                mode="single"
                                selected={startDate}
                                onSelect={setStartDate}
                                disabled={(date) =>
                                  date > new Date() ||
                                  (!!endDate && date > endDate)
                                }
                              />
                            </PopoverContent>
                          </Popover>
                          <Input
                            type="time"
                            aria-label="Start time"
                            className="h-8 w-24 shrink-0 text-xs"
                            value={startTime}
                            onChange={(event) => setStartTime(event.target.value)}
                            disabled={!startDate}
                          />
                        </div>
                        {errors.startDate && (
                          <p className="text-destructive text-xs">
                            {errors.startDate}
                          </p>
                        )}
                      </Field>
                      <Field
                        data-invalid={!!errors.endDate}
                        className="space-y-1"
                      >
                        <FieldLabel className="text-xs">End Date</FieldLabel>
                        <div className="flex gap-2">
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className="h-8 min-w-0 flex-1 justify-start text-xs font-normal"
                              >
                                <CalendarIcon className="size-3.5 shrink-0" />
                                {endDate
                                  ? format(endDate, 'MMM d, yyyy')
                                  : 'End date'}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                              <Calendar
                                mode="single"
                                selected={endDate}
                                onSelect={setEndDate}
                                disabled={(date) =>
                                  date > new Date() ||
                                  (!!startDate && date < startDate)
                                }
                              />
                            </PopoverContent>
                          </Popover>
                          <Input
                            type="time"
                            aria-label="End time"
                            className="h-8 w-24 shrink-0 text-xs"
                            value={endTime}
                            onChange={(event) => setEndTime(event.target.value)}
                            disabled={!endDate}
                          />
                        </div>
                        {errors.endDate && (
                          <p className="text-destructive text-xs">
                            {errors.endDate}
                          </p>
                        )}
                      </Field>
                    </FieldGroup>
                  )}
                </div>
              )}

              <Card className="bg-muted/30 border-muted py-0">
                <CardContent className="space-y-1.5 p-3">
                  <p className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                    Run summary
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground text-xs">
                        Records
                      </span>
                      <ChevronRight className="text-muted-foreground size-3" />
                      <span className="text-xs font-semibold">
                        up to {safeLimit.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground text-xs">
                        Batches
                      </span>
                      <ChevronRight className="text-muted-foreground size-3" />
                      <span className="text-xs font-semibold">
                        {estBatches}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground text-xs">
                        Source pages
                      </span>
                      <ChevronRight className="text-muted-foreground size-3" />
                      <span className="text-xs font-semibold">
                        {safeStart === srcPageEnd
                          ? safeStart
                          : `${safeStart}–${srcPageEnd}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground text-xs">
                        Records per batch
                      </span>
                      <ChevronRight className="text-muted-foreground size-3" />
                      <span className="text-xs font-semibold">{safeBatch}</span>
                    </div>
                  </div>
                  <p className="text-muted-foreground text-[10px] leading-tight">
                    Source page estimates assume ~500 records per page. Actual
                    counts depend on the API response.
                  </p>
                </CardContent>
              </Card>
            </div>

            {!compact && !embedded ? (
              <DialogFooter className="bg-muted/20 shrink-0 border-t px-6 py-4">
                <Button variant="outline" onClick={onClose} className="flex-1">
                  Cancel
                </Button>
                <Button
                  onClick={handleStart}
                  disabled={pipelineBlocked || disabled}
                  className="flex-1"
                  data-guide="run-test-sync"
                >
                  <Play /> {runButtonLabel}
                </Button>
              </DialogFooter>
            ) : !onFooterChange ? (
              <div className="border-border/60 bg-muted/20 -mx-6 mt-6 -mb-6 flex flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:justify-end">
                <Button
                  onClick={handleStart}
                  disabled={pipelineBlocked || disabled}
                  data-guide="run-test-sync"
                >
                  <Play /> {runButtonLabel}
                </Button>
              </div>
            ) : null}
          </>
        )}

        {step === 'running' && (
          <div className="flex flex-col gap-4">
            <SyncRunProgress
              embedded
              className={!embedded ? 'px-4 py-3' : undefined}
              runId={runLog?.id}
              jobId={jobId}
              status={runLog?.status ? runLog.status : 'running'}
              variant="compact"
              defaultOpen={false}
              totalRecords={
                progress?.totalRecords ?? runLog?.recordLimit ?? safeLimit
              }
              processedRecords={attempted}
              completedBatches={completedBatches}
              currentBatch={progress?.currentBatch}
              batchProcessed={progress?.batchProcessed}
              batchTotal={progress?.batchTotal}
              totalBatches={
                progress?.totalBatches ??
                (runLog?.recordLimit
                  ? Math.ceil(runLog.recordLimit / safeBatch)
                  : estBatches)
              }
              createdCount={created}
              updatedCount={updated}
              skippedCount={skipped}
              failedCount={failed}
              startedAt={runLog?.startedAt}
              finishedAt={runLog?.finishedAt}
              durationMs={runLog?.durationMs}
              triggeredBy={runLog?.triggeredBy ?? 'limit_sync'}
              sourceLabel={runLog?.sourceObject ?? job?.sourceObject}
              destinationLabel={runLog?.destObject ?? job?.destObject}
              errorMessage={runLog?.errorMessage}
              onStop={
                !runLog || runLog.status === 'running'
                  ? () => void handleStop()
                  : undefined
              }
              stopping={stopping}
            />

            {stuckWarning &&
              !timedOut &&
              (!runLog || runLog.status === 'running') && (
                <Alert className="bg-warning/10 border-warning/25 py-2">
                  <AlertTriangle className="text-warning size-3.5" />
                  <AlertDescription className="text-warning text-xs">
                    No progress in the last 60 seconds — the run may be stuck.
                    You can stop it below.
                  </AlertDescription>
                </Alert>
              )}

            {!compact && !embedded && (
              <DialogFooter className="bg-muted/20 shrink-0 border-t px-6 py-4">
                {isFinished && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setStep('config');
                      setRunLog(null);
                      setLiveProgress(null);
                    }}
                    className="flex-1"
                  >
                    Run another sync
                  </Button>
                )}
                <Button onClick={handleExit} className="flex-1">
                  {exitLabel}
                </Button>
              </DialogFooter>
            )}
          </div>
        )}

        {step === 'done' && (
          <>
            {!embedded && (
              <DialogHeader className="sr-only">
                <DialogTitle>Sync timed out</DialogTitle>
              </DialogHeader>
            )}
            <div className="flex-1 space-y-4 overflow-y-auto">
              {timedOut && (
                <Alert className="bg-warning/10 border-warning/25">
                  <AlertTriangle className="text-warning" />
                  <AlertDescription className="text-warning">
                    Stopped polling after 6 minutes — the run may still be
                    running in the background. Check{' '}
                    <strong>Run History</strong> for the final status.
                  </AlertDescription>
                </Alert>
              )}
            </div>
            {!compact && (
              <DialogFooter>
                <Button variant="outline" onClick={onClose} className="w-full">
                  {exitLabel}
                </Button>
              </DialogFooter>
            )}
          </>
        )}
      </Frame>
      <UpgradeRequiredDialog
        open={upgradeDialog.open}
        onOpenChange={(open) => setUpgradeDialog({ ...upgradeDialog, open })}
        message={upgradeDialog.message}
      />
    </>
  );
}
