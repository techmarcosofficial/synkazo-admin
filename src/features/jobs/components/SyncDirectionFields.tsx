import { InfoIcon, Lock } from 'lucide-react';
import type { ReactNode } from 'react';

import TwoWayAuthNotice from './TwoWayAuthNotice';

import { ChoiceCardItem } from '@/components/form/ChoiceCard';
import InfoTip from '@/components/shared/InfoTip';
import { MOST_RECENT } from '@/features/jobs/lib/conflictStrategy';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { Connection } from '@/types';
import type { SyncFromMode } from '@/types/job';

export interface SyncDirectionFieldsProps {
  syncDirection: string;
  sourceOfTruth: string;
  deleteHandling: string;
  hubspotWebhookEnabled: boolean;
  syncTrigger: string;
  sourcePlatform: string;
  destPlatform: string;
  availablePlatforms: { platformId: string; label: string }[];
  sourceConnection: Connection | undefined;
  destConnection: Connection | undefined;
  projectId: string;
  /** Supply null on a scoped platform route to avoid tenant connection lookups. */
  twoWayNotice?: ReactNode;
  onSyncDirectionChange: (value: string) => void;
  onSourceOfTruthChange: (value: string) => void;
  onDeleteHandlingChange: (value: string) => void;
  onHubspotWebhookEnabledChange: (value: boolean) => void;
  onSyncTriggerChange: (value: string) => void;
  /**
   * Two-way "sync from" cutoff. Rendered only when the handlers are supplied
   * (create flows); read-only views pass just the values to show them locked.
   */
  syncFromMode?: SyncFromMode | '' | null;
  syncFromDate?: string | null;
  onSyncFromModeChange?: (value: SyncFromMode) => void;
  onSyncFromDateChange?: (value: string) => void;
  syncFromError?: string;
  /** Where field-mapping direction is configured — differs by context (wizard step vs. a separate tab). */
  fieldMappingLocationLabel?: string;
  /**
   * When true, the structural fields (Job Type, Source of Truth, Deletes, Job
   * Behavior) render as locked static text — they define the job and cannot be
   * changed after creation. The Enable HubSpot Webhook toggle stays editable
   * (it's operational). Used on the Job Detail page (always post-creation).
   */
  readOnly?: boolean;
  /**
   * The owning project's sync-mode gate (null on legacy/unrestricted projects).
   * When set, the Job Type field offers only the matching option — the other
   * value is removed from the DOM entirely, not merely disabled, so a job in a
   * one-way project can never be made two-way and vice versa. Ignored when
   * `readOnly` (that branch already shows locked static text).
   */
  projectSyncMode?: 'one_way' | 'two_way' | null;
  /**
   * The project's record deletion/deactivation opt-in. When false, only
   * "Don't propagate" can be chosen for deletes. Undefined (callers that don't
   * load the project) leaves every option enabled; the API still enforces it.
   */
  deletionAllowed?: boolean;
  /** Reduces helper copy and spacing for the standalone create dialog. */
  compact?: boolean;
}

const DIRECTION_LABELS: Record<string, string> = {
  one_way: 'One-way',
  two_way: 'Two-way',
};
const DELETE_LABELS: Record<string, string> = {
  ignore: "Don't propagate",
  soft_archive: 'Archive on other side',
  hard_delete: 'Delete on other side',
};
const TRIGGER_LABELS: Record<string, string> = {
  new: 'New Records',
  updated: 'Updated Records',
  both: 'New & Updated',
};

// A structural field's value shown as locked/static text (no input control).
function LockedValue({ children }: { children: ReactNode }) {
  return (
    <div className="bg-muted text-muted-foreground flex items-center gap-2 rounded-3xl px-3 py-2 text-sm">
      <Lock className="text-muted-foreground size-3.5 shrink-0" />
      <span className="font-medium">{children}</span>
    </div>
  );
}

// Job Type (one-way/two-way) + the two-way-only Source of Truth / Delete
// Handling controls. Shared by the Create Job wizard (JobDetailsStep) and
// the Job Detail "Sync Direction" tab so both flows behave identically —
// neither should reimplement this. In `readOnly` mode the structural fields
// are locked (they can't change after creation); only the HubSpot webhook
// opt-in stays editable.
export default function SyncDirectionFields({
  syncDirection,
  sourceOfTruth,
  deleteHandling,
  hubspotWebhookEnabled,
  syncTrigger,
  sourcePlatform,
  destPlatform,
  availablePlatforms,
  sourceConnection,
  destConnection,
  projectId,
  twoWayNotice,
  onSyncDirectionChange,
  onSourceOfTruthChange,
  onDeleteHandlingChange,
  onHubspotWebhookEnabledChange,
  onSyncTriggerChange,
  syncFromMode,
  syncFromDate,
  onSyncFromModeChange,
  onSyncFromDateChange,
  syncFromError,
  fieldMappingLocationLabel = 'the next step',
  readOnly = false,
  projectSyncMode = null,
  deletionAllowed,
  compact = false,
}: SyncDirectionFieldsProps) {
  const deletesLocked = deletionAllowed === false;
  const platformLabel = (platformId: string) =>
    availablePlatforms.find((p) => p.platformId === platformId)?.label ??
    platformId;

  return (
    <div className={cn(compact ? 'space-y-4' : 'space-y-6')}>
      {/* Creation-time warning — these settings lock permanently once the job exists. */}
      {!readOnly && !compact && (
        <Alert>
          <Lock />
          <AlertDescription>
            A few choices below (like the sync direction) are set once and
            can&rsquo;t be changed later, so take a moment to pick what fits.
            Everything else you can adjust any time.
          </AlertDescription>
        </Alert>
      )}

      <Field>
        <FieldLabel>Sync Direction</FieldLabel>
        {readOnly ? (
          <LockedValue>
            {DIRECTION_LABELS[syncDirection] ?? syncDirection}
          </LockedValue>
        ) : projectSyncMode ? (
          <>
            {/* Gated by the project's sync-mode: only the allowed direction is
                offered, so a job can't diverge from its project's mode. */}
            <RadioGroup
              value={syncDirection}
              onValueChange={onSyncDirectionChange}
              className="grid grid-cols-1 gap-3"
            >
              <ChoiceCardItem
                value={projectSyncMode}
                id={`sync-direction-${projectSyncMode}`}
                title={DIRECTION_LABELS[projectSyncMode]}
                description={
                  projectSyncMode === 'one_way'
                    ? 'Source → Destination'
                    : 'Bidirectional synchronization'
                }
              />
            </RadioGroup>
            {!compact && (
              <p className="text-muted-foreground text-xs">
                This project is set to {DIRECTION_LABELS[projectSyncMode]} sync
                — chosen when the project was created and fixed for every job in
                it.
              </p>
            )}
          </>
        ) : (
          <RadioGroup
            value={syncDirection}
            onValueChange={onSyncDirectionChange}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            <ChoiceCardItem
              value="one_way"
              id="sync-direction-one_way"
              title="One-way"
              description="Source → Destination"
            />
            <ChoiceCardItem
              value="two_way"
              id="sync-direction-two_way"
              title="Two-way"
              description="Bidirectional synchronization"
            />
          </RadioGroup>
        )}
      </Field>

      {syncDirection === 'two_way' && (
        <div className={cn(compact ? 'space-y-4' : 'space-y-6')}>
          {!compact && (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                In {fieldMappingLocationLabel}, each field mapping can be set to
                sync forward only, reverse only, or both ways — new mappings
                default to both ways. If the same field changes on both
                platforms before the next sync, the source of truth below wins —
                the losing value is always logged, never silently dropped.
              </AlertDescription>
            </Alert>
          )}

          {twoWayNotice === undefined ? (
            <TwoWayAuthNotice
              projectId={projectId}
              hubspotConnection={
                sourcePlatform === 'hubspot'
                  ? sourceConnection
                  : destPlatform === 'hubspot'
                    ? destConnection
                    : undefined
              }
            />
          ) : (
            twoWayNotice
          )}

          <Field>
            <FieldLabel>Primary System (Source of Truth)</FieldLabel>
            {!readOnly && (
              <p className="text-muted-foreground -mt-1 mb-2 text-xs">
                When a record changes in both systems, this decides whose values
                win. Every conflict is logged on the Conflicts tab.
              </p>
            )}
            {readOnly ? (
              <LockedValue>
                {sourceOfTruth === MOST_RECENT
                  ? 'Most recent change wins'
                  : platformLabel(sourceOfTruth)}
              </LockedValue>
            ) : (
              <RadioGroup
                value={sourceOfTruth}
                onValueChange={onSourceOfTruthChange}
                className="grid grid-cols-1 gap-3 sm:grid-cols-3"
              >
                {[sourcePlatform, destPlatform].map((platformId) => (
                  <ChoiceCardItem
                    key={platformId}
                    value={platformId}
                    id={`source-of-truth-${platformId}`}
                    title={platformLabel(platformId)}
                  />
                ))}
                <ChoiceCardItem
                  value={MOST_RECENT}
                  id="source-of-truth-most_recent"
                  title="Most recent change"
                  description={
                    compact ? undefined : 'Whichever side was edited last wins'
                  }
                />
              </RadioGroup>
            )}
          </Field>

          {(readOnly ? !!syncFromMode : !!onSyncFromModeChange) && (
            <Field>
              <FieldLabel>Start syncing from</FieldLabel>
              {!readOnly && !compact && (
                <p className="text-muted-foreground -mt-1 mb-2 text-xs">
                  Scheduled syncs never pick up records changed before this
                  point. To bring in older records, run Sync All with a date
                  range.
                </p>
              )}
              {readOnly ? (
                <LockedValue>
                  {syncFromMode === 'date' && syncFromDate
                    ? new Date(syncFromDate).toLocaleString()
                    : 'Future changes only'}
                </LockedValue>
              ) : (
                <>
                  <RadioGroup
                    value={syncFromMode ?? ''}
                    onValueChange={(v) =>
                      onSyncFromModeChange?.(v as SyncFromMode)
                    }
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                  >
                    <ChoiceCardItem
                      value="future_only"
                      id="sync-from-future_only"
                      title="Future changes only"
                      description={
                        compact
                          ? undefined
                          : 'Only records changed after this job is saved'
                      }
                    />
                    <ChoiceCardItem
                      value="date"
                      id="sync-from-date"
                      title="From a date"
                      description={
                        compact
                          ? undefined
                          : 'Also records changed since a past date'
                      }
                    />
                  </RadioGroup>
                  {syncFromMode === 'date' && (
                    <Input
                      type="datetime-local"
                      aria-label="Start syncing from date"
                      value={syncFromDate ?? ''}
                      onChange={(e) => onSyncFromDateChange?.(e.target.value)}
                      className="mt-2 sm:max-w-xs"
                    />
                  )}
                  {syncFromError && <FieldError>{syncFromError}</FieldError>}
                </>
              )}
            </Field>
          )}

          <Field>
            <FieldLabel>
              {compact ? 'When a record is deleted' : 'Deletes'}
            </FieldLabel>
            {readOnly ? (
              <LockedValue>
                {DELETE_LABELS[deleteHandling] ?? deleteHandling}
              </LockedValue>
            ) : (
              <>
                <RadioGroup
                  value={deleteHandling}
                  onValueChange={onDeleteHandlingChange}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                >
                  <ChoiceCardItem
                    value="ignore"
                    id="delete-handling-ignore"
                    title="Don't propagate"
                  />
                  <ChoiceCardItem
                    value="soft_archive"
                    id="delete-handling-soft_archive"
                    title="Archive on other side"
                    disabled={deletesLocked}
                  />
                  <ChoiceCardItem
                    value="hard_delete"
                    id="delete-handling-hard_delete"
                    title="Delete on other side"
                    disabled={deletesLocked}
                  />
                </RadioGroup>
                {deletesLocked && (
                  <p
                    className="text-muted-foreground text-xs"
                    data-testid="delete-handling-locked"
                  >
                    Record deletion is turned off for this project. To allow it,
                    go to Project Settings → General → Record deletion and
                    deactivation.
                  </p>
                )}
                {!compact && (
                  <p className="text-muted-foreground text-xs">
                    ServiceTitan has no generic delete API — only a few object
                    types (e.g. Customers) support an equivalent (marking
                    inactive). Unsupported objects are skipped regardless of
                    this setting.
                  </p>
                )}
              </>
            )}
          </Field>

          {/* Operational opt-in — editable even after creation. */}
          <Field>
            <FieldLabel>
              {compact
                ? 'HubSpot change detection'
                : 'Instant updates from HubSpot'}
            </FieldLabel>
            <div
              className={cn(
                'bg-card flex items-start justify-between gap-4 rounded-3xl border',
                compact ? 'p-3' : 'p-4',
              )}
            >
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Listen for HubSpot changes
                </p>
                <p className="text-muted-foreground text-xs">
                  {compact
                    ? 'Receive HubSpot updates automatically when available.'
                    : 'On by default for two-way syncs. Changes you make in HubSpot are picked up and sent back to your source automatically. Turn it off to only check for changes on each scheduled run. Takes effect once the sync is Active.'}
                </p>
              </div>
              <Switch
                checked={hubspotWebhookEnabled}
                onCheckedChange={onHubspotWebhookEnabledChange}
                aria-label="Instant updates from HubSpot"
              />
            </div>
          </Field>
        </div>
      )}

      <Field>
        {compact ? (
          <div className="flex items-center gap-1.5">
            <FieldLabel>Records to sync</FieldLabel>
            <InfoTip label="About Records to sync" side="top">
              <div className="space-y-1.5">
                <p>
                  Controls which ongoing changes scheduled sync runs pick up
                  after this job starts:
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  <li>
                    <strong>New Records:</strong> only records created after
                    the job starts.
                  </li>
                  <li>
                    <strong>Updated Records:</strong> only records updated
                    after the job starts.
                  </li>
                  <li>
                    <strong>New &amp; Updated:</strong> both newly created and
                    updated records.
                  </li>
                </ul>
                <p className="opacity-85">
                  To include older/existing records, run a manual{' '}
                  <strong>Sync All</strong> anytime.
                </p>
              </div>
            </InfoTip>
          </div>
        ) : (
          <FieldLabel>Job Behavior</FieldLabel>
        )}
        {readOnly ? (
          <LockedValue>
            {TRIGGER_LABELS[syncTrigger] ?? syncTrigger}
          </LockedValue>
        ) : (
          <RadioGroup
            value={syncTrigger}
            onValueChange={onSyncTriggerChange}
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <ChoiceCardItem
              value="new"
              id="job-behavior-new"
              title="New Records"
              description={
                compact
                  ? undefined
                  : 'Only records created after the job starts'
              }
            />
            <ChoiceCardItem
              value="updated"
              id="job-behavior-updated"
              title="Updated Records"
              description={
                compact
                  ? undefined
                  : 'Only records changed after the job starts'
              }
            />
            <ChoiceCardItem
              value="both"
              id="job-behavior-both"
              title="New & Updated"
              description={compact ? undefined : 'Both new and changed records'}
            />
          </RadioGroup>
        )}
      </Field>
    </div>
  );
}
