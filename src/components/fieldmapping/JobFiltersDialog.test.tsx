import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FieldDef } from './FieldMappingCanvas';
import JobFiltersDialog from './JobFiltersDialog';

describe('JobFiltersDialog', () => {
  afterEach(cleanup);

  const mockSourceFields: FieldDef[] = [
    { key: 'email', label: 'Email', type: 'string' },
    { key: 'status', label: 'Status', type: 'string' },
  ];

  const mockDestinationFields: FieldDef[] = [
    { key: 'lead_id', label: 'Lead ID', type: 'string' },
    { key: 'customer_email', label: 'Customer Email', type: 'string' },
  ];

  it('renders skip-condition terminology with no visible filter wording and no Preview matches button', () => {
    render(
      <JobFiltersDialog
        open={true}
        onOpenChange={vi.fn()}
        sourceFields={mockSourceFields}
        destinationFields={mockDestinationFields}
        sourceConditions={[]}
        sourceConditionLogic="AND"
        destinationConditions={[]}
        onSourceChange={vi.fn()}
        onDestinationChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Job-Level Skip Conditions')).toBeInTheDocument();
    expect(
      screen.getByText(/Skip matching records during sync/i),
    ).toBeInTheDocument();
    expect(screen.getByText('No Skip Rules Configured')).toBeInTheDocument();
    expect(screen.getByText('All Rules (0)')).toBeInTheDocument();
    expect(screen.getByText('Source Conditions')).toBeInTheDocument();
    expect(screen.getByText('Destination Guards')).toBeInTheDocument();
    expect(
      screen.getByText('All records will sync without skipping.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Preview matches/i }),
    ).not.toBeInTheDocument();

    const dialogText = screen.getByRole('dialog').textContent ?? '';
    expect(dialogText).not.toMatch(/\bfilters?(?:ing)?\b/i);
  });

  it('allows switching between tabs and preserving Match All / Match Any with no filter wording', () => {
    const onSourceChange = vi.fn();
    render(
      <JobFiltersDialog
        open={true}
        onOpenChange={vi.fn()}
        sourceFields={mockSourceFields}
        destinationFields={mockDestinationFields}
        sourceConditions={[
          { field: 'status', operator: 'equals', value: 'inactive' },
        ]}
        sourceConditionLogic="AND"
        destinationConditions={[
          {
            sourceField: 'email',
            operator: 'different_from_destination',
            destinationField: 'customer_email',
          },
        ]}
        onSourceChange={onSourceChange}
        onDestinationChange={vi.fn()}
      />,
    );

    expect(screen.getByText('2 Active Skip Rules')).toBeInTheDocument();
    expect(screen.getByText('2 skip rules configured.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Preview matches/i }),
    ).not.toBeInTheDocument();

    const dialogText = screen.getByRole('dialog').textContent ?? '';
    expect(dialogText).not.toMatch(/\bfilters?(?:ing)?\b/i);

    // Initial state: Both are visible under 'All Rules'
    expect(screen.getByText('Source conditions')).toBeInTheDocument();
    expect(screen.getByText('Destination conditions')).toBeInTheDocument();

    // Match All -> Match Any still works
    fireEvent.click(screen.getByRole('button', { name: 'Match Any' }));
    expect(onSourceChange).toHaveBeenCalledWith(expect.any(Array), 'OR');

    // Click 'Source Conditions'
    fireEvent.click(screen.getByRole('button', { name: /Source Conditions/i }));
    expect(screen.getByText('Source conditions')).toBeInTheDocument();
    expect(
      screen.queryByText('Destination conditions'),
    ).not.toBeInTheDocument();

    // Click 'Destination Guards'
    fireEvent.click(
      screen.getByRole('button', { name: /Destination Guards/i }),
    );
    expect(screen.queryByText('Source conditions')).not.toBeInTheDocument();
    expect(screen.getByText('Destination conditions')).toBeInTheDocument();
  });

  it('displays validation error and disables Done button when error is passed', () => {
    render(
      <JobFiltersDialog
        open={true}
        onOpenChange={vi.fn()}
        sourceFields={mockSourceFields}
        destinationFields={mockDestinationFields}
        sourceConditions={[{ field: '', operator: 'equals', value: 'test' }]}
        sourceConditionLogic="AND"
        destinationConditions={[]}
        onSourceChange={vi.fn()}
        onDestinationChange={vi.fn()}
        error="Source skip condition 1 is missing a field."
      />,
    );

    expect(
      screen.getByText('Source skip condition 1 is missing a field.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Incomplete Rule')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
  });

  it('displays inline error indicator directly on invalid condition row', () => {
    render(
      <JobFiltersDialog
        open={true}
        onOpenChange={vi.fn()}
        sourceFields={mockSourceFields}
        destinationFields={mockDestinationFields}
        sourceConditions={[{ field: '', operator: 'equals', value: '' }]}
        sourceConditionLogic="AND"
        destinationConditions={[]}
        onSourceChange={vi.fn()}
        onDestinationChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Please select a field')).toBeInTheDocument();
    expect(screen.getByText('Comparison value required')).toBeInTheDocument();
  });
});
