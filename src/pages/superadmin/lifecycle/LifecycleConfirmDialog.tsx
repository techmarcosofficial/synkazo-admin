import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

// Reusable operator-confirmation dialog. Matches the lifecycle doc's
// confirmation table: an operator has to type the organisation name AND
// provide a reason to complete any high-risk transition. Rendered as a
// single component instead of six near-duplicate ones so future changes
// to the copy or the required min-length live in one place.

export type LifecycleTone = 'warning' | 'danger';

interface LifecycleConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  bodyWarning?: string;
  actionLabel: string;
  tone: LifecycleTone;
  organisationName: string;
  requiresNameConfirm?: boolean;
  caseSensitiveNameConfirm?: boolean;
  minReasonLength: number;
  reasonPlaceholder?: string;
  validateOnSubmit?: boolean;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (values: { reason: string }) => void;
}

interface LifecycleFormValues {
  nameConfirm: string;
  reason: string;
}

function buildLifecycleSchema({
  organisationName,
  requiresNameConfirm,
  caseSensitiveNameConfirm,
  minReasonLength,
}: {
  organisationName: string;
  requiresNameConfirm: boolean;
  caseSensitiveNameConfirm: boolean;
  minReasonLength: number;
}) {
  return z.object({
    nameConfirm: z.string().superRefine((value, ctx) => {
      if (!requiresNameConfirm) return;
      if (value.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: `Please enter ${organisationName} to confirm.`,
        });
        return;
      }
      const matches = caseSensitiveNameConfirm
        ? value === organisationName
        : value.trim().toLowerCase() === organisationName.trim().toLowerCase();
      if (!matches) {
        ctx.addIssue({
          code: 'custom',
          message: `Must match "${organisationName}".`,
        });
      }
    }),
    reason: z.string().superRefine((value, ctx) => {
      if (minReasonLength <= 0) return;
      const trimmedLen = value.trim().length;
      if (trimmedLen === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Reason is required.',
        });
        return;
      }
      if (trimmedLen < minReasonLength) {
        ctx.addIssue({
          code: 'custom',
          message: `Enter at least ${minReasonLength} characters.`,
        });
      }
    }),
  });
}

export default function LifecycleConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  bodyWarning,
  actionLabel,
  tone,
  organisationName,
  requiresNameConfirm = false,
  caseSensitiveNameConfirm = false,
  minReasonLength,
  reasonPlaceholder,
  validateOnSubmit = false,
  isSubmitting,
  errorMessage,
  onSubmit,
}: LifecycleConfirmDialogProps) {
  const schema = useMemo(
    () =>
      buildLifecycleSchema({
        organisationName,
        requiresNameConfirm,
        caseSensitiveNameConfirm,
        minReasonLength,
      }),
    [
      organisationName,
      requiresNameConfirm,
      caseSensitiveNameConfirm,
      minReasonLength,
    ],
  );

  const form = useForm<LifecycleFormValues>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { nameConfirm: '', reason: '' },
  });

  useEffect(() => {
    if (!open) {
      form.reset({ nameConfirm: '', reason: '' });
    }
  }, [open, form]);

  const nameInput = form.watch('nameConfirm') ?? '';
  const reasonInput = form.watch('reason') ?? '';

  const nameMatches =
    !requiresNameConfirm ||
    (caseSensitiveNameConfirm
      ? nameInput === organisationName
      : nameInput.trim().toLowerCase() ===
        organisationName.trim().toLowerCase());
  const reasonLongEnough = reasonInput.trim().length >= minReasonLength;
  const canSubmit = validateOnSubmit
    ? !isSubmitting
    : nameMatches && reasonLongEnough && !isSubmitting;

  const nameError = form.formState.errors.nameConfirm?.message;
  const reasonError = form.formState.errors.reason?.message;

  const handleValidSubmit = form.handleSubmit((values) => {
    if (isSubmitting) return;
    onSubmit({ reason: values.reason.trim() });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {tone === 'danger' ? (
              <ShieldAlert className="size-5 text-red-600" aria-hidden />
            ) : (
              <AlertTriangle className="size-5 text-amber-600" aria-hidden />
            )}
            {title}
          </DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>

        {bodyWarning ? (
          <Alert
            variant={tone === 'danger' ? 'destructive' : 'default'}
            className="my-2"
          >
            <AlertDescription>{bodyWarning}</AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleValidSubmit} noValidate className="min-w-0 space-y-4">
          <div className="flex min-w-0 flex-col gap-4">
            {requiresNameConfirm ? (
              <Field data-invalid={Boolean(nameError)}>
                <FieldLabel htmlFor="lifecycle-name-confirm">
                  Type <span className="font-mono">{organisationName}</span> to
                  confirm
                </FieldLabel>
                <FieldContent>
                  <Input
                    id="lifecycle-name-confirm"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={
                      Boolean(nameError) ||
                      (!validateOnSubmit && nameInput.length > 0 && !nameMatches)
                    }
                    {...form.register('nameConfirm')}
                  />
                </FieldContent>
                <FieldError>{nameError}</FieldError>
              </Field>
            ) : null}

            <Field data-invalid={Boolean(reasonError)}>
              <FieldLabel htmlFor="lifecycle-reason">
                Reason
                <span className="text-muted-foreground ml-1 text-xs">
                  (min {minReasonLength} characters)
                </span>
              </FieldLabel>
              <FieldContent>
                <Textarea
                  id="lifecycle-reason"
                  placeholder={reasonPlaceholder}
                  rows={3}
                  className="field-sizing-fixed min-w-0 [overflow-wrap:anywhere]"
                  aria-invalid={
                    Boolean(reasonError) ||
                    (!validateOnSubmit &&
                      reasonInput.length > 0 &&
                      !reasonLongEnough)
                  }
                  {...form.register('reason')}
                />
              </FieldContent>
              <div className="text-muted-foreground text-xs">
                {reasonInput.trim().length}/{minReasonLength} characters
              </div>
              <FieldError>{reasonError}</FieldError>
            </Field>

            {errorMessage ? (
              <Alert variant="destructive">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={tone === 'danger' ? 'destructive' : 'default'}
              disabled={!canSubmit}
            >
              {isSubmitting ? 'Working…' : actionLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
