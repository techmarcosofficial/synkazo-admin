import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import JobGeneralCard from './JobGeneralCard';

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({ hasPermission: () => true }),
}));

afterEach(() => cleanup());

const baseJob = {
  id: 'job-1',
  name: 'Customers -> Companies',
  sourceObject: 'customers',
  destObject: 'companies',
  lastSyncedAt: '2026-12-04T10:45:00.000Z',
  dataformaCustomerIdCursor: 6200,
};

describe('JobGeneralCard', () => {
  it('shows non-editable Latest Synced Customer ID for Dataforma customers', () => {
    render(
      <JobGeneralCard
        projectId="project-1"
        sourcePlatformId="dataforma"
        job={baseJob}
        onUpdated={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('Last Synced Date')).toHaveAttribute(
      'readonly',
    );
    const watermark = screen.getByLabelText(/Latest Synced Customer ID/i, {
      selector: 'input',
    });
    expect(watermark).toHaveAttribute('readonly');
    expect(watermark).toHaveValue('6200');
  });

  it('shows "Not synced yet" when Dataforma customer cursor is null', () => {
    render(
      <JobGeneralCard
        projectId="project-1"
        sourcePlatformId="dataforma"
        job={{ ...baseJob, dataformaCustomerIdCursor: null }}
        onUpdated={vi.fn()}
      />,
    );

    expect(
      screen.getByLabelText(/Latest Synced Customer ID/i, { selector: 'input' }),
    ).toHaveValue('Not synced yet');
  });

  it('does not show Latest Synced Customer ID for non-Dataforma or non-customer jobs', () => {
    const { rerender } = render(
      <JobGeneralCard
        projectId="project-1"
        sourcePlatformId="servicetitan"
        job={baseJob}
        onUpdated={vi.fn()}
      />,
    );

    expect(
      screen.queryByLabelText(/Latest Synced Customer ID/i),
    ).not.toBeInTheDocument();

    rerender(
      <JobGeneralCard
        projectId="project-1"
        sourcePlatformId="dataforma"
        job={{ ...baseJob, sourceObject: 'ar-invoices', destObject: 'invoices' }}
        onUpdated={vi.fn()}
      />,
    );

    expect(
      screen.queryByLabelText(/Latest Synced Customer ID/i),
    ).not.toBeInTheDocument();
  });
});
