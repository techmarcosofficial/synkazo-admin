import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  Calendar as CalendarIcon,
  Clock,
  GitBranch,
  Info,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { jobsApi, type SyncRunDirection } from '@/api/jobs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import type { Job, SyncEstimate } from '@/types';

// Combines a calendar day with a separate "HH:mm" time input into one instant.
function combineDateTime(
  date: Date | undefined,
  time: string,
): Date | undefined {
  if (!date) return undefined;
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

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground text-[11px]">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

interface SyncAllTabProps {
  projectId: string;
  jobId: string;
  job?: Job;
  sourcePlatformId?: string | null;
  direction?: SyncRunDirection;
  /** Optional manual-run content shown directly above the final action row. */
  children?: ReactNode;
  onConfirm: (range: {
    startDate?: string;
    endDate?: string;
    startingCustomerId?: number;
  }) => void;
  onClose?: () => void;
  /** Embedded Run Sync flow: takes user to the Overview tab while Close stays on Run Sync. */
  onViewOverview?: () => void;
  pipelineRequired?: boolean;
  pipelineConfigured?: boolean;
  onGoToPipeline?: () => void;
  disabled?: boolean;
  onFooterChange?: (footer: ReactNode) => void;
}

export default function SyncAllTab({
  projectId,
  jobId,
  job,
  sourcePlatformId,
  direction,
  children,
  onConfirm,
  onClose,
  onViewOverview,
  pipelineRequired = false,
  pipelineConfigured = true,
  onGoToPipeline,
  disabled = false,
  onFooterChange,
}: SyncAllTabProps) {
  const pipelineBlocked = pipelineRequired && !pipelineConfigured;
  const isDataformaCustomers =
    sourcePlatformId === 'dataforma' &&
    job?.sourceObject?.toLowerCase() === 'customers' &&
    direction !== 'b_to_a';

  // An interrupted ranged Sync All — resume it with the same bounds instead of
  // letting the user pick a new range (changing the range requires resetting the
  // checkpoint first, elsewhere in the app).
  const hasInterruptedRange =
    job?.syncAllPage != null &&
    (job?.syncAllRangeStart || job?.syncAllRangeEnd);

  const [startDate, setStartDate] = useState<Date | undefined>();
  const [startTime, setStartTime] = useState('00:00');
  // The default end bound is the current moment. Previously the time input
  // showed "now" while the date button still read its placeholder, which made
  // a valid default look unset.
  const [endDate, setEndDate] = useState<Date | undefined>(() => new Date());
  const [endTime, setEndTime] = useState(() => format(new Date(), 'HH:mm'));
  const [startingCustomerIdInput, setStartingCustomerIdInput] = useState<string>(
    () =>
      job?.dataformaStartingCustomerId != null &&
      job.dataformaStartingCustomerId > 0
        ? String(job.dataformaStartingCustomerId)
        : '',
  );

  useEffect(() => {
    setStartingCustomerIdInput(
      job?.dataformaStartingCustomerId != null &&
        job.dataformaStartingCustomerId > 0
        ? String(job.dataformaStartingCustomerId)
        : '',
    );
  }, [job?.id, job?.dataformaStartingCustomerId]);
  const [estimate, setEstimate] = useState<SyncEstimate | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [syncTriggered, setSyncTriggered] = useState(false);

  const trimmedCustomerId = startingCustomerIdInput.trim();
  const parsedStartingCustomerId =
    trimmedCustomerId !== '' && /^\d+$/.test(trimmedCustomerId)
      ? parseInt(trimmedCustomerId, 10)
      : undefined;
  const invalidCustomerId =
    isDataformaCustomers &&
    trimmedCustomerId !== '' &&
    parsedStartingCustomerId === undefined;

  // Keep these values stable while the parent renders the action footer.
  const startDateTime = useMemo(
    () => combineDateTime(startDate, startTime),
    [startDate, startTime],
  );
  const endDateTime = useMemo(
    () => combineDateTime(endDate, endTime),
    [endDate, endTime],
  );

  const handleStartDateChange = (d?: Date) => {
    setStartDate(d);
    setAttempted(false);
  };
  const handleStartTimeChange = (t: string) => {
    setStartTime(t);
    setAttempted(false);
  };
  const handleEndDateChange = (d?: Date) => {
    setEndDate(d);
    setAttempted(false);
  };
  const handleEndTimeChange = (t: string) => {
    setEndTime(t);
    setAttempted(false);
  };

  const handleCheck = async () => {
    if (invalidCustomerId) return;
    setChecking(true);
    setCheckError(false);
    setAttempted(false);
    try {
      const res = await jobsApi.getEstimate(
        projectId,
        jobId,
        isDataformaCustomers
          ? {
              full: true,
              ...(parsedStartingCustomerId !== undefined && {
                startingCustomerId: parsedStartingCustomerId,
              }),
            }
          : {
              full: true,
              startDate: startDateTime?.toISOString(),
              endDate: endDateTime?.toISOString(),
            },
      );
      setEstimate(res);
    } catch {
      setCheckError(true);
    } finally {
      setChecking(false);
      setAttempted(true);
    }
  };

  const handleRunSync = () => {
    if (invalidCustomerId) return;
    setSyncTriggered(true);
    if (isDataformaCustomers) {
      onConfirm(
        parsedStartingCustomerId !== undefined
          ? { startingCustomerId: parsedStartingCustomerId }
          : {},
      );
      return;
    }
    onConfirm({
      startDate: startDateTime?.toISOString(),
      endDate: endDateTime?.toISOString(),
    });
  };

  const renderSyncTriggeredActions = (size: 'default' | 'sm' = 'default') => (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button
        size={size}
        variant={onViewOverview ? 'outline' : 'default'}
        onClick={() => (onViewOverview ? setSyncTriggered(false) : onClose?.())}
      >
        Close
      </Button>
      {onViewOverview && (
        <Button size={size} onClick={onViewOverview}>
          View on Overview
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  );

  const footerNode = syncTriggered ? (
    renderSyncTriggeredActions('default')
  ) : (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end w-full">
      <Button
        variant="outline"
        onClick={handleCheck}
        disabled={checking || invalidCustomerId}
      >
        {checking ? <Spinner /> : <Search />}
        {checking ? 'Checking…' : 'Check records'}
      </Button>
      <Button
        onClick={handleRunSync}
        disabled={pipelineBlocked || disabled || invalidCustomerId}
      >
        <RotateCcw /> Run sync now
      </Button>
    </div>
  );

  useEffect(() => {
    if (onFooterChange) {
      onFooterChange(footerNode);
    }
  }, [
    checking,
    startDateTime,
    endDateTime,
    startingCustomerIdInput,
    invalidCustomerId,
    pipelineBlocked,
    disabled,
    syncTriggered,
    onFooterChange,
    onClose,
    onViewOverview,
  ]);

  const countAvailable = estimate?.countAvailable;

  return (
    <div className="space-y-3">
      {syncTriggered && (
        <Alert className="bg-primary/5 border-primary/20 py-2.5 px-3">
          <Info className="text-primary size-4 shrink-0" />
          <AlertDescription className="space-y-0.5 text-xs [&_p:not(:last-child)]:mb-0">
            <p className="text-foreground font-semibold">
              Sync started in background
            </p>
            <p>
              The sync run has started. You can close this window to monitor progress live on the Overview dashboard.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {pipelineBlocked && (
        <Alert variant="destructive" className="py-2 px-3">
          <AlertTriangle className="size-4 shrink-0" />
          <AlertDescription className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between text-xs [&_p:not(:last-child)]:mb-0">
            <div className="space-y-0.5">
              <p className="text-foreground font-semibold">
                Pipeline not configured
              </p>
              <p>
                This job syncs to <strong>{job?.destObject}</strong>, which
                requires a HubSpot pipeline. Configure one before running the
                sync.
              </p>
            </div>
            {onGoToPipeline && (
              <Button
                size="xs"
                onClick={onGoToPipeline}
                className="shrink-0 self-start sm:self-center"
              >
                <GitBranch className="size-3.5" /> Go to Pipeline tab
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {hasInterruptedRange && (
        <Alert className="bg-warning/10 border-warning/20 py-2 px-3">
          <RotateCcw className="text-warning size-4 shrink-0" />
          <AlertDescription className="space-y-1 text-xs [&_p:not(:last-child)]:mb-0">
            <p>
              A previous Sync All ran from{' '}
              <strong className="text-foreground">
                {fmtDate(job?.syncAllRangeStart)}
              </strong>{' '}
              to{' '}
              <strong className="text-foreground">
                {fmtDate(job?.syncAllRangeEnd)}
              </strong>{' '}
              and stopped
              {job?.syncAllProgressDate && (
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
                onClick={() => onConfirm({})}
                disabled={pipelineBlocked || disabled}
                className="text-primary font-semibold underline underline-offset-2 hover:opacity-80 inline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                resume previous sync
              </button>{' '}
              from where it stopped, or configure a date range below to start a new sync.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {isDataformaCustomers ? (
        <FieldGroup className="gap-2.5">
          <Field data-invalid={invalidCustomerId} className="space-y-1">
            <FieldLabel htmlFor="sync-all-starting-customer-id" className="text-xs">
              Starting Customer ID
            </FieldLabel>
            <Input
              id="sync-all-starting-customer-id"
              type="number"
              min={0}
              step={1}
              className="h-8 text-xs"
              placeholder="Leave empty to sync all customers"
              value={startingCustomerIdInput}
              onChange={(e) => {
                setStartingCustomerIdInput(e.target.value);
                setAttempted(false);
              }}
              aria-invalid={invalidCustomerId}
            />
            {invalidCustomerId && (
              <p className="text-destructive text-xs">
                Enter a valid non-negative integer Customer ID
              </p>
            )}
            <p className="text-muted-foreground text-[10px] leading-tight">
              High-water mark: only customers with ID greater than or equal to
              this value will be synced.
            </p>
          </Field>
        </FieldGroup>
      ) : (
        <FieldGroup className="gap-2.5">
          <div className="grid gap-2.5 md:grid-cols-2">
            <Field className="space-y-1">
              <FieldLabel className="text-xs">Start Date</FieldLabel>
              <div className="flex gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        'h-8 min-w-0 flex-1 shrink justify-start overflow-hidden text-xs font-normal',
                        !startDate && 'text-muted-foreground',
                      )}
                    >
                      <CalendarIcon className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {startDate
                          ? format(startDate, 'MMM d, yyyy')
                          : 'Start date'}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={startDate}
                      onSelect={handleStartDateChange}
                      disabled={(d) =>
                        d > new Date() || (!!endDate && d > endDate)
                      }
                    />
                  </PopoverContent>
                </Popover>
                <Input
                  type="time"
                  className="h-8 w-24 shrink-0 text-xs"
                  value={startTime}
                  onChange={(e) => handleStartTimeChange(e.target.value)}
                  disabled={!startDate}
                />
              </div>
              <p className="text-muted-foreground text-[10px] leading-tight">
                Leave empty to include all earlier records
              </p>
            </Field>

            <Field className="space-y-1">
              <FieldLabel className="text-xs">End Date</FieldLabel>
              <div className="flex gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        'h-8 min-w-0 flex-1 shrink justify-start overflow-hidden text-xs font-normal',
                        !endDate && 'text-muted-foreground',
                      )}
                    >
                      <CalendarIcon className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {endDate
                          ? format(endDate, 'MMM d, yyyy')
                          : 'End date'}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={endDate}
                      onSelect={handleEndDateChange}
                      disabled={(d) =>
                        d > new Date() || (!!startDate && d < startDate)
                      }
                    />
                  </PopoverContent>
                </Popover>
                <Input
                  type="time"
                  className="h-8 w-24 shrink-0 text-xs"
                  value={endTime}
                  onChange={(e) => handleEndTimeChange(e.target.value)}
                  disabled={!endDate}
                />
              </div>
              <p className="text-muted-foreground text-[10px] leading-tight">
                Leave unset to sync through the current moment
              </p>
            </Field>
          </div>
        </FieldGroup>
      )}

      {attempted && (
        <>
          {checkError ? (
            <Alert className="bg-warning/10 border-warning/20 py-2 px-3 text-xs">
              <AlertTriangle className="text-warning size-4 shrink-0" />
              <AlertDescription className="text-xs">
                Couldn't estimate the run size. You can still start the sync
                — it will sync all records in range.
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
                    <Row
                      label="Records"
                      value={(estimate!.totalRecords ?? 0).toLocaleString()}
                    />
                    <Row
                      label="Estimated Time"
                      value={fmtDuration(estimate!.estimatedSeconds)}
                    />
                  </div>
                ) : (
                  <div className="text-muted-foreground flex items-start gap-2 text-xs">
                    <AlertTriangle className="text-warning mt-0.5 size-3.5 shrink-0" />
                    <span>
                      Exact count unavailable for this source — the run will
                      sync{' '}
                      <strong className="text-foreground">
                        all records in range
                      </strong>
                      .
                    </span>
                  </div>
                )}
                {countAvailable && estimate!.estimatedSeconds != null && (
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

      {!onFooterChange && (
        <div className="border-t border-border/60 -mx-6 -mb-6 mt-4 px-5 py-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end bg-muted/20">
          {syncTriggered ? (
            renderSyncTriggeredActions('sm')
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCheck}
                disabled={checking || invalidCustomerId}
              >
                {checking ? <Spinner /> : <Search />}
                {checking ? 'Checking…' : 'Check records'}
              </Button>
              <Button
                size="sm"
                onClick={handleRunSync}
                disabled={pipelineBlocked || disabled || invalidCustomerId}
              >
                <RotateCcw /> Run sync now
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
