import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import FieldMappingCanvas, {
  type FieldDef,
  type MappingRow,
} from './FieldMappingCanvas';

import { TooltipProvider } from '@/components/ui/tooltip';

vi.mock('@/queries/useEntitlements', () => ({
  useEntitlements: () => ({
    plan: { planAccessSource: 'stripe_subscription' },
    transformRules: true,
    canUseTransforms: true,
    fieldMappingAtLeast: () => true,
    hasFeature: () => true,
  }),
}));

afterEach(cleanup);

const sourceFields: FieldDef[] = [
  { key: 'email', label: 'Email', type: 'string' },
  { key: 'phone', label: 'Phone', type: 'string' },
  { key: 'status', label: 'Status', type: 'string' },
  { key: 'city', label: 'City', type: 'string' },
];

const destFields: FieldDef[] = [
  { key: 'hs_email', label: 'Contact Email', type: 'string' },
  { key: 'hs_phone', label: 'Phone Number', type: 'string' },
  { key: 'hs_status', label: 'Lead Status', type: 'string' },
  { key: 'hs_city', label: 'City', type: 'string' },
];

const mappings: MappingRow[] = [
  {
    sourceField: 'email',
    destField: 'hs_email',
    matchDestKey: 'hs_email',
    destRules: { hs_email: [{ type: 'trim', enabled: true }] },
  },
  {
    sourceField: 'phone',
    destField: 'hs_phone',
  },
  {
    sourceField: 'status',
    destField: 'hs_status',
  },
  {
    sourceField: 'city',
    destField: 'hs_city',
  },
];

describe('FieldMappingCanvas job-filter indicators', () => {
  it('shows indicators on every active source condition and destination guard field, ignores disabled ones, and opens Job-Level Skip Conditions modal', () => {
    const onOpenJobFilters = vi.fn();
    render(
      <TooltipProvider>
        <FieldMappingCanvas
          sourceFields={sourceFields}
          destFields={destFields}
          mappings={mappings}
          onMappingsChange={vi.fn()}
          onOpenJobFilters={onOpenJobFilters}
          excludeConditions={[
            { field: 'email', operator: 'is_empty', enabled: true },
            { field: 'status', operator: 'is_empty', enabled: false },
          ]}
          destinationSkipConditions={[
            {
              sourceField: 'phone',
              operator: 'different_from_destination',
              destinationField: 'hs_phone',
              enabled: true,
            },
            {
              sourceField: 'city',
              operator: 'different_from_destination',
              destinationField: 'hs_city',
              enabled: false,
            },
          ]}
        />
      </TooltipProvider>,
    );

    // Active indicators: Email (source condition), Phone (dest guard source), Phone Number (dest guard destination)
    const emailIndicator = screen.getByRole('button', {
      name: 'Open job skip conditions for Email',
    });
    const phoneIndicator = screen.getByRole('button', {
      name: 'Open job skip conditions for Phone',
    });
    const phoneNumberIndicator = screen.getByRole('button', {
      name: 'Open job skip conditions for Phone Number',
    });

    expect(emailIndicator).toBeInTheDocument();
    expect(phoneIndicator).toBeInTheDocument();
    expect(phoneNumberIndicator).toBeInTheDocument();

    // Unrelated or destination field of source-only condition must NOT have indicator
    expect(
      screen.queryByRole('button', {
        name: 'Open job skip conditions for Contact Email',
      }),
    ).not.toBeInTheDocument();
    // Disabled source and destination conditions must NOT have indicators
    expect(
      screen.queryByRole('button', {
        name: 'Open job skip conditions for Status',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: 'Open job skip conditions for City',
      }),
    ).not.toBeInTheDocument();

    // Clicking job-filter indicator opens the Job-Level modal, NOT Transformation Rules sidebar
    fireEvent.click(phoneNumberIndicator);
    expect(onOpenJobFilters).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Clicking the transformation Rule badge still opens the FieldSettingsDrawer sidebar
    fireEvent.click(screen.getByTitle('View and edit transform rules'));
    expect(
      screen.getByRole('heading', { name: 'Applied rules' }),
    ).toBeInTheDocument();
  });
});
