import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  CircleHelp,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import {
  associationsApi,
  type AssociationCondition,
  type AssociationRule,
} from '@/api/associations';
import AssociationConditionsEditor, {
  validateConditions,
} from '@/components/associations/AssociationConditionsEditor';
import AssociationSourceTransformEditor, {
  validateSourceTransformRules,
} from '@/components/associations/AssociationSourceTransformEditor';
import FormDialog from '@/components/form/FormDialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Rule } from '@/lib/ruleEngine';

export interface ProjectObject {
  sourceObject: string;
  hsObjectType: string;
}

export interface ObjectField {
  field: string;
  isArray: boolean;
  label?: string;
}

export interface AssociationType {
  typeId: number | string;
  category: string;
  label: string;
}

export interface AssociationRuleFormOperations {
  getProjectObjects: (projectId: string) => Promise<ProjectObject[]>;
  getAssociationFields: (
    projectId: string,
    sourceObject: string,
  ) => Promise<ObjectField[]>;
  getOwnerFields: (projectId: string) => Promise<ObjectField[]>;
  getAssociationTypes: (
    projectId: string,
    from: string,
    to: string,
  ) => Promise<AssociationType[]>;
  createRule: (
    projectId: string,
    input: Partial<AssociationRule>,
    reason: string,
  ) => Promise<unknown>;
  updateRule: (
    projectId: string,
    ruleId: string,
    input: Partial<AssociationRule>,
    reason: string,
  ) => Promise<unknown>;
  getFieldValueSamples?: (
    projectId: string,
    sourceObject: string,
    field: string,
    limit?: number,
  ) => Promise<string[]>;
}

interface AssociationRuleFormDialogBaseProps {
  projectId: string;
  onSuccess: () => void;
  onClose: () => void;
  operations?: AssociationRuleFormOperations;
}

type AssociationRuleFormDialogProps = AssociationRuleFormDialogBaseProps &
  ({ mode: 'create'; rule?: never } | { mode: 'edit'; rule: AssociationRule });

interface FormErrors {
  sourceObject?: string;
  sourceMatchField?: string;
  targetObject?: string;
  targetMatchField?: string;
  conditions?: string;
  sourceTransformRules?: string;
  name?: string;
  hsAssociationTypeId?: string;
  reason?: string;
}

const STEPS = ['Match records', 'Rule details'];
const OWNER_OBJECT = 'record_owner';

/** Keep generated field keys as option values, never as visible labels. */
export function sourceFieldOptionLabel(
  field: ObjectField,
  index: number,
): string {
  const label = field.label?.trim();
  if (label && label !== field.field) return label;
  if (field.field.startsWith('__combine__:'))
    return `Combined property ${index + 1}`;
  if (field.field.startsWith('__cross_object__:'))
    return `Imported property ${index + 1}`;
  return label || field.field;
}
const isRecordOwner = (targetObject: string) => targetObject === OWNER_OBJECT;
const targetObjectLabel = (targetObject: string) =>
  isRecordOwner(targetObject) ? 'Record Owner' : targetObject;

function HelpTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground rounded-full"
            aria-label={label}
          >
            <CircleHelp className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-64">
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default function AssociationRuleFormDialog({
  mode,
  projectId,
  rule,
  onSuccess,
  onClose,
  operations,
}: AssociationRuleFormDialogProps) {
  const [step, setStep] = useState(mode === 'edit' ? 1 : 0);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [loadingTypes, setLoadingTypes] = useState(false);

  const [projectObjects, setProjectObjects] = useState<ProjectObject[]>([]);
  const [loadingObjects, setLoadingObjects] = useState(true);

  const [sourceFields, setSourceFields] = useState<ObjectField[]>([]);
  const [loadingSourceFields, setLoadingSourceFields] = useState(false);
  const [sourceFieldsError, setSourceFieldsError] = useState(false);
  const [targetFields, setTargetFields] = useState<ObjectField[]>([]);
  const [loadingTargetFields, setLoadingTargetFields] = useState(false);
  const [targetFieldsError, setTargetFieldsError] = useState(false);
  const [associationTypes, setAssociationTypes] = useState<AssociationType[]>(
    [],
  );

  const [form, setForm] = useState(() => ({
    name: rule?.name ?? '',
    sourceObject: rule?.sourceObject ?? '',
    sourceMatchField: rule?.sourceMatchField ?? '',
    hsSourceObjectType:
      rule?.destSourceObjectType ?? rule?.hsSourceObjectType ?? '',
    targetObject: rule?.targetObject ?? '',
    targetMatchField: rule?.targetMatchField ?? '',
    hsTargetObjectType:
      rule?.destTargetObjectType ?? rule?.hsTargetObjectType ?? '',
    hsAssociationTypeId: String(
      rule?.assocTypeId ?? rule?.hsAssociationTypeId ?? '',
    ),
    hsAssociationCategory: rule?.assocCategory ?? 'HUBSPOT_DEFINED',
    hsAssociationLabel: rule?.assocLabel ?? '',
    cardinality: rule?.cardinality ?? 'many_to_many',
  }));
  const [conditions, setConditions] = useState<AssociationCondition[]>(
    rule?.conditions ?? [],
  );
  const [conditionLogic, setConditionLogic] = useState<'AND' | 'OR'>(
    rule?.conditionLogic ?? 'AND',
  );
  const [sourceTransformRules, setSourceTransformRules] = useState<Rule[]>(
    rule?.sourceTransformRules ?? [],
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  // Dirty once the user has advanced past step 0 or filled in any field —
  // drives the "Discard changes?" confirmation on close.
  const isDirty =
    mode === 'edit'
      ? form.name !== (rule.name ?? '') ||
        form.cardinality !== (rule.cardinality ?? 'many_to_many') ||
        conditionLogic !== (rule.conditionLogic ?? 'AND') ||
        JSON.stringify(conditions) !== JSON.stringify(rule.conditions ?? []) ||
        JSON.stringify(sourceTransformRules) !==
          JSON.stringify(rule.sourceTransformRules ?? []) ||
        reason.trim().length > 0
      : step > 0 ||
        conditions.length > 0 ||
        conditionLogic !== 'AND' ||
        sourceTransformRules.length > 0 ||
        reason.trim().length > 0 ||
        Object.values(form).some(
          (v) => v !== '' && v !== 'many_to_many' && v !== 'HUBSPOT_DEFINED',
        );

  useEffect(() => {
    (operations
      ? operations.getProjectObjects(projectId)
      : associationsApi.getProjectObjects(projectId)
    )
      .then((data: unknown) => setProjectObjects(data as ProjectObject[]))
      .catch(() => setProjectObjects([]))
      .finally(() => setLoadingObjects(false));
  }, [projectId, operations]);

  useEffect(() => {
    if (!form.sourceObject) {
      setSourceFields([]);
      return;
    }
    let active = true;
    setSourceFields([]);
    setLoadingSourceFields(true);
    setSourceFieldsError(false);
    (operations
      ? operations.getAssociationFields(projectId, form.sourceObject)
      : associationsApi.getAssociationFields(projectId, form.sourceObject)
    )
      .then((fields) => {
        if (active) setSourceFields(fields);
      })
      .catch(() => {
        if (active) setSourceFieldsError(true);
      })
      .finally(() => {
        if (active) setLoadingSourceFields(false);
      });
    return () => {
      active = false;
    };
  }, [form.sourceObject, projectId, operations]);

  useEffect(() => {
    if (!form.targetObject) {
      setTargetFields([]);
      return;
    }
    let active = true;
    setTargetFields([]);
    setLoadingTargetFields(true);
    setTargetFieldsError(false);
    const request =
      form.targetObject === OWNER_OBJECT
        ? operations
          ? operations.getOwnerFields(projectId)
          : associationsApi.getOwnerFields(projectId)
        : operations
          ? operations.getAssociationFields(projectId, form.targetObject)
          : associationsApi.getAssociationFields(projectId, form.targetObject);
    request
      .then((fields) => {
        if (!active) return;
        setTargetFields(fields);
        if (form.targetObject === OWNER_OBJECT && mode === 'create') {
          setForm((current) => ({
            ...current,
            targetMatchField:
              current.targetMatchField ||
              (fields.some((field) => field.field === 'email') ? 'email' : ''),
          }));
        }
      })
      .catch(() => {
        if (active) setTargetFieldsError(true);
      })
      .finally(() => {
        if (active) setLoadingTargetFields(false);
      });
    return () => {
      active = false;
    };
  }, [form.targetObject, mode, projectId, operations]);

  useEffect(() => {
    if (mode === 'edit' || form.name) return;
    const autoName = `${form.sourceObject} ↔ ${targetObjectLabel(form.targetObject)}`;
    if (form.sourceObject && form.targetObject) {
      setForm((f) => ({ ...f, name: autoName }));
    }
  }, [form.name, form.sourceObject, form.targetObject, mode]);

  useEffect(() => {
    if (
      !form.hsSourceObjectType ||
      !form.hsTargetObjectType ||
      form.targetObject === OWNER_OBJECT
    )
      return;
    if (mode === 'edit') return;
    setLoadingTypes(true);
    (operations
      ? operations.getAssociationTypes(
          projectId,
          form.hsSourceObjectType,
          form.hsTargetObjectType,
        )
      : associationsApi.getAssociationTypes(
          projectId,
          form.hsSourceObjectType,
          form.hsTargetObjectType,
        )
    )
      .then((data: unknown) => setAssociationTypes(data as AssociationType[]))
      .catch(() => setAssociationTypes([]))
      .finally(() => setLoadingTypes(false));
  }, [
    form.hsSourceObjectType,
    form.hsTargetObjectType,
    form.targetObject,
    mode,
    projectId,
    operations,
  ]);

  const validate = () => {
    const errs: FormErrors = {};
    if (step === 0) {
      if (
        loadingSourceFields ||
        loadingTargetFields ||
        sourceFieldsError ||
        targetFieldsError
      )
        return false;
      if (
        form.sourceMatchField &&
        !sourceFields.some((field) => field.field === form.sourceMatchField)
      )
        errs.sourceMatchField = 'Select an available source field';
      if (
        form.targetMatchField &&
        !targetFields.some((field) => field.field === form.targetMatchField)
      )
        errs.targetMatchField = 'Select an available target field';
      if (!form.sourceObject) errs.sourceObject = 'Select source object';
      if (!form.sourceMatchField)
        errs.sourceMatchField = 'Select source match field';
      if (!form.targetObject) errs.targetObject = 'Select target object';
      if (!form.targetMatchField)
        errs.targetMatchField = 'Select target match field';
      if (
        !isRecordOwner(form.targetObject) &&
        form.sourceObject === form.targetObject
      )
        errs.targetObject = 'Source and target must be different objects';
      const transformErr = validateSourceTransformRules(sourceTransformRules);
      if (transformErr) errs.sourceTransformRules = transformErr;
    }
    if (step === 1) {
      const condErr = validateConditions(conditions);
      if (condErr) errs.conditions = condErr;
      const transformErr = validateSourceTransformRules(sourceTransformRules);
      if (transformErr) errs.sourceTransformRules = transformErr;
      if (!form.name.trim()) errs.name = 'Name is required';
      if (
        mode === 'create' &&
        form.targetObject !== OWNER_OBJECT &&
        !form.hsAssociationTypeId
      )
        errs.hsAssociationTypeId = 'Select an association type';
      if (operations && reason.trim().length < 10)
        errs.reason = 'Enter a reason of at least 10 characters';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = () => {
    if (validate()) setStep((s) => s + 1);
  };

  const handleSubmit = async () => {
    if (submitting.current) return;
    if (!validate()) return;
    submitting.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      if (mode === 'edit') {
        const input = {
          name: form.name.trim(),
          cardinality: form.cardinality,
          conditions,
          conditionLogic,
          sourceTransformRules:
            sourceTransformRules.length > 0 ? sourceTransformRules : [],
        };
        if (operations)
          await operations.updateRule(projectId, rule.id, input, reason.trim());
        else await associationsApi.updateRule(projectId, rule.id, input);
        toast.success('Association rule changes saved');
      } else {
        const selectedType = associationTypes.find(
          (t) => String(t.typeId) === String(form.hsAssociationTypeId),
        );
        const input = {
          name: form.name.trim(),
          sourceObject: form.sourceObject,
          sourceMatchField: form.sourceMatchField,
          destSourceObjectType: form.hsSourceObjectType,
          targetObject: form.targetObject,
          targetMatchField: form.targetMatchField,
          destTargetObjectType: form.hsTargetObjectType,
          assocTypeId:
            form.targetObject === OWNER_OBJECT
              ? 0
              : Number(form.hsAssociationTypeId),
          assocCategory: selectedType?.category ?? 'HUBSPOT_DEFINED',
          assocLabel: selectedType?.label ?? null,
          cardinality: form.cardinality,
          conditions: conditions.length > 0 ? conditions : undefined,
          conditionLogic,
          sourceTransformRules:
            sourceTransformRules.length > 0 ? sourceTransformRules : undefined,
        };
        if (operations)
          await operations.createRule(projectId, input, reason.trim());
        else await associationsApi.createRule(projectId, input);
        toast.success('Association rule created');
      }
      onSuccess();
      onClose();
    } catch (err) {
      const e = err as {
        response?: { data?: { message?: string | string[] } };
      };
      const serverMessage = e?.response?.data?.message;
      const message = Array.isArray(serverMessage)
        ? serverMessage.join(' ')
        : serverMessage ||
          (err instanceof Error ? err.message : undefined) ||
          (mode === 'edit' ? 'Failed to save rule' : 'Failed to create rule');
      setSubmitError(message);
      toast.error(message);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && !submitting.current && onClose()}
      title={mode === 'edit' ? 'Edit association rule' : 'New association rule'}
      size="lg"
      isDirty={isDirty}
      currentStep={step + 1}
      totalSteps={STEPS.length}
      stepLabels={STEPS}
      onStepClick={
        mode === 'edit' ? (nextStep) => setStep(nextStep - 1) : undefined
      }
      footer={(requestClose) => (
        <>
          <Button
            variant="outline"
            onClick={step === 0 ? requestClose : () => setStep((s) => s - 1)}
            disabled={saving}
          >
            {step === 0 ? 'Cancel' : 'Back'}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={handleNext} disabled={projectObjects.length === 0}>
              Next
            </Button>
          ) : (
            <Button
              onClick={handleSubmit}
              disabled={
                saving ||
                (mode === 'create' &&
                  form.targetObject !== OWNER_OBJECT &&
                  !form.hsAssociationTypeId)
              }
            >
              {saving && <Spinner />}
              {saving
                ? mode === 'edit'
                  ? 'Saving…'
                  : 'Creating…'
                : mode === 'edit'
                  ? 'Save changes'
                  : 'Create Rule'}
            </Button>
          )}
        </>
      )}
    >
      <div className="space-y-5">
        {submitError && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        )}
        {mode === 'create' && loadingObjects ? (
          <div className="text-muted-foreground flex items-center justify-center gap-2 py-10 text-sm">
            <Spinner /> Loading synced objects…
          </div>
        ) : mode === 'create' && projectObjects.length === 0 ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>
              No synced objects found. Run at least one sync job first —
              association rules require data to have been synced.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {step === 0 && (
              <div className="space-y-4">
                <div className="grid overflow-hidden rounded-3xl border lg:grid-cols-2 lg:divide-x">
                  <section className="p-4">
                    <div className="mb-4 flex items-center gap-2">
                      <h3 className="text-sm font-semibold">Source record</h3>
                      <HelpTooltip label="About source records">
                        The source carries the reference value used to find the
                        target record.
                      </HelpTooltip>
                    </div>

                    <FieldGroup className="gap-4">
                      <Field data-invalid={!!errors.sourceObject}>
                        <FieldLabel required>Source object</FieldLabel>
                        <Select
                          value={form.sourceObject}
                          disabled={mode === 'edit'}
                          onValueChange={(v) => {
                            const obj = projectObjects.find(
                              (o) => o.sourceObject === v,
                            );
                            setForm((f) => {
                              const targetConflicts = f.targetObject === v;
                              return {
                                ...f,
                                sourceObject: v,
                                hsSourceObjectType: obj?.hsObjectType ?? '',
                                sourceMatchField: '',
                                targetObject: targetConflicts
                                  ? ''
                                  : f.targetObject,
                                targetMatchField: targetConflicts
                                  ? ''
                                  : f.targetMatchField,
                                hsTargetObjectType: targetConflicts
                                  ? ''
                                  : f.hsTargetObjectType,
                                hsAssociationTypeId: '',
                                hsAssociationLabel: '',
                              };
                            });
                          }}
                        >
                          <SelectTrigger
                            className="w-full"
                            aria-invalid={!!errors.sourceObject}
                          >
                            <SelectValue placeholder="Select object…" />
                          </SelectTrigger>
                          <SelectContent>
                            {projectObjects.map((o) => (
                              <SelectItem
                                key={o.sourceObject}
                                value={o.sourceObject}
                              >
                                {o.sourceObject}{' '}
                                <ArrowRight className="inline size-3" />{' '}
                                {o.hsObjectType} (HubSpot)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {errors.sourceObject && (
                          <p className="text-destructive text-xs">
                            {errors.sourceObject}
                          </p>
                        )}
                      </Field>

                      {form.sourceObject && (
                        <Field data-invalid={!!errors.sourceMatchField}>
                          <FieldLabel required>
                            Source match field
                            <HelpTooltip label="About the source match field">
                              Provides the value used to look up the target.
                            </HelpTooltip>
                          </FieldLabel>
                          {loadingSourceFields ? (
                            <p className="text-muted-foreground text-xs">
                              Loading fields…
                            </p>
                          ) : sourceFieldsError ? (
                            <p className="text-destructive text-xs">
                              Could not load source fields.
                            </p>
                          ) : sourceFields.length > 0 ? (
                            <>
                              <Select
                                value={form.sourceMatchField}
                                disabled={mode === 'edit'}
                                onValueChange={(v) =>
                                  setForm((f) => ({
                                    ...f,
                                    sourceMatchField: v,
                                  }))
                                }
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="Select field…" />
                                </SelectTrigger>
                                <SelectContent>
                                  {sourceFields.map((f, index) => (
                                    <SelectItem key={f.field} value={f.field}>
                                      {sourceFieldOptionLabel(f, index)}
                                      {f.isArray ? ' [ ]' : ''}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {form.sourceMatchField &&
                                sourceFields.find(
                                  (f) => f.field === form.sourceMatchField,
                                )?.isArray && (
                                  <p className="text-primary text-xs">
                                    One association will be created for each
                                    value in this array.
                                  </p>
                                )}
                            </>
                          ) : (
                            <p className="text-muted-foreground text-xs">
                              No source fields available.
                            </p>
                          )}
                          {errors.sourceMatchField && (
                            <p className="text-destructive text-xs">
                              {errors.sourceMatchField}
                            </p>
                          )}
                        </Field>
                      )}
                    </FieldGroup>
                  </section>

                  <section className="border-t p-4 lg:border-t-0">
                    <div className="mb-4 flex items-center gap-2">
                      <h3 className="text-sm font-semibold">Target record</h3>
                      <HelpTooltip label="About target records">
                        The target is linked when its match field contains the
                        same value as the source.
                      </HelpTooltip>
                    </div>

                    <FieldGroup className="gap-4">
                      <Field data-invalid={!!errors.targetObject}>
                        <FieldLabel required>Target object</FieldLabel>
                        <Select
                          value={form.targetObject}
                          disabled={mode === 'edit'}
                          onValueChange={(v) => {
                            if (isRecordOwner(v)) {
                              setForm((f) => ({
                                ...f,
                                targetObject: OWNER_OBJECT,
                                hsTargetObjectType: 'owners',
                                targetMatchField: 'email',
                                hsAssociationTypeId: '',
                                hsAssociationCategory: 'OWNER_ASSIGNMENT',
                                hsAssociationLabel: 'Record Owner',
                                cardinality: 'one_to_one',
                              }));
                              return;
                            }
                            const obj = projectObjects.find(
                              (o) => o.sourceObject === v,
                            );
                            setForm((f) => ({
                              ...f,
                              targetObject: v,
                              hsTargetObjectType:
                                v === OWNER_OBJECT
                                  ? 'owners'
                                  : (obj?.hsObjectType ?? ''),
                              targetMatchField: '',
                              hsAssociationTypeId: '',
                              hsAssociationLabel: '',
                            }));
                          }}
                        >
                          <SelectTrigger
                            className="w-full"
                            aria-invalid={!!errors.targetObject}
                          >
                            <SelectValue placeholder="Select object…" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={OWNER_OBJECT}>
                              Record Owner (HubSpot)
                            </SelectItem>
                            {projectObjects
                              .filter(
                                (o) => o.sourceObject !== form.sourceObject,
                              )
                              .map((o) => (
                                <SelectItem
                                  key={o.sourceObject}
                                  value={o.sourceObject}
                                >
                                  {o.sourceObject}{' '}
                                  <ArrowRight className="inline size-3" />{' '}
                                  {o.hsObjectType} (HubSpot)
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        {errors.targetObject && (
                          <p className="text-destructive text-xs">
                            {errors.targetObject}
                          </p>
                        )}
                      </Field>

                      {form.targetObject && (
                        <Field data-invalid={!!errors.targetMatchField}>
                          <FieldLabel required>
                            Target match field
                            <HelpTooltip label="About the target match field">
                              Must equal the selected source match field value.
                            </HelpTooltip>
                          </FieldLabel>
                          {loadingTargetFields ? (
                            <p className="text-muted-foreground text-xs">
                              Loading fields…
                            </p>
                          ) : targetFieldsError ? (
                            <p className="text-destructive text-xs">
                              Could not load target fields.
                            </p>
                          ) : targetFields.length > 0 ? (
                            <Select
                              value={form.targetMatchField}
                              disabled={mode === 'edit'}
                              onValueChange={(v) =>
                                setForm((f) => ({
                                  ...f,
                                  targetMatchField: v,
                                }))
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Select field…" />
                              </SelectTrigger>
                              <SelectContent>
                                {targetFields.map((f) => (
                                  <SelectItem key={f.field} value={f.field}>
                                    {f.label || f.field}
                                    {f.isArray ? ' [ ]' : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <p className="text-muted-foreground text-xs">
                              No target fields available.
                            </p>
                          )}
                          {errors.targetMatchField && (
                            <p className="text-destructive text-xs">
                              {errors.targetMatchField}
                            </p>
                          )}
                        </Field>
                      )}
                    </FieldGroup>
                  </section>
                </div>

                {form.sourceObject && form.sourceMatchField && (
                  <>
                    <AssociationSourceTransformEditor
                      projectId={projectId}
                      sourceObject={form.sourceObject}
                      sourceMatchField={form.sourceMatchField}
                      rules={sourceTransformRules}
                      onChange={setSourceTransformRules}
                      getFieldValueSamples={
                        operations
                          ? operations.getFieldValueSamples
                          : associationsApi.getFieldValueSamples
                      }
                    />
                    {errors.sourceTransformRules && (
                      <p className="text-destructive text-xs" role="alert">
                        {errors.sourceTransformRules}
                      </p>
                    )}
                  </>
                )}

                {form.sourceObject &&
                  form.targetObject &&
                  form.sourceMatchField &&
                  form.targetMatchField && (
                    <div className="border-primary/25 bg-primary/5 flex flex-wrap items-center justify-center gap-2 rounded-3xl border px-3 py-2 font-mono text-xs">
                      <span className="text-primary">
                        {form.sourceObject}.
                        <strong>{form.sourceMatchField}</strong>
                      </span>
                      <span className="text-muted-foreground">matches</span>
                      <span className="text-primary">
                        {targetObjectLabel(form.targetObject)}.
                        <strong>{form.targetMatchField}</strong>
                      </span>
                    </div>
                  )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <div className="grid overflow-hidden rounded-3xl border lg:grid-cols-2 lg:divide-x">
                  <section className="p-4">
                    <div className="mb-4 flex items-center gap-2">
                      <h3 className="text-sm font-semibold">Rule settings</h3>
                    </div>
                    <FieldGroup className="gap-4">
                      <Field data-invalid={!!errors.name}>
                        <FieldLabel htmlFor="rule-name" required>
                          Rule name
                        </FieldLabel>
                        <Input
                          id="rule-name"
                          value={form.name}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              name: e.target.value,
                            }))
                          }
                          placeholder={`${form.sourceObject} ↔ ${targetObjectLabel(form.targetObject)}`}
                        />
                        {errors.name && (
                          <p className="text-destructive text-xs">
                            {errors.name}
                          </p>
                        )}
                      </Field>

                      {form.targetObject !== OWNER_OBJECT && (
                        <Field>
                          <FieldLabel>
                            Cardinality
                            <HelpTooltip label="About association cardinality">
                              Controls whether one or many records may be linked
                              on each side.
                            </HelpTooltip>
                          </FieldLabel>
                          <Select
                            value={form.cardinality}
                            disabled={form.targetObject === OWNER_OBJECT}
                            onValueChange={(v) =>
                              setForm((f) => ({ ...f, cardinality: v }))
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="one_to_one">
                                One-to-One
                              </SelectItem>
                              <SelectItem value="one_to_many">
                                One-to-Many
                              </SelectItem>
                              <SelectItem value="many_to_many">
                                Many-to-Many
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                      )}

                      <div className="bg-muted/30 flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 font-mono text-xs">
                        <span>
                          {form.sourceObject}.{form.sourceMatchField}
                          {sourceTransformRules.some(
                            (r) => r.enabled !== false,
                          ) && (
                            <span className="text-primary ml-1 font-sans font-medium">
                              (transformed)
                            </span>
                          )}
                        </span>
                        <ArrowLeftRight className="text-muted-foreground size-3.5" />
                        <span>
                          {targetObjectLabel(form.targetObject)}.
                          {form.targetMatchField}
                        </span>
                      </div>
                    </FieldGroup>
                  </section>

                  {form.targetObject !== OWNER_OBJECT && (
                    <section className="border-t p-4 lg:border-t-0">
                      <div className="mb-4 flex items-center gap-2">
                        <h3 className="text-sm font-semibold">
                          HubSpot association type
                        </h3>
                        <HelpTooltip label="About HubSpot association types">
                          The relationship label HubSpot applies to this link.
                        </HelpTooltip>
                      </div>
                      {mode === 'edit' ? (
                        <Field>
                          <FieldLabel>Association type</FieldLabel>
                          <div className="bg-muted/30 rounded-2xl px-3 py-2 text-sm">
                            <div className="font-medium">
                              {form.hsAssociationLabel ||
                                (form.hsAssociationTypeId
                                  ? `Type ${form.hsAssociationTypeId}`
                                  : 'Configured in HubSpot')}
                            </div>
                            <div className="text-muted-foreground mt-0.5 text-xs">
                              {form.hsAssociationCategory}
                              {form.hsAssociationTypeId
                                ? ` · ID ${form.hsAssociationTypeId}`
                                : ''}
                            </div>
                          </div>
                        </Field>
                      ) : loadingTypes ? (
                        <div className="text-muted-foreground flex items-center gap-2 py-6 text-sm">
                          <Spinner /> Loading association types from HubSpot…
                        </div>
                      ) : associationTypes.length === 0 ? (
                        <Alert variant="destructive">
                          <AlertCircle />
                          <AlertDescription>
                            No association types found for{' '}
                            <strong className="inline-flex items-center gap-1">
                              {form.hsSourceObjectType}{' '}
                              <ArrowRight className="size-3" />{' '}
                              {form.hsTargetObjectType}
                            </strong>
                            . This association type may need to be defined in
                            HubSpot first.
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Field data-invalid={!!errors.hsAssociationTypeId}>
                          <FieldLabel required>Association type</FieldLabel>
                          <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                            {associationTypes.map((t) => {
                              const isSelected =
                                String(form.hsAssociationTypeId) ===
                                String(t.typeId);
                              return (
                                <button
                                  key={t.typeId}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() =>
                                    setForm((f) => ({
                                      ...f,
                                      hsAssociationTypeId: String(t.typeId),
                                      hsAssociationCategory: t.category,
                                      hsAssociationLabel: t.label,
                                    }))
                                  }
                                  className={cn(
                                    'w-full rounded-2xl border px-3 py-2 text-left text-sm transition-colors',
                                    isSelected
                                      ? 'border-primary bg-primary/5 text-primary'
                                      : 'bg-muted/30 text-muted-foreground hover:bg-muted',
                                  )}
                                >
                                  <div className="font-medium">{t.label}</div>
                                  <div className="mt-0.5 text-xs opacity-60">
                                    {t.category} · ID {t.typeId}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                          {errors.hsAssociationTypeId && (
                            <p className="text-destructive text-xs">
                              {errors.hsAssociationTypeId}
                            </p>
                          )}
                        </Field>
                      )}
                    </section>
                  )}
                </div>

                <AssociationSourceTransformEditor
                  projectId={projectId}
                  sourceObject={form.sourceObject}
                  sourceMatchField={form.sourceMatchField}
                  rules={sourceTransformRules}
                  onChange={setSourceTransformRules}
                  getFieldValueSamples={
                    operations
                      ? operations.getFieldValueSamples
                      : associationsApi.getFieldValueSamples
                  }
                />
                {errors.sourceTransformRules && (
                  <p className="text-destructive text-xs" role="alert">
                    {errors.sourceTransformRules}
                  </p>
                )}

                <AssociationConditionsEditor
                  fields={sourceFields}
                  conditions={conditions}
                  conditionLogic={conditionLogic}
                  onChange={(next, logic) => {
                    setConditions(next);
                    setConditionLogic(logic);
                  }}
                />
                {operations && (
                  <Field data-invalid={!!errors.reason}>
                    <FieldLabel htmlFor="association-operator-reason" required>
                      Operator reason
                    </FieldLabel>
                    <Textarea
                      id="association-operator-reason"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      rows={2}
                      minLength={10}
                      maxLength={500}
                      placeholder="Why is this rule being changed for the organisation?"
                    />
                    {errors.reason && (
                      <p className="text-destructive text-xs" role="alert">
                        {errors.reason}
                      </p>
                    )}
                  </Field>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </FormDialog>
  );
}
