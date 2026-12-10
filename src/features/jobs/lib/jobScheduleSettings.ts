import type { QueueJobBaselineMode } from '@/types/priorityQueue';
import { BROWSER_TIMEZONE } from '@/lib/timezones';

export interface IntervalConfig {
  amount: number;
  unit: 'minutes' | 'hours';
}

export const RECORD_BASELINE_OPTIONS: Array<{
  value: QueueJobBaselineMode | 'default';
  label: string;
}> = [
  { value: 'default', label: "Job's last synced time" },
  { value: 'from_now', label: 'From now' },
  { value: 'last_1_hour', label: 'Last 1 hour' },
  { value: 'last_6_hours', label: 'Last 6 hours' },
  { value: 'last_24_hours', label: 'Last 24 hours' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom date and time' },
];

export interface ScheduleDraft {
  mode: string;
  times: string[];
  days: number[];
  interval: IntervalConfig;
  baselineMode?: QueueJobBaselineMode | null;
  baselineCustomAt?: string;
  baselineTimezone?: string;
  dataformaStartingCustomerId?: number | null;
}

export function formatCustomBaselineInput(
  isoValue?: string | null,
  tz?: string | null,
): string {
  if (!isoValue) return '';
  if (!tz) return isoValue.slice(0, 16);
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return isoValue.slice(0, 16);
  try {
    const parts = new Intl.DateTimeFormat('sv-SE', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
  } catch {
    return isoValue.slice(0, 16);
  }
}

export function initialBaselineFromJob(job: {
  sourceObject?: string;
  baselineMode?: QueueJobBaselineMode | null;
  customBaselineAt?: string | null;
  baselineCustomAt?: string;
  baselineTimezone?: string | null;
  dataformaStartingCustomerId?: number | null;
}, sourcePlatformId?: string | null) {
  const isDataformaCustomers =
    sourcePlatformId === 'dataforma' && job.sourceObject === 'customers';
  if (isDataformaCustomers) {
    return {
      isDataformaCustomers: true as const,
      baselineMode: null as QueueJobBaselineMode | null,
      baselineCustomAt: '',
      baselineTimezone: BROWSER_TIMEZONE,
      dataformaStartingCustomerId: job.dataformaStartingCustomerId ?? null,
    };
  }
  const tz = job.baselineTimezone || BROWSER_TIMEZONE;
  return {
    isDataformaCustomers: false as const,
    baselineMode: job.baselineMode ?? null,
    baselineCustomAt:
      job.baselineCustomAt ??
      formatCustomBaselineInput(job.customBaselineAt, tz),
    baselineTimezone: tz,
    dataformaStartingCustomerId: undefined,
  };
}

export function hasScheduleDefinition(schedule: {
  scheduleMode?: string | null;
  intervalMinutes?: number | null;
  scheduleTimes?: string[] | null;
  scheduleDays?: number[] | null;
  cronExpression?: string | null;
  oneTimeAt?: string | null;
}): boolean {
  if (schedule.scheduleMode === 'interval') {
    return Boolean(schedule.intervalMinutes);
  }
  if (schedule.scheduleMode === 'daily_time') {
    return Boolean(schedule.scheduleTimes?.length);
  }
  if (schedule.scheduleMode === 'day_specific') {
    return Boolean(
      schedule.scheduleDays?.length && schedule.scheduleTimes?.length,
    );
  }
  if (schedule.scheduleMode === 'one_time') {
    return Boolean(schedule.oneTimeAt);
  }
  return Boolean(schedule.cronExpression);
}

export function getIntervalMinutes(interval: IntervalConfig) {
  return interval.unit === 'hours' ? interval.amount * 60 : interval.amount;
}

export function buildScheduleUpdatePayload(
  draft: ScheduleDraft,
  timezone: string,
) {
  const base: {
    scheduleMode: string;
    scheduleTimes: string[] | null;
    scheduleDays: number[] | null;
    intervalMinutes: number | null;
    timezone: string;
    cronExpression: null;
    baselineMode?: QueueJobBaselineMode | null;
    baselineCustomAt?: string;
    baselineTimezone?: string;
    dataformaStartingCustomerId?: number | null;
  } = {
    scheduleMode: draft.mode,
    scheduleTimes: draft.mode !== 'interval' ? draft.times : null,
    scheduleDays: draft.mode === 'day_specific' ? draft.days : null,
    intervalMinutes:
      draft.mode === 'interval' ? getIntervalMinutes(draft.interval) : null,
    timezone,
    cronExpression: null,
  };
  if (draft.baselineMode !== undefined) {
    base.baselineMode = draft.baselineMode;
    if (draft.baselineMode === 'custom') {
      base.baselineCustomAt = draft.baselineCustomAt;
      base.baselineTimezone = draft.baselineTimezone;
    }
  }
  if (draft.dataformaStartingCustomerId !== undefined) {
    base.dataformaStartingCustomerId = draft.dataformaStartingCustomerId;
  }
  return base;
}

export function capitalizeFirst(value: string): string {
  return value ? value[0].toUpperCase() + value.slice(1) : value;
}

export function formatScheduledAt(
  value: string | null | undefined,
  timezone: string,
) {
  if (!value) return 'Not scheduled';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';

  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timezone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function getNextRunCardState({
  scheduleConfigured,
  schedulePaused,
  nextRunAt,
  timezone,
}: {
  scheduleConfigured: boolean;
  schedulePaused: boolean;
  nextRunAt?: string | null;
  timezone: string;
}): { value: string; description: string } {
  if (!scheduleConfigured) {
    return { value: '—', description: 'Configure a schedule' };
  }
  if (schedulePaused) {
    return { value: 'Not scheduled', description: 'Schedule is paused' };
  }
  if (!nextRunAt) {
    return {
      value: 'Not scheduled',
      description: 'Waiting for the next run time',
    };
  }
  return {
    value: formatScheduledAt(nextRunAt, timezone),
    description: 'Next scheduled run',
  };
}
