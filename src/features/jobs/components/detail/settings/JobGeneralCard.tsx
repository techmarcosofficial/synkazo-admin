import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { jobsApi } from '@/api/jobs';
import HeadingPair from '@/components/shared/HeadingPair';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { ExtJob } from '@/features/jobs/hooks';
import { showToast } from '@/lib/toast';
import { useSynkazoAuth } from '@/lib/synkazoAuth';

const jobGeneralSchema = z.object({
  name: z.string().trim().min(1, 'Job Name is required.'),
});

type JobGeneralValues = z.infer<typeof jobGeneralSchema>;

function formatLastSyncedAt(lastSyncedAt?: string | null) {
  if (!lastSyncedAt) return 'Never synced';

  // API responses are normally ISO timestamps, but support database-style UTC
  // values too (for example, "2026-09-04 12:13:09.401").
  const normalizedTimestamp = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(lastSyncedAt)
    ? lastSyncedAt
    : `${lastSyncedAt.replace(' ', 'T')}Z`;
  const date = new Date(normalizedTimestamp);

  if (Number.isNaN(date.getTime())) return 'Never synced';

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default function JobGeneralCard({
  projectId,
  job,
  sourcePlatformId,
  onUpdated,
  saveJob,
}: {
  projectId: string;
  job: Pick<
    ExtJob,
    | 'id'
    | 'name'
    | 'sourceObject'
    | 'destObject'
    | 'lastSyncedAt'
    | 'dataformaCustomerIdCursor'
  >;
  sourcePlatformId?: string | null;
  onUpdated: (patch: { name: string }) => void;
  saveJob?: (name: string) => Promise<unknown>;
}) {
  const showDataformaCustomerHighWatermark =
    sourcePlatformId === 'dataforma' && job.sourceObject === 'customers';
  const { hasPermission } = useSynkazoAuth();
  const canEditJob = hasPermission('job.edit');
  const form = useForm<JobGeneralValues>({
    resolver: zodResolver(jobGeneralSchema),
    mode: 'onChange',
    defaultValues: {
      name: job.name,
    },
  });

  useEffect(() => {
    if (form.formState.isDirty) return;
    form.reset({
      name: job.name,
    });
  }, [job.id, job.name, form]);

  const saving = form.formState.isSubmitting;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (saveJob) await saveJob(values.name);
      else await jobsApi.updateJob(projectId, job.id, values);
      showToast.success('Job updated.');
      onUpdated(values);
      form.reset(values);
    } catch {
      showToast.error('Something went wrong. Please try again.');
    }
  });

  return (
    <section aria-labelledby="job-general-title">
      <HeadingPair
        level="h3"
        visualLevel="card"
        titleId="job-general-title"
        title="Job details"
        className="mb-4"
      />
      <form onSubmit={onSubmit} className="space-y-4">
        <Field>
          <FieldLabel htmlFor="job-name" required>
            Job Name
          </FieldLabel>
          <FieldContent>
            <Input
              id="job-name"
              disabled={!canEditJob}
              {...form.register('name')}
            />
          </FieldContent>
          <FieldError>{form.formState.errors.name?.message}</FieldError>
        </Field>

        <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <p className="text-muted-foreground mb-1 text-xs">Source Object</p>
            <div className="bg-muted text-muted-foreground truncate rounded-3xl px-3 py-2">
              {job.sourceObject}
            </div>
          </div>
          <div>
            <p className="text-muted-foreground mb-1 text-xs">
              Destination Object
            </p>
            <div className="bg-muted text-muted-foreground truncate rounded-3xl px-3 py-2">
              {job.destObject}
            </div>
          </div>
        </FieldGroup>

        {showDataformaCustomerHighWatermark ? (
          <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="last-synced-at">Last Synced Date</FieldLabel>
              <FieldContent>
                <Input
                  id="last-synced-at"
                  readOnly
                  value={formatLastSyncedAt(job.lastSyncedAt)}
                />
              </FieldContent>
            </Field>
            <Field>
              <FieldLabel
                htmlFor="last-synced-customer-id"
                hint="Highest customer ID synced so far (high watermark). Updated automatically after each sync."
              >
                Latest Synced Customer ID
              </FieldLabel>
              <FieldContent>
                <Input
                  id="last-synced-customer-id"
                  readOnly
                  value={
                    job.dataformaCustomerIdCursor != null
                      ? String(job.dataformaCustomerIdCursor)
                      : 'Not synced yet'
                  }
                />
              </FieldContent>
            </Field>
          </FieldGroup>
        ) : (
          <Field>
            <FieldLabel htmlFor="last-synced-at">Last Synced Date</FieldLabel>
            <FieldContent>
              <Input
                id="last-synced-at"
                readOnly
                value={formatLastSyncedAt(job.lastSyncedAt)}
              />
            </FieldContent>
          </Field>
        )}

        <Button
          type="submit"
          disabled={!canEditJob || saving || !form.formState.isDirty}
        >
          {saving
            ? 'Saving…'
            : form.formState.isSubmitSuccessful && !form.formState.isDirty
              ? 'Saved'
              : 'Save Changes'}
        </Button>
      </form>
    </section>
  );
}
