import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  findUnmappedEnumDetails,
  getWorkspaceDirtyState,
  mergeDefaultConfiguration,
  parseRequiredEmptyPolicyError,
  showRequiredEmptyPolicyToast,
  supportsCrossObjectProperties,
} from './FieldMappingTab';

import type { ConsolidatedMapping } from '@/features/jobs/hooks';

afterEach(() => vi.restoreAllMocks());

const mapping = (
  sourceField: string,
  destField: string,
  extra: Partial<ConsolidatedMapping> = {},
) =>
  ({
    sourceField,
    destField,
    ...extra,
  }) as ConsolidatedMapping;

describe('mergeDefaultConfiguration', () => {
  it('keeps mapping-tab changes while restoring the saved default configuration', () => {
    const structure = [
      mapping('email', 'email', {
        matchDestKey: 'email',
        destOnEmpty: { email: 'skip_record' },
      }),
    ];
    const saved = [
      mapping('email', 'email', {
        destOnEmpty: { email: 'default' },
        destDefaults: { email: 'unknown@example.com' },
      }),
    ];

    expect(mergeDefaultConfiguration(structure, saved)).toEqual([
      mapping('email', 'email', {
        matchDestKey: 'email',
        destOnEmpty: { email: 'default' },
        destDefaults: { email: 'unknown@example.com' },
      }),
    ]);
  });

  it('keeps saved mapping structure while applying defaults and constant rows', () => {
    const savedStructure = [
      mapping('name', 'dealname', {
        matchDestKey: 'dealname',
        destRules: { dealname: [{ type: 'trim' }] },
      }),
    ];
    const defaultDraft = [
      mapping('name', 'dealname', {
        destOnEmpty: { dealname: 'default' },
        destDefaults: { dealname: 'Untitled deal' },
      }),
      mapping('', 'pipeline', {
        destOnEmpty: { pipeline: 'default' },
        destDefaults: { pipeline: 'default' },
      }),
    ];

    expect(mergeDefaultConfiguration(savedStructure, defaultDraft)).toEqual([
      mapping('name', 'dealname', {
        matchDestKey: 'dealname',
        destRules: { dealname: [{ type: 'trim' }] },
        destOnEmpty: { dealname: 'default' },
        destDefaults: { dealname: 'Untitled deal' },
      }),
      mapping('', 'pipeline', {
        destOnEmpty: { pipeline: 'default' },
        destDefaults: { pipeline: 'default' },
      }),
    ]);
  });
});

describe('required ServiceTitan empty-value policy save error', () => {
  it('keeps field keys and labels from the API error', () => {
    expect(
      parseRequiredEmptyPolicyError({
        code: 'ST_REQUIRED_EMPTY_POLICY',
        side: 'source',
        fields: [{ field: 'address.city', label: 'Address › City' }],
      }),
    ).toEqual({
      side: 'source',
      fields: [{ field: 'address.city', label: 'Address › City' }],
    });
    expect(
      parseRequiredEmptyPolicyError({ message: 'Other error' }),
    ).toBeNull();
  });

  it('offers a direct action for the first mapped field on the reverse leg', () => {
    const error = vi.spyOn(toast, 'error').mockImplementation(() => 'toast-id');
    const onReview = vi.fn();
    const onOpenField = vi.fn();
    showRequiredEmptyPolicyToast(
      {
        side: 'source',
        fields: [
          { field: 'name', label: 'Name' },
          { field: 'address.city', label: 'Address › City' },
        ],
      },
      [
        { sourceField: 'name', destField: '' },
        { sourceField: 'address.city', destField: 'city' },
      ],
      onReview,
      onOpenField,
    );
    expect(error).toHaveBeenCalledWith(
      'Required ServiceTitan fields need an empty-value policy.',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Set policy' }),
      }),
    );
    const options = error.mock.calls[0][1];
    expect(options?.description).toBeTruthy();
    const action = options?.action;
    expect(action).toEqual(expect.objectContaining({ label: 'Set policy' }));
    if (action && typeof action === 'object' && 'onClick' in action) {
      action.onClick(undefined as never);
    }
    expect(onReview).toHaveBeenCalledOnce();
    expect(onOpenField).toHaveBeenCalledWith('city', 'source', false);
    error.mockRestore();
  });

  it('opens a constant mapping when it is the only affected field', () => {
    const error = vi.spyOn(toast, 'error').mockImplementation(() => 'toast-id');
    const onOpenField = vi.fn();
    showRequiredEmptyPolicyToast(
      {
        side: 'source',
        fields: [{ field: 'name', label: 'Name' }],
      },
      [{ sourceField: 'name', destField: '' }],
      vi.fn(),
      onOpenField,
    );
    const action = error.mock.calls[0][1]?.action;
    if (action && typeof action === 'object' && 'onClick' in action) {
      action.onClick(undefined as never);
    }
    expect(onOpenField).toHaveBeenCalledWith('name', 'source', true);
    error.mockRestore();
  });
});

describe('getWorkspaceDirtyState', () => {
  it('keeps each workspace save bar isolated while retaining the global warning', () => {
    const dirtyStates = {
      mappingDirty: false,
      defaultsDirty: true,
      conditionsDirty: false,
    };

    expect(getWorkspaceDirtyState('field-mapping', dirtyStates)).toEqual({
      anyDirty: true,
      activeDirty: false,
    });
    expect(getWorkspaceDirtyState('default-mapping', dirtyStates)).toEqual({
      anyDirty: true,
      activeDirty: true,
    });
    expect(getWorkspaceDirtyState('skip-record', dirtyStates)).toEqual({
      anyDirty: true,
      activeDirty: false,
    });
  });

  it('uses the Skip Records draft independently of mapping and defaults', () => {
    expect(
      getWorkspaceDirtyState('skip-record', {
        mappingDirty: true,
        defaultsDirty: true,
        conditionsDirty: false,
      }),
    ).toEqual({ anyDirty: true, activeDirty: false });

    expect(
      getWorkspaceDirtyState('skip-record', {
        mappingDirty: false,
        defaultsDirty: false,
        conditionsDirty: true,
      }),
    ).toEqual({ anyDirty: true, activeDirty: true });
  });
});

describe('cross-object tab availability', () => {
  it('includes Texada with the existing source integrations', () => {
    expect(
      ['servicetitan', 'dataforma', 'texada'].every(
        supportsCrossObjectProperties,
      ),
    ).toBe(true);
    expect(supportsCrossObjectProperties('hubspot')).toBe(false);
  });
});

describe('findUnmappedEnumDetails', () => {
  const sourceFields = [{ key: 'type', label: 'Type', type: 'string' }];
  const destFields = [{ key: 'type', label: 'Type', type: 'enumeration' }];

  it('clears the unmapped dropdown requirement when value_map passThrough is enabled', () => {
    expect(
      findUnmappedEnumDetails(
        [
          mapping('type', 'type', {
            destRules: {
              type: [
                {
                  type: 'value_map',
                  enabled: true,
                  map: {},
                  fallback: '',
                  passThrough: true,
                },
              ],
            },
          }),
        ],
        sourceFields,
        destFields,
      ),
    ).toEqual([]);
  });

  it('still flags enum pairs with no passThrough and no explicit pairs or with disabled rules', () => {
    expect(
      findUnmappedEnumDetails(
        [
          mapping('type', 'type', {
            destRules: {
              type: [{ type: 'value_map', enabled: true, map: {}, fallback: '' }],
            },
          }),
        ],
        sourceFields,
        destFields,
      ),
    ).toEqual([{ destKey: 'type', destLabel: 'Type', sourceLabel: 'Type' }]);

    expect(
      findUnmappedEnumDetails(
        [
          mapping('type', 'type', {
            destRules: {
              type: [
                {
                  type: 'value_map',
                  enabled: false,
                  map: {},
                  passThrough: true,
                },
              ],
            },
          }),
        ],
        sourceFields,
        destFields,
      ),
    ).toEqual([{ destKey: 'type', destLabel: 'Type', sourceLabel: 'Type' }]);
  });
});
