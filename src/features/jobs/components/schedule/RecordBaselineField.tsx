import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RECORD_BASELINE_OPTIONS } from '@/features/jobs/lib/jobScheduleSettings';
import { BROWSER_TIMEZONE, TIMEZONES } from '@/lib/timezones';
import type { QueueJobBaselineMode } from '@/types/priorityQueue';

interface RecordBaselineFieldProps {
  isDataformaCustomers: boolean;
  baselineMode: QueueJobBaselineMode | null;
  baselineCustomAt: string;
  baselineTimezone: string;
  dataformaStartingCustomerId: number | null;
  dataformaCustomerIdCursor?: number | null;
  onChangeBaselineMode: (mode: QueueJobBaselineMode | null) => void;
  onChangeBaselineCustomAt: (value: string) => void;
  onChangeBaselineTimezone: (tz: string) => void;
  onChangeStartingCustomerId: (id: number | null) => void;
  disabled?: boolean;
}

export default function RecordBaselineField({
  isDataformaCustomers,
  baselineMode,
  baselineCustomAt,
  baselineTimezone,
  dataformaStartingCustomerId,
  dataformaCustomerIdCursor,
  onChangeBaselineMode,
  onChangeBaselineCustomAt,
  onChangeBaselineTimezone,
  onChangeStartingCustomerId,
  disabled = false,
}: RecordBaselineFieldProps) {
  if (isDataformaCustomers) {
    const mode = dataformaStartingCustomerId == null ? 'high_watermark' : 'custom';

    return (
      <div className="space-y-3 border-t pt-4">
        <Field>
          <FieldLabel
            htmlFor="individual-customer-baseline-mode"
            hint="Choose whether scheduled syncs automatically follow the highest synced customer ID or start from a custom customer ID."
          >
            Record baseline
          </FieldLabel>
          <Select
            value={mode}
            disabled={disabled}
            onValueChange={(value) => {
              if (value === 'high_watermark') {
                onChangeStartingCustomerId(null);
              } else {
                onChangeStartingCustomerId(dataformaCustomerIdCursor ?? 0);
              }
            }}
          >
            <SelectTrigger
              id="individual-customer-baseline-mode"
              aria-label="Record baseline"
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="high_watermark">
                {dataformaCustomerIdCursor != null
                  ? `High-watermark ID (${dataformaCustomerIdCursor})`
                  : 'High-watermark ID (auto)'}
              </SelectItem>
              <SelectItem value="custom">Custom customer ID</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        {mode === 'high_watermark' ? (
          <p className="text-muted-foreground text-xs">
            {dataformaCustomerIdCursor != null
              ? `Using latest synced customer ID (${dataformaCustomerIdCursor}) as the baseline.`
              : 'No high-watermark ID recorded yet — starts at 0 and advances automatically.'}
          </p>
        ) : (
          <Field>
            <FieldLabel htmlFor="individual-starting-customer-id">
              Starting customer ID
            </FieldLabel>
            <Input
              id="individual-starting-customer-id"
              type="number"
              min={0}
              disabled={disabled}
              aria-label="Starting customer ID"
              value={dataformaStartingCustomerId ?? 0}
              onChange={(event) =>
                onChangeStartingCustomerId(
                  Math.max(0, Number.parseInt(event.target.value, 10) || 0),
                )
              }
            />
          </Field>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 border-t pt-4">
      <Field>
        <FieldLabel
          htmlFor="individual-record-baseline"
          hint="Controls where automatic runs start fetching records. Defaults to the job's last synced time."
        >
          Record baseline
        </FieldLabel>
        <Select
          value={baselineMode ?? 'default'}
          disabled={disabled}
          onValueChange={(value) => {
            onChangeBaselineMode(
              value === 'default' ? null : (value as QueueJobBaselineMode),
            );
            if (value === 'custom' && !baselineTimezone) {
              onChangeBaselineTimezone(BROWSER_TIMEZONE);
            }
          }}
        >
          <SelectTrigger
            id="individual-record-baseline"
            aria-label="Record baseline"
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RECORD_BASELINE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {baselineMode === 'custom' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="individual-custom-baseline-at">
              Custom baseline date and time
            </FieldLabel>
            <Input
              id="individual-custom-baseline-at"
              type="datetime-local"
              disabled={disabled}
              aria-label="Custom baseline date and time"
              value={baselineCustomAt}
              onChange={(event) => onChangeBaselineCustomAt(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="individual-baseline-timezone">
              Baseline timezone
            </FieldLabel>
            <Select
              value={baselineTimezone || BROWSER_TIMEZONE}
              disabled={disabled}
              onValueChange={onChangeBaselineTimezone}
            >
              <SelectTrigger
                id="individual-baseline-timezone"
                aria-label="Baseline timezone"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      )}
    </div>
  );
}
