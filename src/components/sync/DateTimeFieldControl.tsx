import { format } from 'date-fns';
import { Calendar as CalendarIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Field, FieldLabel } from '@/components/ui/field';
import { formControlSurface } from '@/components/ui/form-control-styles';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const TIME_24_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime24Input(raw: string): boolean {
  return TIME_24_RE.test(raw.trim());
}

export function combineDateAndTime24(
  date: Date | undefined,
  time: string,
): Date | undefined {
  if (!date || !isValidTime24Input(time)) return undefined;
  const [hours, minutes] = time.trim().split(':').map(Number);
  const combined = new Date(date);
  combined.setHours(hours, minutes, 0, 0);
  return combined;
}

interface DateTimeFieldControlProps {
  idPrefix: string;
  label: string;
  buttonPlaceholder: string;
  timePickerLabel: string;
  date: Date | undefined;
  time: string;
  onDateChange: (date: Date | undefined) => void;
  onTimeChange: (time: string) => void;
  disabledDate?: (date: Date) => boolean;
  error?: string | null;
  helperText?: string;
}

/**
 * Date & time picker with calendar dropdown month/year navigation
 * and a time input with the native clock picker indicator hidden.
 */
export default function DateTimeFieldControl({
  idPrefix,
  label,
  buttonPlaceholder,
  timePickerLabel,
  date,
  time,
  onDateChange,
  onTimeChange,
  disabledDate,
  error,
  helperText,
}: DateTimeFieldControlProps) {
  const [calendarMonth, setCalendarMonth] = useState<Date>(
    () => date ?? new Date(),
  );

  useEffect(() => {
    if (date) {
      setCalendarMonth(date);
    }
  }, [date]);

  const timeInvalid = Boolean(date) && !isValidTime24Input(time);
  const displayError =
    error || (timeInvalid ? 'Enter a valid time.' : null);

  const maxYear = new Date().getFullYear() + 5;

  return (
    <Field data-invalid={!!displayError} className="space-y-1.5">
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
                {date ? format(date, 'MMM d, yyyy') : buttonPlaceholder}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={date}
              month={calendarMonth}
              onMonthChange={setCalendarMonth}
              captionLayout="dropdown"
              startMonth={new Date(2000, 0)}
              endMonth={new Date(maxYear, 11)}
              onSelect={(selected) => onDateChange(selected)}
              disabled={disabledDate}
            />
          </PopoverContent>
        </Popover>

        {/* Clip/hide the native browser clock icon across Chromium and Firefox while keeping AM/PM unclipped. */}
        <div
          className={cn(
            formControlSurface,
            'focus-within:border-ring focus-within:ring-ring/30 relative h-8 w-[120px] shrink-0 overflow-hidden rounded-xl focus-within:ring-3',
            !date && 'pointer-events-none cursor-not-allowed opacity-50',
            (timeInvalid || !!error) &&
              'border-destructive focus-within:border-destructive focus-within:ring-destructive/20 dark:focus-within:ring-destructive/40',
          )}
        >
          <input
            type="time"
            aria-label={timePickerLabel}
            aria-invalid={timeInvalid || !!error || undefined}
            className="text-foreground placeholder:text-muted-foreground h-full w-[calc(100%+40px)] appearance-none border-0 bg-transparent px-2.5 py-1 text-xs outline-none [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none [&::-webkit-clear-button]:hidden"
            value={isValidTime24Input(time) ? time.trim() : ''}
            onChange={(event) => onTimeChange(event.target.value)}
            disabled={!date}
          />
        </div>
      </div>

      {displayError ? (
        <p className="text-destructive text-xs">{displayError}</p>
      ) : (
        helperText && (
          <p className="text-muted-foreground text-[10px] leading-tight">
            {helperText}
          </p>
        )
      )}
    </Field>
  );
}
