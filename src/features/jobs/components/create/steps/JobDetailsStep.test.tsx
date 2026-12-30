import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '@/components/ui/tooltip';
import SyncDirectionFields from '@/features/jobs/components/SyncDirectionFields';
import JobDetailsStep from './JobDetailsStep';

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    hasRole: () => true,
    user: { id: 'u1', email: 'test@example.com' },
  }),
}));

vi.mock('@/queries/useConnections', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/queries/useConnections')>()),
  useTwoWayCapabilitiesQuery: () => ({ data: undefined }),
}));

vi.mock('@/queries/useEntitlements', () => ({
  useEntitlements: () => ({
    data: { plan: 'growth', isCustomAllowed: true },
    isLoading: false,
  }),
}));

describe('JobDetailsStep Recipes', () => {
  afterEach(cleanup);

  const defaultProps = {
    config: {
      sourcePlatform: 'servicetitan',
      destPlatform: 'hubspot',
      sourceObject: '',
      destObject: '',
      name: '',
      syncDirection: 'one_way',
      sourceOfTruth: 'source',
      deleteHandling: 'ignore',
      syncFromMode: '' as const,
      syncFromDate: '',
      hubspotWebhookEnabled: false,
      syncTrigger: 'manual',
      idMappingSourceField: '',
      idMappingDestField: '',
    },
    setConfig: vi.fn(),
    errors: {},
    setErrors: vi.fn(),
    availablePlatforms: [
      { platformId: 'servicetitan', label: 'ServiceTitan' },
      { platformId: 'hubspot', label: 'HubSpot' },
    ],
    objectsByPlatform: {
      servicetitan: [
        { id: 'customers', label: 'Customers' },
        { id: 'jobs', label: 'Jobs' },
        { id: 'invoices', label: 'Invoices' },
      ],
      hubspot: [
        { id: 'contacts', label: 'Contacts' },
        { id: 'companies', label: 'Companies' },
        { id: 'deals', label: 'Deals' },
      ],
    },
    projectId: 'proj-1',
  };

  it('renders only two recommended recipes at a time with info tips and badges', () => {
    render(
      <TooltipProvider>
        <JobDetailsStep {...defaultProps} />
      </TooltipProvider>,
    );

    expect(screen.getByText('Recommended Sync Recipes (1-Click)')).toBeInTheDocument();
    // Only first 2 suggestions should be visible
    expect(screen.getByText('Customers → Contacts')).toBeInTheDocument();
    expect(screen.getByText('Customers → Companies')).toBeInTheDocument();
    // Descriptions moved behind an InfoTip; they stay in the DOM as the row's
    // screen-reader copy rather than as a visible line.
    expect(
      screen.getByText(/Sync homeowner and commercial client profiles/i),
    ).toHaveClass('sr-only');
    expect(
      screen.getByText(/Sync commercial accounts and business clients/i),
    ).toHaveClass('sr-only');

    // 3rd and 4th should NOT be shown yet
    expect(screen.queryByText('Jobs → Deals')).not.toBeInTheDocument();
    expect(screen.queryByText('Invoices → Deals')).not.toBeInTheDocument();
  });

  it('auto-fills config when clicking a recipe', () => {
    const setConfig = vi.fn();
    render(
      <TooltipProvider>
        <JobDetailsStep {...defaultProps} setConfig={setConfig} />
      </TooltipProvider>,
    );

    const customerContactBtn = screen.getByText('Customers → Contacts').closest('button');
    expect(customerContactBtn).toBeInTheDocument();
    fireEvent.click(customerContactBtn!);

    expect(setConfig).toHaveBeenCalled();
  });

  it('filters out recipe combinations that have already been created and reveals next available suggestions', () => {
    render(
      <TooltipProvider>
        <JobDetailsStep
          {...defaultProps}
          existingJobs={[
            { sourceObject: 'customers', destObject: 'contacts' },
          ]}
        />
      </TooltipProvider>,
    );

    // Created combination should NOT be shown
    expect(screen.queryByText('Customers → Contacts')).not.toBeInTheDocument();

    // Next 2 available suggestions should now be shown
    expect(screen.getByText('Customers → Companies')).toBeInTheDocument();
    expect(screen.getByText('Jobs → Deals')).toBeInTheDocument();
    expect(screen.queryByText('Invoices → Deals')).not.toBeInTheDocument();
  });

  it('shows an accessible InfoTip next to "Records to sync" in compact modal mode without nesting interactive elements', async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <JobDetailsStep {...defaultProps} compact />
      </TooltipProvider>,
    );

    const labelText = screen.getByText('Records to sync');
    const infoButton = screen.getByRole('button', {
      name: 'About Records to sync',
    });
    expect(labelText.closest('label')).not.toContainElement(infoButton);

    await user.hover(infoButton);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip).toHaveTextContent(/scheduled sync runs/i);
    expect(tooltip).toHaveTextContent(/New Records:/i);
    expect(tooltip).toHaveTextContent(/Updated Records:/i);
    expect(tooltip).toHaveTextContent(/New & Updated:/i);
    expect(tooltip).toHaveTextContent(/Sync All/i);
  });

  it('preserves non-compact Job Behavior descriptions and readOnly display on SyncDirectionFields', () => {
    const sharedProps = {
      syncDirection: 'one_way',
      sourceOfTruth: 'source',
      deleteHandling: 'ignore',
      hubspotWebhookEnabled: false,
      syncTrigger: 'both',
      sourcePlatform: 'servicetitan',
      destPlatform: 'hubspot',
      availablePlatforms: defaultProps.availablePlatforms,
      sourceConnection: undefined,
      destConnection: undefined,
      projectId: 'proj-1',
      onSyncDirectionChange: vi.fn(),
      onSourceOfTruthChange: vi.fn(),
      onDeleteHandlingChange: vi.fn(),
      onHubspotWebhookEnabledChange: vi.fn(),
      onSyncTriggerChange: vi.fn(),
    };

    const { rerender } = render(
      <TooltipProvider>
        <SyncDirectionFields {...sharedProps} />
      </TooltipProvider>,
    );

    expect(screen.getByText('Job Behavior')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'About Records to sync' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Only records created after the job starts'),
    ).toBeInTheDocument();

    rerender(
      <TooltipProvider>
        <SyncDirectionFields {...sharedProps} readOnly />
      </TooltipProvider>,
    );
    expect(screen.getByText('New & Updated')).toBeInTheDocument();
  });

  it('uses Flow terminology and hides swap control for One-way sync while keeping it for Two-way sync', () => {
    const { rerender } = render(
      <TooltipProvider>
        <JobDetailsStep {...defaultProps} />
      </TooltipProvider>,
    );

    expect(screen.getByText('Flow details')).toBeInTheDocument();
    expect(screen.getByLabelText(/Flow Name/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Swap source and destination/i }),
    ).not.toBeInTheDocument();

    rerender(
      <TooltipProvider>
        <JobDetailsStep
          {...defaultProps}
          config={{ ...defaultProps.config, syncDirection: 'two_way' }}
        />
      </TooltipProvider>,
    );
    expect(
      screen.getByRole('button', { name: /Swap source and destination/i }),
    ).toBeInTheDocument();
  });
});
