import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronRight,
  Clock,
  GitBranch,
  Info,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { jobsApi, type SyncRunDirection } from '@/api/jobs';
import { superAdminOperationsApi } from '@/api/superAdminOperations';
import { ChoiceCardItem } from '@/components/form/ChoiceCard';
import HeadingPair from '@/components/shared/HeadingPair';
import InfoTip from '@/components/shared/InfoTip';
import StatusBadge from '@/components/shared/StatusBadge';
import SyncRunProgress from '@/components/sync/SyncRunProgress';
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
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { RadioGroup } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';
import { mergeSyncProgress } from '@/lib/mergeSyncProgress';
import { sseClient } from '@/lib/sseClient';
import { cn } from '@/lib/utils';
import {
  useRunSuperAdminJobMutation,
  useSetSuperAdminJobEnabledMutation,
} from '@/queries/useSuperAdmin';
import type { SyncEstimate, SyncProgressEvent, SyncRun } from '@/types';
import type {
  SuperAdminJobDetail,
  SuperAdminProjectDetail,
} from '@/types/superAdmin';

const MAX_POLL_COUNT = 180;
const STUCK_THRESHOLD = 30;
const QUICK_LIMIT_PRESETS = [5, 50, 100] as const;

function defaultBatchSizeForLimit(recordLimit: number): number {
  return recordLimit < 100 ? 10 : 100;
}

function combineDateTime(date: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const combined = new Date(date);
  combined.setHours(hours || 0, minutes || 0, 0, 0);
  return combined;
}

function fmtDuration(sec: number | null | undefined): string {
  if (sec == null) return '—';
  if (sec < 60) return `~${Math.max(1, Math.round(sec))}s`;
  if (sec < 3600) return `~${Math.round(sec / 60)} min`;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return m > 0 ? `~${h}h ${m}m` : `~${h}h`;
}

function fmtDate(d?: string | Date | null): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return format(date, 'MMM d, yyyy · h:mm a');
}

function DateTimePickerField({
  label,
  date,
  onDateChange,
  time,
  onTimeChange,
  timeAriaLabel,
  placeholder,
  disabledDate,
  hint,
  error,
}: {
  label: string;
  date: Date | undefined;
  onDateChange: (next?: Date) => void;
  time: string;
  onTimeChange: (next: string) => void;
  timeAriaLabel: string;
  placeholder: string;
  disabledDate: (date: Date) => boolean;
  hint?: string;
  error?: string;
}) {
  return (
    <Field data-invalid={!!error} className="space-y-1">
      <FieldLabel className="text-xs">{label}</FieldLabel>
      <div className="flex gap-2">
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className={cn(
                'h-8 min-w-0 flex-1 shrink justify-start overflow-hidden text-xs font-normal',
                !date && 'text-muted-foreground',
              )}
            >
              <CalendarIcon className="size-3.5 shrink-0" />
              <span className="truncate">
                {date ? format(date, 'MMM d, yyyy') : placeholder}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={date}
              onSelect={onDateChange}
              disabled={disabledDate}
            />
          </PopoverContent>
        </Popover>
        <Input
          type="time"
          aria-label={timeAriaLabel}
          className="h-8 w-24 shrink-0 text-xs"
          value={time}
          onChange={(event) => onTimeChange(event.target.value)}
          disabled={!date}
        />
      </div>
      {error && <p className="text-destructive text-xs">{error}</p>}
      {hint && (
        <p className="text-muted-foreground text-[10px] leading-tight">
          {hint}
        </p>
      )}
    </Field>
  );
}

export default function OrganisationJobRunSyncPanel({
  organisationId,
  project,
  job,
  activeRunLog,
  pipelineRequired,
  pipelineConfigured,
  onGoToPipeline,
  onGoToOverview,
  onViewHistory,
  onStarted,
  onFinished,
}: {
  organisationId: string;
  project: SuperAdminProjectDetail;
  job: SuperAdminJobDetail;
  activeRunLog?: SyncRun | null;
  pipelineRequired: boolean;
  pipelineConfigured: boolean;
  onGoToPipeline: () => void;
  onGoToOverview: () => void;
  onViewHistory: (runId?: string | null) => void;
  onStarted: (bullJobId: string | null) => void;
  onFinished: () => void;
}) {
  const isSandbox = project.activeEnvironment === 'sandbox';
  const hasBaseline = Boolean(job.lastSyncedAt);
  const pipelineBlocked = pipelineRequired && !pipelineConfigured;
  const isTwoWay = job.syncDirection === 'two_way';
  const isSandboxTest = isSandbox && !job.lastSyncedAt;

  const activeLimitRun =
    activeRunLog?.id &&
    activeRunLog.status === 'running' &&
    activeRunLog.triggeredBy === 'limit_sync'
      ? activeRunLog
      : null;

  const [runType, setRunType] = useState<'all' | 'limited'>(
    activeLimitRun || !hasBaseline ? 'limited' : 'all',
  );
  const [direction, setDirection] = useState<SyncRunDirection>('a_to_b');

  // Limited run state (matching LimitSyncModal)
  const initialLimit = !job.lastSyncedAt ? 5 : 100;
  const [limit, setLimit] = useState<number>(initialLimit);
  const [startPage, setStartPage] = useState<number>(1);
  const [batchSize, setBatchSize] = useState<number>(() =>
    defaultBatchSizeForLimit(initialLimit),
  );
  const [batchSizeTouched, setBatchSizeTouched] = useState(false);

  const contactDateRequired =
    project.sourcePlatformId === 'servicetitan' &&
    job.sourceObject?.toLowerCase() === 'contacts';
  const isDataformaCustomers =
    project.sourcePlatformId === 'dataforma' &&
    job.sourceObject?.toLowerCase() === 'customers' &&
    direction !== 'b_to_a';

  const [filterByDate, setFilterByDate] = useState(contactDateRequired);
  const dateFilterEnabled = contactDateRequired || filterByDate;
  const [limitStartDate, setLimitStartDate] = useState<Date | undefined>();
  const [limitStartTime, setLimitStartTime] = useState('00:00');
  const [limitEndDate, setLimitEndDate] = useState<Date | undefined>();
  const [limitEndTime, setLimitEndTime] = useState('23:59');
  const [limitCustomerIdInput, setLimitCustomerIdInput] = useState('');
  const [limitErrors, setLimitErrors] = useState<Record<string, string>>({});

  const isResumableActiveRun =
    !!activeLimitRun?.id && activeLimitRun.status === 'running';
  const [limitStep, setLimitStep] = useState<'config' | 'running' | 'done'>(
    isResumableActiveRun ? 'running' : 'config',
  );
  const [runLog, setRunLog] = useState<SyncRun | null>(
    isResumableActiveRun ? activeLimitRun : null,
  );
  const [liveProgress, setLiveProgress] = useState<SyncProgressEvent | null>(
    null,
  );
  const [stopping, setStopping] = useState(false);
  const [stuckWarning, setStuckWarning] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCount = useRef(0);
  const lastFetched = useRef(0);
  const stuckCount = useRef(0);
  const activeRunId = useRef<string | null>(
    isResumableActiveRun ? activeLimitRun!.id : null,
  );
  const resumedRunIdRef = useRef<string | null>(null);

  // Sync All state (matching SyncAllTab)
  const hasInterruptedRange =
    job.syncAllPage != null &&
    Boolean(job.syncAllRangeStart || job.syncAllRangeEnd);
  const [allStartDate, setAllStartDate] = useState<Date | undefined>();
  const [allStartTime, setAllStartTime] = useState('00:00');
  const [allEndDate, setAllEndDate] = useState<Date | undefined>(
    () => new Date(),
  );
  const [allEndTime, setAllEndTime] = useState(() =>
    format(new Date(), 'HH:mm'),
  );
  const [allCustomerIdInput, setAllCustomerIdInput] = useState<string>(() =>
    job.dataformaStartingCustomerId != null &&
    job.dataformaStartingCustomerId > 0
      ? String(job.dataformaStartingCustomerId)
      : '',
  );
  const [estimate, setEstimate] = useState<SyncEstimate | null>(null);
  const [checkingEstimate, setCheckingEstimate] = useState(false);
  const [checkError, setCheckError] = useState(false);
  const [attemptedEstimate, setAttemptedEstimate] = useState(false);
  const [syncAllTriggered, setSyncAllTriggered] = useState(false);

  useEffect(() => {
    setAllCustomerIdInput(
      job.dataformaStartingCustomerId != null &&
        job.dataformaStartingCustomerId > 0
        ? String(job.dataformaStartingCustomerId)
        : '',
    );
  }, [job.id, job.dataformaStartingCustomerId]);

  useEffect(() => {
    if (activeLimitRun) setRunType('limited');
  }, [activeLimitRun]);

  useEffect(
    () => () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    },
    [],
  );

  const pollRun = async (runLogId: string) => {
    pollCount.current += 1;
    if (pollCount.current > MAX_POLL_COUNT) {
      setTimedOut(true);
      setLimitStep('done');
      return;
    }

    try {
      const updated = await superAdminOperationsApi.getJobRunLog(
        organisationId,
        project.id,
        job.id,
        runLogId,
      );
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
        pollRef.current = setTimeout(() => void pollRun(runLogId), 2000);
      } else {
        onFinished();
      }
    } catch {
      stuckCount.current += 1;
      if (stuckCount.current >= STUCK_THRESHOLD) setStuckWarning(true);
      if (pollCount.current <= MAX_POLL_COUNT) {
        pollRef.current = setTimeout(() => void pollRun(runLogId), 3000);
      }
    }
  };

  useEffect(() => {
    if (!activeLimitRun?.id || activeLimitRun.status !== 'running') return;
    if (resumedRunIdRef.current === activeLimitRun.id) return;
    if (
      limitStep === 'running' &&
      activeRunId.current === activeLimitRun.id &&
      pollRef.current
    ) {
      return;
    }
    resumedRunIdRef.current = activeLimitRun.id;
    activeRunId.current = activeLimitRun.id;
    setRunLog((prev) => prev ?? activeLimitRun);
    setLimitStep('running');
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(() => void pollRun(activeLimitRun.id), 2000);
  }, [activeLimitRun?.id, activeLimitRun?.status]);

  useEffect(() => {
    if (limitStep !== 'running') return;
    return sseClient.on('sync:progress', (data: unknown) => {
      if (!data || typeof data !== 'object') return;
      const event = data as SyncProgressEvent;
      if (String(event.jobId) !== String(job.id)) return;
      if (activeRunId.current && event.runId !== activeRunId.current) return;
      setLiveProgress((previous) => mergeSyncProgress(previous, event));
    });
  }, [job.id, limitStep]);

  const runJob = useRunSuperAdminJobMutation(organisationId, project.id, job.id);
  const setEnabled = useSetSuperAdminJobEnabledMutation(
    organisationId,
    project.id,
    job.id,
  );

  const ensureEnabled = async () => {
    if (!job.isEnabled) {
      try {
        await setEnabled.mutateAsync(true);
        toast.success('Job activated.');
      } catch {
        // Proceed with the run attempt so backend errors surface cleanly.
      }
    }
  };

  const updateLimit = (nextLimit: number) => {
    setLimit(nextLimit);
    setLimitErrors((prev) => ({ ...prev, limit: '' }));
    if (!batchSizeTouched) setBatchSize(defaultBatchSizeForLimit(nextLimit));
  };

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

  const validateLimited = () => {
    const next: Record<string, string> = {};
    if (!limit || limit < 1) next.limit = 'Must be at least 1';
    if (limit > 50000) next.limit = 'Max 50 000 records per limit sync';
    if (startPage < 1) next.startPage = 'Must be at least 1';
    if (batchSize < 10) next.batchSize = 'Min batch size is 10';
    if (batchSize > 500) next.batchSize = 'Max batch size is 500';
    if (isDataformaCustomers) {
      const trimmed = limitCustomerIdInput.trim();
      if (trimmed !== '' && !/^\d+$/.test(trimmed)) {
        next.startingCustomerId =
          'Enter a valid non-negative integer Customer ID';
      }
    } else if (dateFilterEnabled) {
      if (contactDateRequired && !limitStartDate) {
        next.startDate =
          'Start Date is required for ServiceTitan Customer Contacts';
      }
      if (!limitStartDate && !limitEndDate && !contactDateRequired) {
        next.startDate = 'Select a Start Date or End Date';
      }
      const start = limitStartDate
        ? combineDateTime(limitStartDate, limitStartTime)
        : undefined;
      const end = limitEndDate
        ? combineDateTime(limitEndDate, limitEndTime)
        : undefined;
      if (start && end && start > end) {
        next.endDate = 'End Date must be after Start Date';
      }
    }
    setLimitErrors(next);
    return Object.keys(next).length === 0;
  };

  const findAndPollLatestRun = async (triggerTime: number) => {
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => setTimeout(r, attempt === 0 ? 600 : 800));
      try {
        const res = await superAdminOperationsApi.listJobRuns(
          organisationId,
          project.id,
          job.id,
          1,
          1,
        );
        const latest = (res.data || [])[0] as unknown as SyncRun | undefined;
        if (latest) {
          const runStarted = latest.startedAt
            ? new Date(latest.startedAt).getTime()
            : 0;
          if (runStarted >= triggerTime - 3000) {
            activeRunId.current = latest.id;
            setRunLog(latest);
            if (latest.status === 'running') {
              if (pollRef.current) clearTimeout(pollRef.current);
              pollRef.current = setTimeout(() => void pollRun(latest.id), 2000);
            } else {
              onFinished();
            }
            return;
          }
        }
      } catch {
        // retry
      }
    }
    try {
      const res = await superAdminOperationsApi.listJobRuns(
        organisationId,
        project.id,
        job.id,
        1,
        1,
      );
      const latest = (res.data || [])[0] as unknown as SyncRun | undefined;
      if (latest) {
        activeRunId.current = latest.id;
        setRunLog(latest);
        if (latest.status === 'running') {
          pollRef.current = setTimeout(() => void pollRun(latest.id), 2000);
          return;
        }
      }
    } catch {
      // ignore
    }
    onFinished();
  };

  const handleLimitedRun = async () => {
    if (pipelineBlocked || runJob.isPending || !validateLimited()) return;
    setLimitStep('running');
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
      await ensureEnabled();
      const trimmedCustomerId = limitCustomerIdInput.trim();
      const startingCustomerId =
        isDataformaCustomers && /^\d+$/.test(trimmedCustomerId)
          ? parseInt(trimmedCustomerId, 10)
          : undefined;

      const resp = await runJob.mutateAsync({
        fullSync: false,
        maxRecords: safeLimit,
        startPage: safeStart,
        batchSize: safeBatch,
        ...(isTwoWay ? { direction } : {}),
        ...(startingCustomerId !== undefined ? { startingCustomerId } : {}),
        ...(!isDataformaCustomers && dateFilterEnabled && limitStartDate
          ? {
              startDate: combineDateTime(
                limitStartDate,
                limitStartTime,
              ).toISOString(),
            }
          : {}),
        ...(!isDataformaCustomers && dateFilterEnabled && limitEndDate
          ? {
              endDate: combineDateTime(
                limitEndDate,
                limitEndTime,
              ).toISOString(),
            }
          : {}),
      });

      if (resp?.alreadyRunning) {
        setLimitStep('config');
        toast.error(
          'A sync is already in progress. Stop it first or wait for it to finish.',
        );
        return;
      }
      onStarted(resp.bullJobId ?? null);
      await findAndPollLatestRun(triggerTime);
    } catch (err) {
      setLimitStep('config');
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? 'Failed to start limit sync');
    }
  };

  const handleStopLimitRun = async () => {
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
    setStopping(true);
    try {
      await jobsApi.stopJob(project.id, job.id);
      toast.success(
        'Stop signal sent. Run will finish its current batch then stop.',
      );
      if (activeRunId.current) {
        const updatedRun = await superAdminOperationsApi.getJobRunLog(
          organisationId,
          project.id,
          job.id,
          activeRunId.current,
        );
        setRunLog(updatedRun);
      }
    } catch {
      toast.error('Could not send stop signal — check Sync History.');
    }
    setStopping(false);
    onFinished();
  };

  // Sync All computations (matching SyncAllTab)
  const trimmedAllCustomerId = allCustomerIdInput.trim();
  const parsedAllCustomerId =
    trimmedAllCustomerId !== '' && /^\d+$/.test(trimmedAllCustomerId)
      ? parseInt(trimmedAllCustomerId, 10)
      : undefined;
  const invalidAllCustomerId =
    isDataformaCustomers &&
    trimmedAllCustomerId !== '' &&
    parsedAllCustomerId === undefined;

  const allStartDateTime = useMemo(
    () => (allStartDate ? combineDateTime(allStartDate, allStartTime) : undefined),
    [allStartDate, allStartTime],
  );
  const allEndDateTime = useMemo(
    () => (allEndDate ? combineDateTime(allEndDate, allEndTime) : undefined),
    [allEndDate, allEndTime],
  );

  const handleCheckEstimate = async () => {
    if (invalidAllCustomerId) return;
    setCheckingEstimate(true);
    setCheckError(false);
    setAttemptedEstimate(false);
    try {
      const res = await jobsApi.getEstimate(
        project.id,
        job.id,
        isDataformaCustomers
          ? {
              full: true,
              ...(parsedAllCustomerId !== undefined && {
                startingCustomerId: parsedAllCustomerId,
              }),
            }
          : {
              full: true,
              startDate: allStartDateTime?.toISOString(),
              endDate: allEndDateTime?.toISOString(),
            },
      );
      setEstimate(res);
    } catch {
      setCheckError(true);
    } finally {
      setCheckingEstimate(false);
      setAttemptedEstimate(true);
    }
  };

  const handleSyncAll = async (resumeInterrupted = false) => {
    if (pipelineBlocked || runJob.isPending || invalidAllCustomerId) return;
    try {
      await ensureEnabled();
      const result = await runJob.mutateAsync({
        fullSync: true,
        ...(isTwoWay ? { direction } : {}),
        ...(resumeInterrupted
          ? {}
          : isDataformaCustomers
            ? parsedAllCustomerId !== undefined
              ? { startingCustomerId: parsedAllCustomerId }
              : {}
            : {
                ...(allStartDateTime
                  ? { startDate: allStartDateTime.toISOString() }
                  : {}),
                ...(allEndDateTime
                  ? { endDate: allEndDateTime.toISOString() }
                  : {}),
              }),
      });
      if (result.alreadyRunning) {
        toast.error(
          'A sync is already in progress. Stop it first or wait for it to finish.',
        );
        return;
      }
      setSyncAllTriggered(true);
      onStarted(result.bullJobId ?? null);
      toast.success(result.message ?? 'Full sync queued.');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? 'Failed to start full sync');
    }
  };

  const isLimitRunningOrDone =
    runType === 'limited' && limitStep !== 'config';
  const isInactive = !job.isEnabled;
  const runButtonLabel = isInactive
    ? isSandboxTest
      ? 'Run Test Sync'
      : 'Activate & Start Sync'
    : isSandboxTest
      ? 'Run Test Sync'
      : 'Start Limited Sync';

  const isFinished =
    limitStep === 'running' && !!runLog && runLog.status !== 'running';
  const runSucceeded =
    isFinished &&
    !!runLog &&
    ['completed', 'success'].includes(runLog.status) &&
    (!runLog.executionStatus ||
      ['completed', 'success'].includes(runLog.executionStatus)) &&
    failed === 0;
  const exitLabel = runSucceeded ? 'Done' : 'Back to overview';

  const countAvailable = estimate?.countAvailable;
  const estimatedSeconds =
    estimate?.estimatedSeconds ?? estimate?.estimatedDurationSeconds;

  const destinationLabel =
    project.activeEnvironment === 'sandbox'
      ? 'the Test destination'
      : project.activeEnvironment === 'production'
        ? 'the Live destination'
        : 'the destination';

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 px-1 py-1">
        <HeadingPair
          title="Run Sync"
          subtitle="Sync data now without changing the automatic schedule."
        />
        {project.activeEnvironment && (
          <StatusBadge
            status={project.activeEnvironment}
            label={isSandbox ? 'Test' : 'Live'}
            title={
              isSandbox
                ? 'Test mode — your real customer data is never changed'
                : 'Live sync active'
            }
            size="sm"
          />
        )}
      </div>

      <div className="bg-card border-border/60 overflow-hidden rounded-3xl border">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="space-y-3 p-3">
              {!job.isEnabled && !isLimitRunningOrDone && (
                <Alert className="border-primary/30 bg-primary/5 text-foreground px-3 py-2">
                  <Info className="text-primary size-4 shrink-0" />
                  <AlertDescription className="flex items-center gap-1.5 text-xs">
                    <strong className="text-foreground font-semibold">
                      Starting this sync activates the job
                    </strong>
                    <InfoTip>
                      This sync job is currently inactive. Starting the sync
                      activates it automatically so records can move between
                      your platforms.
                    </InfoTip>
                  </AlertDescription>
                </Alert>
              )}

              {!isLimitRunningOrDone && (
                <div className="space-y-1.5">
                  <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    What records do you want to sync?
                  </p>
                  <RadioGroup
                    value={runType}
                    onValueChange={(value) => {
                      setRunType(value as 'all' | 'limited');
                    }}
                    className="grid gap-2 sm:grid-cols-2"
                  >
                    <ChoiceCardItem
                      value="limited"
                      id="sa-manual-run-limited"
                      title="Limited run"
                      description={
                        !hasBaseline && isSandbox
                          ? 'Recommended for first test run'
                          : 'Sync a controlled number of records'
                      }
                      disabled={job.isRunning}
                    />
                    <ChoiceCardItem
                      value="all"
                      id="sa-manual-run-all"
                      title="All records"
                      description={
                        !hasBaseline
                          ? 'Initial sync: import all historical records'
                          : 'Sync all available records'
                      }
                      disabled={job.isRunning}
                    />
                  </RadioGroup>
                </div>
              )}

              {isTwoWay && !isLimitRunningOrDone && (
                <div className="space-y-1.5">
                  <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    Which direction?
                  </p>
                  <RadioGroup
                    value={direction}
                    onValueChange={(value) =>
                      setDirection(value as SyncRunDirection)
                    }
                    className="grid gap-2 sm:grid-cols-2"
                  >
                    <ChoiceCardItem
                      value="a_to_b"
                      id="sa-manual-run-a_to_b"
                      title={`${job.sourceObject} → ${job.destObject}`}
                      description="Source to destination"
                      disabled={job.isRunning}
                    />
                    <ChoiceCardItem
                      value="b_to_a"
                      id="sa-manual-run-b_to_a"
                      title={`${job.destObject} → ${job.sourceObject}`}
                      description="Destination back to source"
                      disabled={job.isRunning}
                    />
                  </RadioGroup>
                  <p className="text-muted-foreground text-xs">
                    Manual runs only create and update records — they never
                    delete or deactivate anything.
                  </p>
                </div>
              )}

              <div className="min-w-0">
                {runType === 'all' ? (
                  <div className="space-y-3">
                    {syncAllTriggered && (
                      <Alert className="bg-primary/5 border-primary/20 px-3 py-2.5">
                        <Info className="text-primary size-4 shrink-0" />
                        <AlertDescription className="space-y-0.5 text-xs [&_p:not(:last-child)]:mb-0">
                          <p className="text-foreground font-semibold">
                            Sync started in background
                          </p>
                          <p>
                            The sync run has started. You can close this window
                            to monitor progress live on the Overview dashboard.
                          </p>
                        </AlertDescription>
                      </Alert>
                    )}

                    {pipelineBlocked && (
                      <Alert variant="destructive" className="px-3 py-2">
                        <AlertTriangle className="size-4 shrink-0" />
                        <AlertDescription className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:justify-between [&_p:not(:last-child)]:mb-0">
                          <div className="space-y-0.5">
                            <p className="text-foreground font-semibold">
                              Pipeline not configured
                            </p>
                            <p>
                              This job syncs to{' '}
                              <strong>{job.destObject}</strong>, which requires
                              a HubSpot pipeline. Configure one before running
                              the sync.
                            </p>
                          </div>
                          <Button
                            size="xs"
                            onClick={onGoToPipeline}
                            className="shrink-0 self-start sm:self-center"
                          >
                            <GitBranch className="size-3.5" /> Go to Pipeline
                            tab
                          </Button>
                        </AlertDescription>
                      </Alert>
                    )}

                    {hasInterruptedRange && (
                      <Alert className="bg-warning/10 border-warning/20 px-3 py-2">
                        <RotateCcw className="text-warning size-4 shrink-0" />
                        <AlertDescription className="space-y-1 text-xs [&_p:not(:last-child)]:mb-0">
                          <p>
                            A previous Sync All ran from{' '}
                            <strong className="text-foreground">
                              {fmtDate(job.syncAllRangeStart)}
                            </strong>{' '}
                            to{' '}
                            <strong className="text-foreground">
                              {fmtDate(job.syncAllRangeEnd)}
                            </strong>{' '}
                            and stopped
                            {job.syncAllProgressDate && (
                              <>
                                {' '}
                                at{' '}
                                <strong className="text-foreground">
                                  {fmtDate(job.syncAllProgressDate)}
                                </strong>
                              </>
                            )}
                            .
                          </p>
                          <p className="text-muted-foreground">
                            You can{' '}
                            <button
                              type="button"
                              onClick={() => void handleSyncAll(true)}
                              disabled={pipelineBlocked || job.isRunning}
                              className="text-primary inline cursor-pointer font-semibold underline underline-offset-2 hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              resume previous sync
                            </button>{' '}
                            from where it stopped, or configure a date range
                            below to start a new sync.
                          </p>
                        </AlertDescription>
                      </Alert>
                    )}

                    {isDataformaCustomers ? (
                      <FieldGroup className="gap-2.5">
                        <Field
                          data-invalid={invalidAllCustomerId}
                          className="space-y-1"
                        >
                          <FieldLabel
                            htmlFor="sa-sync-all-starting-customer-id"
                            className="text-xs"
                          >
                            Starting Customer ID
                          </FieldLabel>
                          <Input
                            id="sa-sync-all-starting-customer-id"
                            type="number"
                            min={0}
                            step={1}
                            className="h-8 text-xs"
                            placeholder="Leave empty to sync all customers"
                            value={allCustomerIdInput}
                            onChange={(e) => {
                              setAllCustomerIdInput(e.target.value);
                              setAttemptedEstimate(false);
                            }}
                            aria-invalid={invalidAllCustomerId}
                          />
                          {invalidAllCustomerId && (
                            <p className="text-destructive text-xs">
                              Enter a valid non-negative integer Customer ID
                            </p>
                          )}
                          <p className="text-muted-foreground text-[10px] leading-tight">
                            High-water mark: only customers with ID greater than
                            or equal to this value will be synced.
                          </p>
                        </Field>
                      </FieldGroup>
                    ) : (
                      <FieldGroup className="gap-2.5">
                        <div className="grid gap-2.5 md:grid-cols-2">
                          <DateTimePickerField
                            label="Start Date"
                            date={allStartDate}
                            onDateChange={(d) => {
                              setAllStartDate(d);
                              setAttemptedEstimate(false);
                            }}
                            time={allStartTime}
                            onTimeChange={(t) => {
                              setAllStartTime(t);
                              setAttemptedEstimate(false);
                            }}
                            timeAriaLabel="Start time"
                            placeholder="Start date"
                            disabledDate={(d) =>
                              d > new Date() ||
                              (!!allEndDate && d > allEndDate)
                            }
                            hint="Leave empty to include all earlier records"
                          />
                          <DateTimePickerField
                            label="End Date"
                            date={allEndDate}
                            onDateChange={(d) => {
                              setAllEndDate(d);
                              setAttemptedEstimate(false);
                            }}
                            time={allEndTime}
                            onTimeChange={(t) => {
                              setAllEndTime(t);
                              setAttemptedEstimate(false);
                            }}
                            timeAriaLabel="End time"
                            placeholder="End date"
                            disabledDate={(d) =>
                              d > new Date() ||
                              (!!allStartDate && d < allStartDate)
                            }
                            hint="Leave unset to sync through the current moment"
                          />
                        </div>
                      </FieldGroup>
                    )}

                    {attemptedEstimate && (
                      <>
                        {checkError ? (
                          <Alert className="bg-warning/10 border-warning/20 px-3 py-2 text-xs">
                            <AlertTriangle className="text-warning size-4 shrink-0" />
                            <AlertDescription className="text-xs">
                              Couldn&apos;t estimate the run size. You can still
                              start the sync — it will sync all records in
                              range.
                            </AlertDescription>
                          </Alert>
                        ) : (
                          <Card className="bg-muted/30 border-muted py-0">
                            <CardContent className="space-y-2 p-3">
                              <p className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                This run will sync
                              </p>
                              {countAvailable ? (
                                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="text-muted-foreground text-[11px]">
                                      Records
                                    </span>
                                    <span className="font-semibold">
                                      {(
                                        estimate!.totalRecords ?? 0
                                      ).toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="text-muted-foreground text-[11px]">
                                      Estimated Time
                                    </span>
                                    <span className="font-semibold">
                                      {fmtDuration(estimatedSeconds)}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="text-muted-foreground flex items-start gap-2 text-xs">
                                  <AlertTriangle className="text-warning mt-0.5 size-3.5 shrink-0" />
                                  <span>
                                    Exact count unavailable for this source —
                                    the run will sync{' '}
                                    <strong className="text-foreground">
                                      all records in range
                                    </strong>
                                    .
                                  </span>
                                </div>
                              )}
                              {countAvailable && estimatedSeconds != null && (
                                <p className="text-muted-foreground flex items-center gap-1 text-[10px] leading-tight">
                                  <Clock className="size-2.5" />
                                  Time estimated from{' '}
                                  {estimate!.basis === 'history'
                                    ? "this job's recent run speed"
                                    : 'a default rate'}{' '}
                                  ({estimate!.ratePerSec} rec/s).
                                </p>
                              )}
                            </CardContent>
                          </Card>
                        )}
                      </>
                    )}
                  </div>
                ) : limitStep === 'config' ? (
                  <div className="flex flex-col gap-4">
                    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto">
                      {pipelineBlocked && (
                        <Alert variant="destructive" className="px-3 py-2">
                          <AlertTriangle className="size-4 shrink-0" />
                          <AlertDescription className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:justify-between [&_p:not(:last-child)]:mb-0">
                            <div className="space-y-0.5">
                              <p className="text-foreground font-semibold">
                                Pipeline not configured
                              </p>
                              <p>
                                This job syncs to{' '}
                                <strong>{job.destObject}</strong>, which
                                requires a HubSpot pipeline. Configure one
                                before running the sync.
                              </p>
                            </div>
                            <Button
                              size="xs"
                              onClick={onGoToPipeline}
                              className="shrink-0 self-start sm:self-center"
                            >
                              <ArrowRight /> Go to Pipeline
                            </Button>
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
                          {QUICK_LIMIT_PRESETS.map((preset) => (
                            <Button
                              key={preset}
                              type="button"
                              variant={limit === preset ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => updateLimit(preset)}
                              className="h-6.5 px-2.5 text-[11px]"
                            >
                              {preset === 5 && isSandboxTest
                                ? '5 Records (Recommended Test)'
                                : `${preset} Records`}
                            </Button>
                          ))}
                        </div>
                      </div>

                      <FieldGroup>
                        <Field data-invalid={!!limitErrors.limit}>
                          <FieldLabel
                            htmlFor="sa-limit-count"
                            className="text-xs"
                          >
                            Number of records
                          </FieldLabel>
                          <Input
                            id="sa-limit-count"
                            type="number"
                            min={1}
                            max={50000}
                            value={limit}
                            onChange={(e) =>
                              updateLimit(parseInt(e.target.value, 10) || 0)
                            }
                            placeholder="e.g. 100"
                            aria-invalid={!!limitErrors.limit}
                            className="h-8 text-xs"
                          />
                          {limitErrors.limit && (
                            <p className="text-destructive text-xs">
                              {limitErrors.limit}
                            </p>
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
                            <Field data-invalid={!!limitErrors.startPage}>
                              <FieldLabel
                                htmlFor="sa-start-page"
                                className="text-xs"
                              >
                                Starting page
                              </FieldLabel>
                              <Input
                                id="sa-start-page"
                                type="number"
                                min={1}
                                value={startPage}
                                onChange={(e) =>
                                  setStartPage(
                                    parseInt(e.target.value, 10) || 1,
                                  )
                                }
                                placeholder="1"
                                aria-invalid={!!limitErrors.startPage}
                                className="h-8 text-xs"
                              />
                              {limitErrors.startPage && (
                                <p className="text-destructive text-xs">
                                  {limitErrors.startPage}
                                </p>
                              )}
                              <p className="text-muted-foreground text-[10px] leading-tight">
                                Source API page to start from
                              </p>
                            </Field>
                            <Field data-invalid={!!limitErrors.batchSize}>
                              <FieldLabel
                                htmlFor="sa-batch-size"
                                className="text-xs"
                              >
                                Records per batch
                              </FieldLabel>
                              <Input
                                id="sa-batch-size"
                                type="number"
                                min={10}
                                max={500}
                                value={batchSize}
                                onChange={(e) => {
                                  setBatchSizeTouched(true);
                                  setBatchSize(
                                    parseInt(e.target.value, 10) ||
                                      defaultBatchSizeForLimit(limit),
                                  );
                                }}
                                placeholder={String(
                                  defaultBatchSizeForLimit(limit),
                                )}
                                aria-invalid={!!limitErrors.batchSize}
                                className="h-8 text-xs"
                              />
                              {limitErrors.batchSize && (
                                <p className="text-destructive text-xs">
                                  {limitErrors.batchSize}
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
                            data-invalid={!!limitErrors.startingCustomerId}
                            className="space-y-1"
                          >
                            <FieldLabel
                              htmlFor="sa-limited-starting-customer-id"
                              className="text-xs"
                            >
                              Starting Customer ID
                            </FieldLabel>
                            <Input
                              id="sa-limited-starting-customer-id"
                              type="number"
                              min={0}
                              step={1}
                              value={limitCustomerIdInput}
                              onChange={(e) =>
                                setLimitCustomerIdInput(e.target.value)
                              }
                              placeholder="Leave empty to sync newest records"
                              aria-invalid={!!limitErrors.startingCustomerId}
                              className="h-8 text-xs"
                            />
                            {limitErrors.startingCustomerId && (
                              <p className="text-destructive text-xs">
                                {limitErrors.startingCustomerId}
                              </p>
                            )}
                            <p className="text-muted-foreground text-[10px] leading-tight">
                              High-water mark: only customers with ID greater
                              than or equal to this value will be synced.
                            </p>
                          </Field>
                        </div>
                      ) : (
                        <div className="border-border/60 space-y-2 rounded-xl border p-3">
                          <div className="flex items-start gap-2">
                            <Checkbox
                              id="sa-limited-date-filter"
                              checked={dateFilterEnabled}
                              disabled={contactDateRequired}
                              onCheckedChange={(checked) =>
                                setFilterByDate(checked === true)
                              }
                            />
                            <div className="space-y-0.5">
                              <FieldLabel
                                htmlFor="sa-limited-date-filter"
                                className="text-xs"
                              >
                                Filter by date range
                              </FieldLabel>
                              {contactDateRequired && (
                                <p className="text-muted-foreground text-[10px]">
                                  Required by ServiceTitan for Customer
                                  Contacts. Select a Start Date.
                                </p>
                              )}
                            </div>
                          </div>
                          {dateFilterEnabled && (
                            <FieldGroup className="grid gap-2 sm:grid-cols-2">
                              <DateTimePickerField
                                label="Start Date"
                                date={limitStartDate}
                                onDateChange={setLimitStartDate}
                                time={limitStartTime}
                                onTimeChange={setLimitStartTime}
                                timeAriaLabel="Start time"
                                placeholder="Start date"
                                disabledDate={(date) =>
                                  date > new Date() ||
                                  (!!limitEndDate && date > limitEndDate)
                                }
                                error={limitErrors.startDate}
                              />
                              <DateTimePickerField
                                label="End Date"
                                date={limitEndDate}
                                onDateChange={setLimitEndDate}
                                time={limitEndTime}
                                onTimeChange={setLimitEndTime}
                                timeAriaLabel="End time"
                                placeholder="End date"
                                disabledDate={(date) =>
                                  date > new Date() ||
                                  (!!limitStartDate && date < limitStartDate)
                                }
                                error={limitErrors.endDate}
                              />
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
                              <span className="text-xs font-semibold">
                                {safeBatch}
                              </span>
                            </div>
                          </div>
                          <p className="text-muted-foreground text-[10px] leading-tight">
                            Source page estimates assume ~500 records per page.
                            Actual counts depend on the API response.
                          </p>
                        </CardContent>
                      </Card>
                    </div>
                  </div>
                ) : limitStep === 'running' ? (
                  <div className="flex flex-col gap-4">
                    <SyncRunProgress
                      embedded
                      runId={runLog?.id}
                      jobId={job.id}
                      status={runLog?.status ? runLog.status : 'running'}
                      variant="compact"
                      defaultOpen={false}
                      totalRecords={
                        progress?.totalRecords ??
                        runLog?.recordLimit ??
                        safeLimit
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
                      sourceLabel={runLog?.sourceObject ?? job.sourceObject}
                      destinationLabel={runLog?.destObject ?? job.destObject}
                      errorMessage={runLog?.errorMessage}
                      onStop={
                        !runLog || runLog.status === 'running'
                          ? () => void handleStopLimitRun()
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
                            No progress in the last 60 seconds — the run may be
                            stuck. You can stop it below.
                          </AlertDescription>
                        </Alert>
                      )}
                  </div>
                ) : (
                  <div className="flex-1 space-y-4 overflow-y-auto">
                    {timedOut && (
                      <Alert className="bg-warning/10 border-warning/25">
                        <AlertTriangle className="text-warning" />
                        <AlertDescription className="text-warning">
                          Stopped polling after 6 minutes — the run may still be
                          running in the background. Check{' '}
                          <strong>Sync History</strong> for the final status.
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-border/60 bg-muted/20 mt-3 flex shrink-0 flex-col-reverse gap-2 border-t px-5 py-3 sm:flex-row sm:justify-end">
            {runType === 'all' ? (
              syncAllTriggered ? (
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={() => setSyncAllTriggered(false)}
                  >
                    Close
                  </Button>
                  <Button onClick={onGoToOverview}>
                    View on Overview
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ) : (
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={() => void handleCheckEstimate()}
                    disabled={checkingEstimate || invalidAllCustomerId}
                  >
                    {checkingEstimate ? <Spinner /> : <Search />}
                    {checkingEstimate ? 'Checking…' : 'Check records'}
                  </Button>
                  <Button
                    onClick={() => void handleSyncAll(false)}
                    disabled={
                      pipelineBlocked ||
                      runJob.isPending ||
                      job.isRunning ||
                      invalidAllCustomerId
                    }
                  >
                    <RotateCcw /> Run sync now
                  </Button>
                </div>
              )
            ) : (
              <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {limitStep === 'config' ? (
                  <Button
                    onClick={() => void handleLimitedRun()}
                    disabled={
                      pipelineBlocked || runJob.isPending || job.isRunning
                    }
                  >
                    <Play /> {runButtonLabel}
                  </Button>
                ) : isFinished ? (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setLimitStep('config');
                        setRunLog(null);
                        setLiveProgress(null);
                      }}
                    >
                      Run another sync
                    </Button>
                    <Button
                      onClick={() =>
                        runSucceeded && runLog?.id
                          ? onViewHistory(runLog.id)
                          : onGoToOverview()
                      }
                    >
                      {exitLabel}
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onClick={onGoToOverview}>
                    {exitLabel}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
