import { Check, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { jobsApi } from '@/api/jobs';
import HeadingPair from '@/components/shared/HeadingPair';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { ExtJob } from '@/features/jobs/hooks';
import { showToast } from '@/lib/toast';

/**
 * Dataforma's Customers endpoint has no create/modify-date filter — every
 * sync fetches every customer record, and "new since last sync" is tracked
 * locally by id instead. Only shown for a Dataforma-sourced job whose
 * sourceObject is 'customers' — see SettingsTab.tsx and
 * dataforma-customer-cursor.util.ts on the backend.
 */
export default function DataformaCustomerCursorCard({
  projectId,
  job,
  onUpdated,
}: {
  projectId: string;
  job: ExtJob;
  onUpdated: (patch: Partial<ExtJob>) => void;
}) {
  const [startingId, setStartingId] = useState(
    job.dataformaStartingCustomerId ?? 0,
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await jobsApi.updateJob(projectId, job.id, {
        dataformaStartingCustomerId: startingId,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      showToast.success('Starting customer ID saved.');
      onUpdated({
        dataformaStartingCustomerId:
          updated?.dataformaStartingCustomerId ?? startingId,
        ...(updated && {
          dataformaCustomerIdCursor: updated.dataformaCustomerIdCursor ?? null,
        }),
      });
    } catch {
      showToast.error('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="dataforma-customer-cursor-title">
      <HeadingPair
        visualLevel="card"
        level="h3"
        titleId="dataforma-customer-cursor-title"
        title="Dataforma Customer Sync Cursor"
        subtitle="Dataforma's Customers API has no date filter — each sync pages through customers newest-first and stops as soon as it reaches this ID, keeping only customers with an ID greater than it. The floor advances automatically to the highest customer ID synced each cycle."
        className="mb-4"
      />
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel hint="0 = sync every customer from the beginning.">
              Starting Customer ID
            </FieldLabel>
            <Input
              type="number"
              min={0}
              value={startingId}
              onChange={(e) =>
                setStartingId(Math.max(0, parseInt(e.target.value) || 0))
              }
            />
          </Field>
          <Field>
            <FieldLabel hint="Highest customer ID synced so far.">
              Currently Synced Through
            </FieldLabel>
            <div className="bg-muted text-muted-foreground truncate rounded-3xl px-3 py-2 text-sm">
              {job.dataformaCustomerIdCursor ?? '—'}
            </div>
          </Field>
        </div>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? (
            <>
              <RotateCcw className="animate-spin" /> Saving…
            </>
          ) : saved ? (
            <>
              <Check /> Saved
            </>
          ) : (
            'Save Changes'
          )}
        </Button>
      </div>
    </section>
  );
}
