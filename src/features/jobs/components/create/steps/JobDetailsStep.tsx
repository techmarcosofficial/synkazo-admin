import { ArrowLeftRight, InfoIcon, Sparkles } from 'lucide-react';
import type { ComponentType, Dispatch, ReactNode, SetStateAction } from 'react';

import PlatformObjectSelector, {
  type PlatformObjectSelectorProps,
} from '../PlatformObjectSelector';

import HeadingPair from '@/components/shared/HeadingPair';
import InfoTip from '@/components/shared/InfoTip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import SyncDirectionFields from '@/features/jobs/components/SyncDirectionFields';
import { KNOWN_PIPELINE_OBJECTS, type JobConfig } from '@/features/jobs/types';
import { supportsCustomObjects } from '@/lib/platformCapabilities';
import { cn } from '@/lib/utils';
import type { ObjectCapability } from '@/api/connections';
import {
  useTwoWayCapabilitiesQuery,
  type ObjectItem,
} from '@/queries/useConnections';
import type { Connection } from '@/types';
import { useGuideSpot, useIsCreatingGuidedJob } from '@/features/guide';

interface SyncRecipe {
  id: string;
  title: string;
  description: string;
  sourcePlatform: string;
  destPlatform: string;
  sourceObject: string;
  destObject: string;
  name: string;
  badge?: string;
}

const PRESET_RECIPES: SyncRecipe[] = [
  {
    id: 'st-hb-customers-contacts',
    title: 'Customers → Contacts',
    description:
      'Sync homeowner and commercial client profiles into HubSpot CRM contacts.',
    sourcePlatform: 'servicetitan',
    destPlatform: 'hubspot',
    sourceObject: 'customers',
    destObject: 'contacts',
    name: 'Customers → Contacts',
    badge: 'Most Popular',
  },
  {
    id: 'st-hb-customers-companies',
    title: 'Customers → Companies',
    description:
      'Sync commercial accounts and business clients into HubSpot CRM companies.',
    sourcePlatform: 'servicetitan',
    destPlatform: 'hubspot',
    sourceObject: 'customers',
    destObject: 'companies',
    name: 'Customers → Companies',
    badge: 'Most Popular',
  },
  {
    id: 'st-hb-jobs-deals',
    title: 'Jobs → Deals',
    description:
      'Sync booked, active, and completed jobs into HubSpot sales pipeline deals.',
    sourcePlatform: 'servicetitan',
    destPlatform: 'hubspot',
    sourceObject: 'jobs',
    destObject: 'deals',
    name: 'Jobs → Deals',
  },
  {
    id: 'st-hb-invoices-deals',
    title: 'Invoices → Deals',
    description:
      'Track invoice totals, payments, and balances directly inside HubSpot deals.',
    sourcePlatform: 'servicetitan',
    destPlatform: 'hubspot',
    sourceObject: 'invoices',
    destObject: 'deals',
    name: 'Invoices → Deals',
  },
  {
    id: 'hb-st-contacts-customers',
    title: 'Contacts → Customers',
    description:
      'Sync inbound CRM marketing leads and contacts into ServiceTitan customer records.',
    sourcePlatform: 'hubspot',
    destPlatform: 'servicetitan',
    sourceObject: 'contacts',
    destObject: 'customers',
    name: 'Contacts → Customers',
    badge: 'Two-Way Sync',
  },
  {
    id: 'hb-st-companies-customers',
    title: 'Companies → Customers',
    description:
      'Sync CRM company accounts into ServiceTitan customer records.',
    sourcePlatform: 'hubspot',
    destPlatform: 'servicetitan',
    sourceObject: 'companies',
    destObject: 'customers',
    name: 'Companies → Customers',
    badge: 'Two-Way Sync',
  },
];

const DEFAULT_CUSTOM_OBJECT_TOOLTIP = (side: 'source' | 'destination') =>
  `This platform's objects are fixed — custom objects must be created in the ${side} platform`;

function customObjectGating(
  platformId: string,
  connection: Connection | undefined,
  side: 'source' | 'destination',
) {
  const blocked = connection?.providerMetadata?.supportsCustomObjects === false;
  return {
    canAddCustomObject: supportsCustomObjects(platformId) && !blocked,
    customObjectTooltip: blocked
      ? (connection?.providerMetadata?.customObjectsBlockedReason ??
        "Custom objects aren't available on this HubSpot connection")
      : DEFAULT_CUSTOM_OBJECT_TOOLTIP(side),
    customObjectsWarning:
      connection?.providerMetadata?.customObjectsScopeWarning,
  };
}

export default function JobDetailsStep({
  config,
  setConfig,
  errors,
  setErrors,
  availablePlatforms,
  objectsByPlatform,
  customSourceObjects,
  customDestObjects,
  sourceConnection,
  destConnection,
  onAddCustomObject,
  projectId,
  projectSyncMode = null,
  deletionAllowed,
  compact = false,
  existingJobs = [],
  ObjectSelector = PlatformObjectSelector,
  allowCustomObjectCreation = true,
  allowPlatformSwap = true,
  twoWayNotice,
}: {
  config: JobConfig;
  setConfig: Dispatch<SetStateAction<JobConfig>>;
  errors: Record<string, string | undefined>;
  setErrors: Dispatch<SetStateAction<Record<string, string | undefined>>>;
  availablePlatforms: { platformId: string; label: string }[];
  objectsByPlatform: Record<string, ObjectItem[]>;
  customSourceObjects: string[];
  customDestObjects: string[];
  sourceConnection?: Connection;
  destConnection?: Connection;
  onAddCustomObject: (side: 'source' | 'dest') => void;
  projectId: string;
  /** Project-level gate — locks the Job Type radio to the project's mode. Null = unrestricted. */
  projectSyncMode?: 'one_way' | 'two_way' | null;
  /** Project's record deletion/deactivation opt-in — see SyncDirectionFields. */
  deletionAllowed?: boolean;
  /** Uses tighter spacing and concise copy in the standalone create dialog. */
  compact?: boolean;
  existingJobs?: Array<{
    sourceObject?: string;
    destObject?: string;
    status?: string;
  }>;
  ObjectSelector?: ComponentType<PlatformObjectSelectorProps>;
  allowCustomObjectCreation?: boolean;
  allowPlatformSwap?: boolean;
  twoWayNotice?: ReactNode;
}) {
  // First-run guide: source → destination → Create, as each gets filled.
  const guiding = useIsCreatingGuidedJob();
  useGuideSpot(
    guiding &&
      (!config.sourceObject
        ? {
            id: 'job-source',
            step: 'job',
            target: '[data-guide="job-source"]',
            extras: [
              { target: '[aria-label="Recommended sync recipes"]', mode: 'quiet' },
            ],
            title: 'Choose what to sync from',
            body: 'Pick the source records, or tap a recommended recipe above to fill both sides at once.',
          }
        : !config.destObject
          ? {
              id: 'job-destination',
              step: 'job',
              target: '[data-guide="job-destination"]',
              title: 'Choose where it lands in HubSpot',
              body: 'Pick the HubSpot object these records become, like Contacts or Companies.',
            }
          : {
              id: 'create-job-submit',
              step: 'job',
              target: '[data-guide="create-job-submit"]',
              title: 'Create your sync job',
              body: 'The name filled in for you. Next you will map fields and run a small test.',
            }),
  );
  const relevantRecipes = PRESET_RECIPES.filter((r) => {
    if (
      r.sourcePlatform !== config.sourcePlatform ||
      r.destPlatform !== config.destPlatform
    ) {
      return false;
    }
    const alreadyExists = existingJobs.some(
      (job) =>
        job.sourceObject?.toLowerCase() === r.sourceObject.toLowerCase() &&
        job.destObject?.toLowerCase() === r.destObject.toLowerCase(),
    );
    return !alreadyExists;
  });
  const displayedRecipes = relevantRecipes.slice(0, 2);

  const sourceGating = customObjectGating(
    config.sourcePlatform,
    sourceConnection,
    'source',
  );
  const destGating = customObjectGating(
    config.destPlatform,
    destConnection,
    'destination',
  );
  // Two-way jobs write back to the source, so objects either side can't write
  // to are greyed out with the reason (capability endpoint).
  const isTwoWay = (projectSyncMode ?? config.syncDirection) === 'two_way';
  const capabilities = useTwoWayCapabilitiesQuery(
    projectId,
    config.sourcePlatform,
    config.destPlatform,
    isTwoWay,
  ).data;
  const withTwoWayBlocks = (
    objects: ObjectItem[],
    caps: ObjectCapability[] | undefined,
  ): ObjectItem[] => {
    if (!isTwoWay || !caps) return objects;
    const byName = new Map(caps.map((c) => [c.objectName, c]));
    return objects.map((o) => {
      const cap = byName.get(o.id);
      return cap && !cap.isTwoWaySupported
        ? {
            ...o,
            twoWayBlockedReason:
              cap.reason ?? "Can't be used in a two-way job",
          }
        : o;
    });
  };
  const sourceIdentityProperty = isTwoWay
    ? capabilities?.source.find((c) => c.objectName === config.sourceObject)
        ?.identityProperty
    : null;

  const handleObjectChange = (
    field: 'sourceObject' | 'destObject',
    val: string,
  ) => {
    const updated: JobConfig = { ...config, [field]: val };
    if (updated.sourceObject && updated.destObject) {
      const getObjLabel = (platformId: string, objId: string) =>
        (objectsByPlatform[platformId] || []).find((o) => o.id === objId)
          ?.label || objId;
      const srcLabel = getObjLabel(
        updated.sourcePlatform,
        updated.sourceObject,
      );
      const dstLabel = getObjLabel(updated.destPlatform, updated.destObject);
      const autoName = `${srcLabel} → ${dstLabel}`;
      const prevSrc = getObjLabel(config.sourcePlatform, config.sourceObject);
      const prevDst = getObjLabel(config.destPlatform, config.destObject);
      if (!config.name || config.name === `${prevSrc} → ${prevDst}`)
        updated.name = autoName;
    }
    setConfig(updated);
  };

  return (
    <div className={cn(compact ? 'space-y-4' : 'space-y-6')}>
      {/* Recommended Recipes (showing 2 at a time) */}
      {displayedRecipes.length > 0 && (
        <section aria-label="Recommended sync recipes" className="space-y-2">
          <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold">
            <Sparkles className="text-primary size-3.5" />
            Recommended Sync Recipes (1-Click)
          </h3>
          <div className="space-y-1.5">
            {displayedRecipes.map((recipe) => {
              const isSelected =
                config.sourceObject === recipe.sourceObject &&
                config.destObject === recipe.destObject;
              return (
                <button
                  key={recipe.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setConfig((c) => ({
                      ...c,
                      sourceObject: recipe.sourceObject,
                      destObject: recipe.destObject,
                      name: recipe.name,
                    }));
                    setErrors((errs) => ({
                      ...errs,
                      sourceObject: undefined,
                      destObject: undefined,
                      name: undefined,
                    }));
                  }}
                  className={cn(
                    'group flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors',
                    isSelected
                      ? 'border-primary bg-primary/5'
                      : 'border-border/70 bg-card hover:border-primary/40 hover:bg-muted/30',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-foreground group-hover:text-primary text-xs font-semibold">
                        {recipe.title}
                      </span>
                      {recipe.badge && (
                        <Badge
                          variant="secondary"
                          className="border-primary/20 bg-primary/10 text-primary shrink-0 px-1.5 py-0 text-[10px] leading-4 font-medium"
                        >
                          {recipe.badge}
                        </Badge>
                      )}
                      {recipe.description && (
                        <>
                          <InfoTip as="span">{recipe.description}</InfoTip>
                          {/* The row is itself a button, so the tip's trigger
                              is a plain span; this keeps the description in
                              the row's accessible name. */}
                          <span className="sr-only">{recipe.description}</span>
                        </>
                      )}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 text-xs font-medium',
                      isSelected
                        ? 'text-primary'
                        : 'text-muted-foreground group-hover:text-primary',
                    )}
                  >
                    {isSelected ? '✓ Selected' : 'Apply →'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {displayedRecipes.length > 0 && !compact && (
        <div className="flex items-center gap-2">
          <span className="bg-border h-px flex-1" />
          <span className="text-muted-foreground text-xs">
            Or set it up manually
          </span>
          <span className="bg-border h-px flex-1" />
        </div>
      )}

      {/* Connection */}
      <div className={cn(compact ? 'space-y-2' : 'space-y-3')}>
        {!compact && (
          <HeadingPair
            visualLevel="card"
            level="h3"
            title="What to sync"
            subtitle="Pick the records you want to keep in sync — or use a 1-click recipe above."
          />
        )}

        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[1fr_auto_1fr]">
          <div data-guide="job-source">
            <ObjectSelector
              label="Source"
              platformId={config.sourcePlatform}
              platformLabel={
                availablePlatforms.find(
                  (p) => p.platformId === config.sourcePlatform,
                )?.label ?? config.sourcePlatform
              }
              objects={withTwoWayBlocks(
                objectsByPlatform[config.sourcePlatform] || [],
                capabilities?.source,
              )}
              object={config.sourceObject}
              onObjectChange={(val) => handleObjectChange('sourceObject', val)}
              error={errors.sourceObject}
              customObjects={customSourceObjects}
              onAddCustomObject={() => onAddCustomObject('source')}
              canAddCustomObject={
                allowCustomObjectCreation && sourceGating.canAddCustomObject
              }
              customObjectTooltip={sourceGating.customObjectTooltip}
              customObjectsWarning={sourceGating.customObjectsWarning}
            />
          </div>

          <div className="flex items-center justify-center md:pt-9">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={!allowPlatformSwap}
              onClick={() =>
                setConfig((c) => ({
                  ...c,
                  sourcePlatform: c.destPlatform,
                  destPlatform: c.sourcePlatform,
                  sourceObject: '',
                  destObject: '',
                  name: '',
                }))
              }
              title={allowPlatformSwap ? 'Swap source and destination' : 'The project platform direction is fixed'}
            >
              <ArrowLeftRight />
            </Button>
          </div>

          <div data-guide="job-destination">
            <ObjectSelector
              label="Destination"
              platformId={config.destPlatform}
              platformLabel={
                availablePlatforms.find(
                  (p) => p.platformId === config.destPlatform,
                )?.label ?? config.destPlatform
              }
              objects={withTwoWayBlocks(
                objectsByPlatform[config.destPlatform] || [],
                capabilities?.dest,
              )}
              object={config.destObject}
              onObjectChange={(val) => handleObjectChange('destObject', val)}
              error={errors.destObject}
              customObjects={customDestObjects}
              onAddCustomObject={() => onAddCustomObject('dest')}
              canAddCustomObject={
                allowCustomObjectCreation && destGating.canAddCustomObject
              }
              customObjectTooltip={destGating.customObjectTooltip}
              customObjectsWarning={destGating.customObjectsWarning}
            />
          </div>
        </div>

        {sourceIdentityProperty && (
          <Alert>
            <InfoIcon />
            <AlertDescription>
              HubSpot keeps this record&apos;s source ID in{' '}
              <code className="text-foreground">{sourceIdentityProperty}</code>
              . Map the source <code className="text-foreground">id</code> to
              it in the next step so two-way sync can always find the existing
              record.
            </AlertDescription>
          </Alert>
        )}

        {!compact &&
          config.destObject &&
          KNOWN_PIPELINE_OBJECTS.has(config.destObject.toLowerCase()) && (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                HubSpot{' '}
                <strong className="text-foreground">{config.destObject}</strong>{' '}
                use pipeline stages — the next step will let you select a
                pipeline and map statuses.
              </AlertDescription>
            </Alert>
          )}
      </div>

      {/* Job Details */}
      <div className={cn(!compact && 'space-y-3 border-t pt-6')}>
        {!compact && (
          <HeadingPair
            visualLevel="card"
            level="h3"
            title="Job details"
            subtitle="Give this sync a clear name so it is easy to identify later."
          />
        )}
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="job-name" required>
            Job Name
          </FieldLabel>
          <Input
            id="job-name"
            value={config.name}
            onChange={(e) => {
              setConfig({ ...config, name: e.target.value });
              setErrors((p) => ({ ...p, name: undefined }));
            }}
            placeholder="e.g. Customers → Contacts"
            aria-invalid={!!errors.name}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>
      </div>

      {/* Sync Behaviour */}
      <div className={cn(!compact && 'space-y-3 border-t pt-6')}>
        {!compact && (
          <HeadingPair
            visualLevel="card"
            level="h3"
            title="Sync settings"
            subtitle="Control which changes are included in this sync."
          />
        )}

        <SyncDirectionFields
          projectSyncMode={projectSyncMode}
          deletionAllowed={deletionAllowed}
          syncDirection={config.syncDirection}
          sourceOfTruth={config.sourceOfTruth}
          deleteHandling={config.deleteHandling}
          hubspotWebhookEnabled={config.hubspotWebhookEnabled}
          syncTrigger={config.syncTrigger}
          sourcePlatform={config.sourcePlatform}
          destPlatform={config.destPlatform}
          availablePlatforms={availablePlatforms}
          sourceConnection={sourceConnection}
          destConnection={destConnection}
          projectId={projectId}
          twoWayNotice={twoWayNotice}
          onSyncDirectionChange={(v) =>
            setConfig({ ...config, syncDirection: v })
          }
          onSourceOfTruthChange={(v) =>
            setConfig({ ...config, sourceOfTruth: v })
          }
          onDeleteHandlingChange={(v) =>
            setConfig({ ...config, deleteHandling: v })
          }
          syncFromMode={config.syncFromMode}
          syncFromDate={config.syncFromDate}
          onSyncFromModeChange={(v) => {
            setConfig({ ...config, syncFromMode: v });
            setErrors((prev) => ({ ...prev, syncFromDate: undefined }));
          }}
          onSyncFromDateChange={(v) => {
            setConfig({ ...config, syncFromDate: v });
            setErrors((prev) => ({ ...prev, syncFromDate: undefined }));
          }}
          syncFromError={errors.syncFromDate}
          onHubspotWebhookEnabledChange={(v) =>
            setConfig({ ...config, hubspotWebhookEnabled: v })
          }
          onSyncTriggerChange={(v) => setConfig({ ...config, syncTrigger: v })}
          compact={compact}
        />
      </div>
    </div>
  );
}
