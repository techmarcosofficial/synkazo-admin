import {
  AlertTriangle,
  ExternalLink,
  Filter,
  Link2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { useJobDetailContext } from '../context';

import { associationsApi } from '@/api/associations';
import { connectionsApi } from '@/api/connections';
import { jobsApi } from '@/api/jobs';
import type { CrossObjectProperty } from '@/api/jobs';
import CrossObjectPropertiesDialog from '@/components/fieldmapping/CrossObjectPropertiesDialog';
import DefaultValuesDialog from '@/components/fieldmapping/DefaultValuesDialog';
import { validateDestinationSkipConditions } from '@/components/fieldmapping/DestinationSkipConditionsEditor';
import { validateExcludeConditions } from '@/components/fieldmapping/ExcludeConditionsEditor';
import FieldMappingCanvas, {
  type FieldDef as CanvasFieldDef,
  type MappingRow as CanvasMappingRow,
} from '@/components/fieldmapping/FieldMappingCanvas';
import {
  FieldMappingDraftFooter,
  FieldMappingWorkspaceHeader,
} from '@/components/fieldmapping/FieldMappingWorkspaceChrome';
import { supportsCrossObjectProperties } from '@/components/fieldmapping/supportsCrossObjectProperties';
export { supportsCrossObjectProperties } from '@/components/fieldmapping/supportsCrossObjectProperties';
import JobFiltersDialog from '@/components/fieldmapping/JobFiltersDialog';
import InfoTip from '@/components/shared/InfoTip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import {
  consolidateMappings,
  type ConsolidatedMapping,
} from '@/features/jobs/hooks';
import { useFieldMappingDraftStore } from '@/features/jobs/store/useFieldMappingDraftStore';
import {
  fmtObject,
  toCanvasField,
  type CanvasField,
} from '@/features/jobs/utils';
import { recordMatchesExcludeConditions } from '@/lib/excludeConditions';
import { useGuideSpot, useIsGuidedJob, type GuideSpot } from '@/features/guide';
import { classifyTypePair } from '@/lib/fieldMatching';
import type { Rule } from '@/lib/ruleEngine';
import { isValueMapRuleConfigured } from '@/lib/ruleValidation';
import type { Connection, FieldMapping } from '@/types';
import type {
  DestinationSkipCondition,
  ExcludeCondition,
} from '@/types/conditions';

type ExtConnection = Connection & { connectionType?: string };

export function findUnmappedEnumDetails(
  mappings: ConsolidatedMapping[],
  sourceFields: Array<{ key: string; label?: string; type?: string }>,
  destFields: Array<{ key: string; label?: string; type?: string }>,
) {
  return mappings.flatMap((m) => {
    if (m.dismissed) return [];
    const dests = Array.isArray(m.destField) ? m.destField : [m.destField];
    const sourceType = sourceFields.find((f) => f.key === m.sourceField)?.type;
    return dests.flatMap((dk) => {
      const df = destFields.find((f) => f.key === dk);
      if (classifyTypePair(sourceType, df?.type) !== 'value_map') return [];
      const rules = (m.destRules?.[dk] ?? []) as Rule[];
      if (isValueMapRuleConfigured(rules)) return [];
      const sf = sourceFields.find((f) => f.key === m.sourceField);
      return [
        {
          destKey: dk,
          destLabel: df?.label ?? dk,
          sourceLabel: sf?.label ?? m.sourceField,
        },
      ];
    });
  });
}

function normalizeMappings(
  mappings: ConsolidatedMapping[] | undefined | null,
  syncDirection?: string,
) {
  return (mappings || []).flatMap((m) => {
    const dests = Array.isArray(m.destField) ? m.destField : [m.destField];
    return dests.map((dk) => ({
      sourceField: m.sourceField,
      destField: dk,
      transformType: m.transformType ?? 'direct',
      transformConfig:
        m.transformType === 'combine'
          ? (m.transformConfig ?? null)
          : m.destRules?.[dk]
            ? { rules: m.destRules[dk] }
            : (m.transformConfig ?? null),
      isRequired: m.isRequired ?? false,
      isMatchField: m.matchDestKey === dk,
      matchPriority: m.matchDestKey === dk ? (m.matchOrder ?? null) : null,
      updatePolicy:
        m.destUpdatePolicy?.[dk] === 'create_only' ? 'create_only' : 'always',
      onEmpty: m.destOnEmpty?.[dk] ?? 'none',
      defaultValue: m.destDefaults?.[dk] ?? null,
      reverseOnEmpty: m.destReverseOnEmpty?.[dk] ?? 'none',
      reverseDefaultValue: m.destReverseDefaults?.[dk] ?? null,
      direction:
        m.direction ??
        (syncDirection === 'two_way' ? 'bidirectional' : undefined),
    }));
  });
}

/** A constant mapping — one side deliberately empty (see the FieldMapping entity). */
const isConstant = (m: { sourceField: string; destField: string }) =>
  !m.sourceField || !m.destField;

export function parseRequiredEmptyPolicyError(data: unknown): {
  side: 'source' | 'destination';
  fields: { field: string; label: string }[];
} | null {
  if (!data || typeof data !== 'object') return null;
  const error = data as Record<string, unknown>;
  if (
    error.code !== 'ST_REQUIRED_EMPTY_POLICY' ||
    (error.side !== 'source' && error.side !== 'destination') ||
    !Array.isArray(error.fields) ||
    !error.fields.every(
      (field) =>
        field &&
        typeof field.field === 'string' &&
        typeof field.label === 'string',
    )
  )
    return null;
  return {
    side: error.side,
    fields: error.fields as { field: string; label: string }[],
  };
}

export function showRequiredEmptyPolicyToast(
  error: NonNullable<ReturnType<typeof parseRequiredEmptyPolicyError>>,
  mappings: {
    sourceField: string;
    destField: string;
    onEmpty?: string;
    reverseOnEmpty?: string;
  }[],
  onReview: () => void,
  onOpenField: (
    field: string,
    side: 'source' | 'destination',
    constant: boolean,
  ) => void,
) {
  const eligibleMappings = error.fields.flatMap(({ field }) =>
    mappings.filter((mapping) =>
      error.side === 'source'
        ? mapping.sourceField === field &&
          (mapping.destField
            ? (mapping.reverseOnEmpty ?? 'none') === 'none'
            : (mapping.onEmpty ?? 'none') === 'none')
        : mapping.destField === field && (mapping.onEmpty ?? 'none') === 'none',
    ),
  );
  const firstMapping =
    eligibleMappings.find(
      (mapping) => mapping.sourceField && mapping.destField,
    ) ?? eligibleMappings[0];
  toast.error('Required ServiceTitan fields need an empty-value policy.', {
    description: (
      <ul className="list-disc pl-4">
        {error.fields.map(({ field, label }) => (
          <li key={field}>{label}</li>
        ))}
      </ul>
    ),
    action: {
      label: firstMapping ? 'Set policy' : 'Review issues',
      onClick: () => {
        onReview();
        if (firstMapping)
          onOpenField(
            firstMapping.destField || firstMapping.sourceField,
            error.side,
            !firstMapping.sourceField || !firstMapping.destField,
          );
      },
    },
    duration: 10000,
  });
}

const cloneMappings = (mappings: ConsolidatedMapping[]) =>
  JSON.parse(JSON.stringify(mappings)) as ConsolidatedMapping[];

const cloneConditions = (conditions: ExcludeCondition[]) =>
  JSON.parse(JSON.stringify(conditions)) as ExcludeCondition[];
const cloneDestinationConditions = (conditions: DestinationSkipCondition[]) =>
  JSON.parse(JSON.stringify(conditions)) as DestinationSkipCondition[];

export type MappingWorkspaceTab =
  'field-mapping' | 'default-mapping' | 'skip-record' | 'cross-object';

function FieldMappingSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Loading field mappings"
    >
      <div className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28 rounded-xl" />
          <Skeleton className="h-8 w-32 rounded-xl" />
          <Skeleton className="h-8 w-24 rounded-xl" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-48 rounded-xl" />
          <Skeleton className="size-9 rounded-xl" />
        </div>
      </div>

      <div>
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, column) => (
            <div key={column} className="space-y-3 rounded-3xl border p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-8 w-24 rounded-xl" />
              </div>
              {Array.from({ length: 4 }).map((_, row) => (
                <div
                  key={row}
                  className="flex items-center gap-3 rounded-2xl border px-3 py-3"
                >
                  <Skeleton className="size-5 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-2.5 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading field mappings…</span>
    </div>
  );
}

export function getWorkspaceDirtyState(
  activeWorkspaceTab: MappingWorkspaceTab,
  {
    mappingDirty,
    defaultsDirty,
    conditionsDirty,
  }: {
    mappingDirty: boolean;
    defaultsDirty: boolean;
    conditionsDirty: boolean;
  },
) {
  const anyDirty = mappingDirty || defaultsDirty || conditionsDirty;
  const activeDirty =
    activeWorkspaceTab === 'field-mapping'
      ? mappingDirty
      : activeWorkspaceTab === 'default-mapping'
        ? defaultsDirty
        : activeWorkspaceTab === 'skip-record'
          ? conditionsDirty
          : false;

  return { anyDirty, activeDirty };
}

const DEFAULT_CONFIG_KEYS = [
  'destOnEmpty',
  'destDefaults',
  'destReverseOnEmpty',
  'destReverseDefaults',
] as const;

const isConstantMapping = (mapping: ConsolidatedMapping) => {
  const destinations = Array.isArray(mapping.destField)
    ? mapping.destField
    : [mapping.destField];
  return !mapping.sourceField || destinations.every((field) => !field);
};

export const mergeDefaultConfiguration = (
  structure: ConsolidatedMapping[],
  defaults: ConsolidatedMapping[],
) => {
  const defaultRows = new Map(
    defaults
      .filter((mapping) => !isConstantMapping(mapping))
      .map((mapping) => [mapping.sourceField, mapping]),
  );

  const merged = structure
    .filter((mapping) => !isConstantMapping(mapping))
    .map((mapping) => {
      const next = cloneMappings([mapping])[0];
      const defaultRow = defaultRows.get(mapping.sourceField);
      const destinations = new Set(
        Array.isArray(mapping.destField)
          ? mapping.destField
          : [mapping.destField],
      );

      for (const key of DEFAULT_CONFIG_KEYS) {
        const config = defaultRow?.[key] as Record<string, string> | undefined;
        const entries = Object.entries(config ?? {}).filter(([field]) =>
          destinations.has(field),
        );
        if (entries.length > 0) {
          (next as unknown as Record<string, unknown>)[key] =
            Object.fromEntries(entries);
        } else {
          delete (next as unknown as Record<string, unknown>)[key];
        }
      }
      return next;
    });

  return [...merged, ...cloneMappings(defaults.filter(isConstantMapping))];
};

export default function FieldMappingTab() {
  const { projectId, job, refetch, patchJob } = useJobDetailContext();
  const getDraft = useFieldMappingDraftStore((state) => state.getDraft);
  const saveDraft = useFieldMappingDraftStore((state) => state.saveDraft);
  const clearTabDraft = useFieldMappingDraftStore(
    (state) => state.clearTabDraft,
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [mappingToolbarContainer, setMappingToolbarContainer] =
    useState<HTMLDivElement | null>(null);

  const targetField =
    searchParams.get('field') ||
    searchParams.get('highlightField') ||
    undefined;
  const targetSection = (searchParams.get('action') || undefined) as
    | import('@/components/fieldmapping/FieldSettingsDrawer').TargetDrawerSection
    | undefined;

  const handleClearTarget = useCallback(() => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('field');
    nextParams.delete('highlightField');
    nextParams.delete('action');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Mappings State
  const [fieldMappings, setFieldMappings] = useState<ConsolidatedMapping[]>([]);
  const mappedSourceKeys = useMemo(
    () =>
      Array.from(
        new Set(
          fieldMappings
            .map((mapping) => mapping.sourceField)
            .filter((field): field is string => Boolean(field)),
        ),
      ),
    [fieldMappings],
  );
  const mappedDestKeys = useMemo(
    () =>
      Array.from(
        new Set(
          fieldMappings
            .flatMap((mapping) =>
              Array.isArray(mapping.destField)
                ? mapping.destField
                : [mapping.destField],
            )
            .filter((field): field is string => Boolean(field)),
        ),
      ),
    [fieldMappings],
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [mappingDirty, setMappingDirty] = useState(false);
  const [attentionSignal, setAttentionSignal] = useState(0);
  const savedMappingsRef = useRef<ConsolidatedMapping[]>([]);

  // Exclude Conditions State
  const [excludeConditions, setExcludeConditions] = useState<
    ExcludeCondition[]
  >(job.excludeConditions ?? []);
  const [excludeConditionLogic, setExcludeConditionLogic] = useState<
    'AND' | 'OR'
  >(job.excludeConditionLogic ?? 'AND');
  const [destinationSkipConditions, setDestinationSkipConditions] = useState<
    DestinationSkipCondition[]
  >(job.destinationSkipConditions ?? []);
  const [conditionsDirty, setConditionsDirty] = useState(false);
  const [conditionsError, setConditionsError] = useState<string | null>(null);
  const [previewingConditions, setPreviewingConditions] = useState(false);
  const savedConditionsRef = useRef<{
    conditions: ExcludeCondition[];
    logic: 'AND' | 'OR';
    destinationConditions: DestinationSkipCondition[];
  }>({ conditions: [], logic: 'AND', destinationConditions: [] });

  // Dialog Controls
  const [showJobFiltersDialog, setShowJobFiltersDialog] = useState(false);
  const [showCrossObjectDialog, setShowCrossObjectDialog] = useState(false);
  const [showDefaultValuesDialog, setShowDefaultValuesDialog] = useState(false);

  const [loadingMappings, setLoadingMappings] = useState(true);
  const [mappingMode, setMappingMode] = useState<'edit' | 'fresh-setup'>(
    'edit',
  );
  const persistedSourceFieldsRef = useRef<Set<string>>(new Set());
  const [sourceFields, setSourceFields] = useState<CanvasField[]>([]);
  const [crossObjectProperties, setCrossObjectProperties] = useState<
    CrossObjectProperty[]
  >([]);
  const [destFields, setDestFields] = useState<CanvasField[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(true);

  const [srcPlatform, setSrcPlatform] = useState('servicetitan');
  const [dstPlatform, setDstPlatform] = useState('hubspot');

  const loadFields = useCallback(
    (refresh = false) => {
      if (!job.sourceObject || !job.destObject) return;
      setFieldsLoading(true);
      connectionsApi
        .listProjectConnections(projectId)
        .catch(() => [] as ExtConnection[])
        .then((conns: ExtConnection[]) => {
          const src =
            conns.find((c) => c.connectionType === 'source')?.platformId ||
            'servicetitan';
          const dst =
            conns.find((c) => c.connectionType === 'destination')?.platformId ||
            'hubspot';
          setSrcPlatform(src);
          setDstPlatform(dst);
          return Promise.all([
            connectionsApi
              .getProperties(projectId, src, job.sourceObject, { refresh })
              .catch(() => []),
            connectionsApi
              .getProperties(projectId, dst, job.destObject, { refresh })
              .catch(() => []),
          ]);
        })
        .then(([srcProps, dstProps]) => {
          setSourceFields(srcProps.map(toCanvasField));
          setDestFields(dstProps.map(toCanvasField));
        })
        .finally(() => setFieldsLoading(false));
    },
    [projectId, job.sourceObject, job.destObject],
  );

  useEffect(() => {
    const conditions = cloneConditions(job.excludeConditions ?? []);
    const logic = job.excludeConditionLogic ?? 'AND';
    const destinationConditions = cloneDestinationConditions(
      job.destinationSkipConditions ?? [],
    );
    savedConditionsRef.current = {
      conditions: cloneConditions(conditions),
      logic,
      destinationConditions: cloneDestinationConditions(destinationConditions),
    };

    const draft = getDraft(job.id);
    setExcludeConditions(
      draft?.conditionsDirty && draft.excludeConditions
        ? cloneConditions(draft.excludeConditions)
        : conditions,
    );
    setExcludeConditionLogic(
      draft?.conditionsDirty ? (draft.excludeConditionLogic ?? logic) : logic,
    );
    setDestinationSkipConditions(
      draft?.conditionsDirty && draft.destinationSkipConditions
        ? cloneDestinationConditions(draft.destinationSkipConditions)
        : destinationConditions,
    );
    setConditionsDirty(Boolean(draft?.conditionsDirty));
    setConditionsError(null);
  }, [job.id, getDraft]);

  useEffect(() => {
    jobsApi
      .listFieldMappings(projectId, job.id)
      .then((rows) => {
        const consolidated = consolidateMappings(rows);
        savedMappingsRef.current = cloneMappings(consolidated);
        persistedSourceFieldsRef.current = new Set(
          consolidated.map((m) => m.sourceField),
        );

        const draft = getDraft(job.id);
        const hasMappingDraft = Boolean(
          draft?.mappingDirty && draft.fieldMappings,
        );

        if (hasMappingDraft) {
          setFieldMappings(cloneMappings(draft!.fieldMappings!));
          setMappingDirty(true);
          if (draft!.mappingMode) setMappingMode(draft!.mappingMode);
        } else {
          setFieldMappings(consolidated);
          setMappingDirty(false);
          if (consolidated.length === 0) setMappingMode('fresh-setup');
        }
      })
      .catch(() => {})
      .finally(() => setLoadingMappings(false));
  }, [projectId, job.id, getDraft]);

  useEffect(() => {
    loadFields(false);
  }, [loadFields]);

  useEffect(() => {
    jobsApi
      .listCrossObjectProperties(projectId, job.id)
      .then(setCrossObjectProperties)
      .catch(() => setCrossObjectProperties([]));
  }, [job.id, projectId]);

  const anyDirty = mappingDirty || conditionsDirty;

  // First-run guide: Auto-map → choose an identifier → save, one ring at a time.
  const guided = useIsGuidedJob(job.id);
  let guideSpot: GuideSpot | null = null;
  if (guided && !loadingMappings && !fieldsLoading) {
    if (fieldMappings.length === 0) {
      guideSpot = {
        id: 'map-auto',
        target: ['[data-guide="auto-map-apply"]', '[data-guide="auto-map"]'],
        extras: [{ target: '[data-guide="add-mapping"]', mode: 'quiet' }],
        placement: 'bottom',
        title: 'Map fields automatically',
        body: 'Auto-map pairs fields with matching names and types, and you review every suggestion. Prefer to choose by hand? Use Add mapping.',
      };
    } else if (!fieldMappings.some((m) => Boolean(m.matchDestKey))) {
      // The label, the picker, the table column and every row's
      // "Set Identifier" light up together: any of them sets it.
      guideSpot = {
        id: 'map-identifier',
        target: '[data-guide="identifier-label"]',
        targetMode: 'text',
        extras: [
          { target: '[data-guide="identifier"]', mode: 'area' },
          { target: '[data-guide="identifier-select"]', mode: 'control' },
          { target: '[data-guide="identifier-column"]', mode: 'text' },
          { target: '[data-guide="set-identifier"]', mode: 'blink', all: true },
        ],
        placement: 'bottom',
        title: 'Choose an identifier',
        body: 'Pick one with Choose identifier, or Set Identifier on any row. Use a field that is unique per record, like an ID or email, so existing records update instead of duplicating.',
      };
    } else if (mappingDirty) {
      guideSpot = {
        id: 'map-save',
        target: '[data-guide="mapping-save"]',
        placement: 'top',
        title: 'Save your mapping',
        body: "Changes stay a draft until you save. If a field needs a value or a fix, we'll point you to it.",
      };
    }
  }
  useGuideSpot(guideSpot && { ...guideSpot, step: 'map' });

  useEffect(() => {
    if (!anyDirty) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', preventUnload);
    return () => {
      window.removeEventListener('beforeunload', preventUnload);
    };
  }, [anyDirty]);

  const isActive = job.isEnabled;

  const handleMappingsChange = (newMappings: ConsolidatedMapping[]) => {
    setFieldMappings(newMappings);
    setMappingDirty(true);
    setSaved(false);
    const nextMode = newMappings.length === 0 ? 'fresh-setup' : mappingMode;
    if (newMappings.length === 0) setMappingMode('fresh-setup');

    saveDraft(job.id, {
      fieldMappings: newMappings,
      mappingDirty: true,
      mappingMode: nextMode,
    });
  };

  const persistMappings = async (
    toSave: ConsolidatedMapping[],
    successMessage: string,
  ): Promise<boolean> => {
    const normalized = normalizeMappings(toSave, job.syncDirection);
    const pairs = normalized.filter((m) => !isConstant(m));
    if (pairs.length < 2) {
      toast.error('At least 2 field mappings are required before saving.');
      return false;
    }
    if (!pairs.some((m) => m.isMatchField)) {
      setAttentionSignal((s) => s + 1);
      toast.error(
        'At least one Identifier is required — designate an identifier key (like Email or ID) to look up matching records.',
        {
          action: {
            label: 'Review Issues',
            onClick: () => setAttentionSignal((s) => s + 1),
          },
          duration: 6000,
        },
      );
      return false;
    }

    const unmappedEnumDetails = findUnmappedEnumDetails(
      toSave,
      effectiveSourceFields,
      destFields,
    );
    if (unmappedEnumDetails.length > 0) {
      const firstUnmapped = unmappedEnumDetails[0];
      setAttentionSignal((s) => s + 1);
      const fieldList = unmappedEnumDetails
        .map((f) => `'${f.destLabel}' (from ${f.sourceLabel})`)
        .join(', ');
      toast.error(
        unmappedEnumDetails.length === 1
          ? `Field '${firstUnmapped.destLabel}' (${firstUnmapped.sourceLabel} → ${firstUnmapped.destLabel}) requires dropdown values to be mapped to destination options.`
          : `Dropdown fields require value mapping: ${fieldList}.`,
        {
          action: {
            label: 'Map Values',
            onClick: () => {
              setSearchParams(
                (prev) => {
                  const next = new URLSearchParams(prev);
                  next.set('field', firstUnmapped.destKey);
                  next.set('action', 'transforms');
                  return next;
                },
                { replace: true },
              );
            },
          },
          duration: 8000,
        },
      );
      return false;
    }

    const missingValue = normalized.filter(
      (m) =>
        (m.onEmpty === 'default' && !m.defaultValue) ||
        (m.reverseOnEmpty === 'default' && !m.reverseDefaultValue),
    );
    if (missingValue.length > 0) {
      setAttentionSignal((s) => s + 1);
      toast.error(
        `Missing fallback value for: ${missingValue
          .map((m) => m.destField || m.sourceField)
          .join(', ')}. Please specify a default value.`,
        {
          action: {
            label: 'Review Issues',
            onClick: () => setAttentionSignal((s) => s + 1),
          },
          duration: 6000,
        },
      );
      return false;
    }

    try {
      await jobsApi.replaceFieldMappings(
        projectId,
        job.id,
        normalized as unknown as FieldMapping[],
      );
      savedMappingsRef.current = cloneMappings(toSave);
      persistedSourceFieldsRef.current = new Set(
        toSave.map((mapping) => mapping.sourceField),
      );
      setMappingMode('edit');
      setSaved(true);
      toast.success(successMessage);
      refetch();
      return true;
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      const policyError = parseRequiredEmptyPolicyError(e.response?.data);
      if (policyError) {
        showRequiredEmptyPolicyToast(
          policyError,
          normalized,
          () => setAttentionSignal((signal) => signal + 1),
          (field, side, constant) =>
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.set('field', field);
                next.set(
                  'action',
                  constant
                    ? 'constant_fallbacks'
                    : side === 'source'
                      ? 'reverse_fallbacks'
                      : 'fallbacks',
                );
                return next;
              },
              { replace: true },
            ),
        );
      } else {
        toast.error(
          e.response?.data?.message ?? 'Failed to save field mappings.',
        );
      }
      return false;
    }
  };

  const handleExcludeConditionsChange = (
    conditions: ExcludeCondition[],
    logic: 'AND' | 'OR' = excludeConditionLogic,
  ) => {
    setExcludeConditions(conditions);
    setExcludeConditionLogic(logic);
    setConditionsDirty(true);
    setConditionsError(null);

    saveDraft(job.id, {
      excludeConditions: conditions,
      excludeConditionLogic: logic,
      conditionsDirty: true,
    });
  };

  const handleDestinationConditionsChange = (
    conditions: DestinationSkipCondition[],
  ) => {
    setDestinationSkipConditions(conditions);
    setConditionsDirty(true);
    setConditionsError(null);
    saveDraft(job.id, {
      destinationSkipConditions: conditions,
      conditionsDirty: true,
    });
  };

  const handlePreviewConditions = async () => {
    const error = validateExcludeConditions(excludeConditions);
    if (error) {
      setConditionsError(error);
      toast.error(error);
      return;
    }
    if (excludeConditions.length === 0) {
      toast.info('Add a condition before previewing matches.');
      return;
    }

    setPreviewingConditions(true);
    try {
      const sample = await associationsApi.getSampleRecord(
        projectId,
        job.sourceObject,
      );
      if (!sample) {
        toast.info(
          'No previously synced source record is available to preview.',
        );
        return;
      }
      const matches = recordMatchesExcludeConditions(
        sample,
        excludeConditions,
        excludeConditionLogic,
      );
      if (matches) {
        toast.success('Sample preview: this record would be skipped.');
      } else {
        toast.info(
          'Sample preview: this record would continue to field mapping.',
        );
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(
        e.response?.data?.message ??
          'Could not load a source record for preview.',
      );
    } finally {
      setPreviewingConditions(false);
    }
  };

  const persistExcludeConditions = async (): Promise<boolean> => {
    const error =
      validateExcludeConditions(excludeConditions) ??
      validateDestinationSkipConditions(destinationSkipConditions);
    if (error) {
      setConditionsError(error);
      toast.error(error);
      return false;
    }
    try {
      const patch = {
        excludeConditions:
          excludeConditions.length > 0 ? excludeConditions : null,
        excludeConditionLogic,
        destinationSkipConditions:
          destinationSkipConditions.length > 0
            ? destinationSkipConditions
            : null,
      };
      await jobsApi.updateJob(projectId, job.id, patch);
      patchJob(patch);
      savedConditionsRef.current = {
        conditions: cloneConditions(excludeConditions),
        logic: excludeConditionLogic,
        destinationConditions: cloneDestinationConditions(
          destinationSkipConditions,
        ),
      };
      setConditionsDirty(false);
      setConditionsError(null);
      toast.success('Exclude conditions saved.');
      return true;
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(
        e.response?.data?.message ?? 'Failed to save exclude conditions.',
      );
      return false;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const didSave = await persistMappings(
        fieldMappings,
        'Field mappings saved successfully.',
      );
      if (!didSave) return;
      setFieldMappings(cloneMappings(fieldMappings));
      setMappingDirty(false);
      clearTabDraft(job.id, 'field-mapping');

      if (conditionsDirty) {
        const didSaveConditions = await persistExcludeConditions();
        if (didSaveConditions) {
          clearTabDraft(job.id, 'skip-record');
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    const mappings = cloneMappings(savedMappingsRef.current);
    setFieldMappings(mappings);
    persistedSourceFieldsRef.current = new Set(
      mappings.map((mapping) => mapping.sourceField),
    );
    setMappingMode(mappings.length > 0 ? 'edit' : 'fresh-setup');
    setMappingDirty(false);
    clearTabDraft(job.id, 'field-mapping');

    const savedConditions = savedConditionsRef.current;
    setExcludeConditions(cloneConditions(savedConditions.conditions));
    setExcludeConditionLogic(savedConditions.logic);
    setDestinationSkipConditions(
      cloneDestinationConditions(savedConditions.destinationConditions),
    );
    setConditionsDirty(false);
    setConditionsError(null);
    clearTabDraft(job.id, 'skip-record');
    toast.info('Changes discarded.');
    setSaved(false);
  };

  if (loadingMappings || fieldsLoading) {
    return <FieldMappingSkeleton />;
  }

  const effectiveSourceFields: CanvasField[] = [
    ...sourceFields,
    ...crossObjectProperties.map((property) => ({
      key: property.sourceFieldKey,
      label: property.displayLabel,
      type: 'string',
      required: false,
      isCustom: false,
      readOnly: false,
      crossObject: true,
    })),
  ];

  const displayedConditionsError =
    conditionsError ??
    (conditionsDirty
      ? (validateExcludeConditions(excludeConditions) ??
        validateDestinationSkipConditions(destinationSkipConditions))
      : null);

  const isFirstTime =
    mappingMode === 'fresh-setup' && fieldMappings.length === 0;
  const totalFiltersCount =
    excludeConditions.length + destinationSkipConditions.length;
  const defaultValuesCount =
    Object.keys(job.defaultValues?.destination ?? {}).length +
    (job.syncDirection === 'two_way'
      ? Object.keys(job.defaultValues?.source ?? {}).length
      : 0);

  return (
    <div
      ref={workspaceRef}
      className={anyDirty ? 'space-y-4 pb-8' : 'space-y-4'}
    >
      {isActive && anyDirty && (
        <div className="bg-warning/10 flex items-start gap-3 rounded-4xl px-4 py-3">
          <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />
          <p className="text-warning text-sm">
            You are changing the mapping of an active sync job. These changes
            will only apply to future syncs.
          </p>
        </div>
      )}

      <div className="space-y-4">
        <FieldMappingWorkspaceHeader
          mappedCount={fieldMappings.length}
          setToolbarContainer={setMappingToolbarContainer}
          hideActionButtons
        />

        <div className="space-y-4">
          {fieldMappings.length > 0 &&
            !fieldMappings.some((mapping) => mapping.matchDestKey) && (
              <div className="border-warning/30 bg-warning/10 flex items-start gap-3 rounded-3xl border px-4 py-3.5">
                <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />
                {/* One line plus an info tip: the full explanation was three
                    lines of banner above the table everyone had to scroll past. */}
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <p className="text-foreground text-xs font-semibold">
                    Pick a field to match records on
                  </p>
                  <Badge
                    size="xs"
                    variant="secondary"
                    className="bg-primary/10 text-primary border-primary/20 border"
                  >
                    Identifier
                  </Badge>
                  <InfoTip>
                    Set at least one mapped field (like Email or Record ID) as a
                    unique identifier, using the key button on any row. Synkazo
                    uses it to find matching records and update them instead of
                    creating duplicates.
                  </InfoTip>
                </div>
              </div>
            )}

          {/* Active Job-Level Record Filters Summary Banner */}
          {totalFiltersCount > 0 && (
            <div
              className="bg-muted/40 border-border/70 flex flex-col gap-2.5 rounded-2xl border p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              data-testid="job-filters-active-summary"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                <div className="bg-primary/10 text-primary mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl sm:mt-0">
                  <ShieldCheck className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-foreground font-semibold">
                      Active Job-Level Record Filters
                    </span>
                    {excludeConditions.length > 0 && (
                      <Badge
                        variant="secondary"
                        className="bg-primary/10 text-primary border-primary/20 text-[11px] font-medium"
                      >
                        Source:{' '}
                        {
                          excludeConditions.filter((c) => c.enabled !== false)
                            .length
                        }{' '}
                        Active ({excludeConditionLogic})
                      </Badge>
                    )}
                    {destinationSkipConditions.length > 0 && (
                      <Badge
                        variant="secondary"
                        className="bg-primary/10 text-primary border-primary/20 text-[11px] font-medium"
                      >
                        Destination:{' '}
                        {
                          destinationSkipConditions.filter(
                            (c) => c.enabled !== false,
                          ).length
                        }{' '}
                        Guards
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {excludeConditions.length > 0 &&
                    destinationSkipConditions.length > 0
                      ? 'Records will be skipped from sync if source conditions match, or destination guard matches.'
                      : excludeConditions.length > 0
                        ? 'Records matching source criteria will be skipped before syncing.'
                        : 'Records will be skipped when destination guard criteria match.'}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowJobFiltersDialog(true)}
                className="h-8 shrink-0 gap-1.5 self-end text-xs font-medium sm:self-center"
              >
                <Filter className="size-3" />
                <span>Configure Filters</span>
              </Button>
            </div>
          )}

          <FieldMappingCanvas
            extraDropdownItems={
              <>
                <DropdownMenuItem
                  onClick={() => setShowJobFiltersDialog(true)}
                  className="cursor-pointer gap-2 text-xs"
                >
                  <ShieldCheck className="text-primary size-3.5" />
                  <span>Job Filters</span>
                  {totalFiltersCount > 0 && (
                    <Badge
                      variant="secondary"
                      size="xs"
                      className="ml-auto text-[10px]"
                    >
                      {totalFiltersCount}
                    </Badge>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setShowDefaultValuesDialog(true)}
                  className="cursor-pointer gap-2 text-xs"
                >
                  <Sparkles className="text-primary size-3.5" />
                  <span>Default Values</span>
                  {defaultValuesCount > 0 && (
                    <Badge
                      variant="secondary"
                      size="xs"
                      className="ml-auto text-[10px]"
                    >
                      {defaultValuesCount}
                    </Badge>
                  )}
                </DropdownMenuItem>
                {supportsCrossObjectProperties(srcPlatform) && (
                  <DropdownMenuItem
                    onClick={() => setShowCrossObjectDialog(true)}
                    className="cursor-pointer gap-2 text-xs"
                  >
                    <Link2 className="text-primary size-3.5" />
                    <span>Cross-Object</span>
                    {crossObjectProperties.length > 0 && (
                      <Badge
                        variant="secondary"
                        size="xs"
                        className="ml-auto text-[10px]"
                      >
                        {crossObjectProperties.length}
                      </Badge>
                    )}
                  </DropdownMenuItem>
                )}
              </>
            }
            isDirty={mappingDirty}
            sourceFields={effectiveSourceFields as unknown as CanvasFieldDef[]}
            destFields={destFields as unknown as CanvasFieldDef[]}
            mappings={fieldMappings as unknown as CanvasMappingRow[]}
            onMappingsChange={
              handleMappingsChange as unknown as (
                mappings: CanvasMappingRow[],
              ) => void
            }
            excludeConditions={excludeConditions}
            onExcludeConditionsChange={(conditions) =>
              handleExcludeConditionsChange(conditions, excludeConditionLogic)
            }
            sourcePlatform={srcPlatform}
            destPlatform={dstPlatform}
            sourceObject={fmtObject(job.sourceObject)}
            destObject={fmtObject(job.destObject)}
            onRefreshFields={() => loadFields(true)}
            fieldsLoading={fieldsLoading}
            projectId={projectId}
            jobId={job.id}
            onAddSourceField={null}
            onAddDestField={null}
            showDirectionToggle={job.syncDirection === 'two_way'}
            showHeading={false}
            toolbarContainer={mappingToolbarContainer}
            toolbarControlSize="default"
            directionReadOnly={(row) =>
              mappingMode === 'edit' &&
              persistedSourceFieldsRef.current.has(row.sourceField)
            }
            isFirstTime={isFirstTime}
            scrollToAttentionSignal={attentionSignal}
            targetField={targetField}
            targetSection={targetSection}
            onClearTarget={handleClearTarget}
          />

          <div className="border-border/60 bg-muted/40 flex flex-col gap-3 rounded-2xl border p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-xl">
                <Link2 className="size-4" />
              </div>
              <div>
                <p className="text-foreground font-semibold">
                  Need to link related records together?
                </p>
                <p className="text-muted-foreground text-xs">
                  Configure Record Associations to automatically link synced
                  records (e.g. Contacts to Companies or Jobs to Customers).
                </p>
              </div>
            </div>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="shrink-0 gap-1.5 text-xs font-medium"
            >
              <Link
                to={`/projects/${projectId}?tab=settings&section=associations`}
              >
                <span>Configure Associations</span>
                <ExternalLink className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <FieldMappingDraftFooter
        dirty={anyDirty}
        saving={saving}
        saved={saved}
        onDiscard={handleDiscard}
        onSave={() => void handleSave()}
      />

      {/* Job Filters Dialog */}
      <DefaultValuesDialog
        open={showDefaultValuesDialog}
        onOpenChange={setShowDefaultValuesDialog}
        projectId={projectId}
        job={job}
        sourceFields={sourceFields as unknown as CanvasFieldDef[]}
        destinationFields={destFields as unknown as CanvasFieldDef[]}
        sourcePlatform={srcPlatform}
        destinationPlatform={dstPlatform}
        mappedSourceKeys={mappedSourceKeys}
        mappedDestinationKeys={mappedDestKeys}
        mappings={fieldMappings}
        onSaved={(updated) => {
          patchJob({ defaultValues: updated.defaultValues });
          refetch();
        }}
      />

      <JobFiltersDialog
        open={showJobFiltersDialog}
        onOpenChange={setShowJobFiltersDialog}
        sourceFields={effectiveSourceFields as unknown as CanvasFieldDef[]}
        destinationFields={destFields as unknown as CanvasFieldDef[]}
        sourceConditions={excludeConditions}
        sourceConditionLogic={excludeConditionLogic}
        destinationConditions={destinationSkipConditions}
        onSourceChange={handleExcludeConditionsChange}
        onDestinationChange={handleDestinationConditionsChange}
        onPreviewSource={handlePreviewConditions}
        previewingSource={previewingConditions}
        error={displayedConditionsError}
        mappedSourceKeys={mappedSourceKeys}
        mappedDestinationKeys={mappedDestKeys}
      />

      {/* Cross-Object Properties Dialog */}
      <CrossObjectPropertiesDialog
        open={showCrossObjectDialog}
        onOpenChange={setShowCrossObjectDialog}
        projectId={projectId}
        jobId={job.id}
        platformId={srcPlatform}
        sourceObject={job.sourceObject}
        sourceFields={sourceFields as unknown as CanvasFieldDef[]}
        properties={crossObjectProperties}
        onPropertiesChange={setCrossObjectProperties}
      />
    </div>
  );
}
