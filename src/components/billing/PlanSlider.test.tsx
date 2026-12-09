import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PlanSlider from './PlanSlider';
import type { ApiPlan } from '@/types/billing';

const snakeCasePlans: ApiPlan[] = [
  {
    id: 'plan-basic',
    name: 'Basic',
    description: 'Basic plan',
    sortOrder: 1,
    prices: [
      {
        id: 'pr-basic-mo',
        amount: 1100,
        billingInterval: 'month',
        currency: 'usd',
        discountPercent: null,
      },
    ],
    features: {
      max_records_monthly: '1000',
      max_projects: '2',
      max_jobs: '5',
      max_team_members: '3',
    },
  },
  {
    id: 'plan-pro',
    name: 'Pro',
    description: 'Pro plan',
    sortOrder: 2,
    prices: [
      {
        id: 'pr-pro-mo',
        amount: 1900,
        billingInterval: 'month',
        currency: 'usd',
        discountPercent: null,
      },
    ],
    features: {
      max_records_monthly: '50000',
      max_projects: '-1',
      max_jobs: '25',
      max_team_members: '-1',
    },
  },
];

describe('PlanSlider', () => {
  afterEach(() => {
    cleanup();
  });

  it('displays distinct dynamic stats from snake_case plan features on cards and handles -1 as Unlimited', () => {
    render(
      <PlanSlider
        title="Upgrade Plan"
        plans={snakeCasePlans}
        currentPlanId="plan-enterprise"
        currentPlanName="Enterprise"
        isOpen={true}
        onClose={vi.fn()}
        onSelectPlan={vi.fn()}
      />,
    );

    expect(screen.getByText('1,000 recs • 2 projs')).toBeInTheDocument();
    expect(screen.getByText('50,000 recs • Unlimited projs')).toBeInTheDocument();
  });

  it('renders Monthly Records, Projects, Sync Jobs, and Team Members dynamically in the preview modal', () => {
    render(
      <PlanSlider
        title="Upgrade Plan"
        plans={snakeCasePlans}
        currentPlanId="plan-enterprise"
        currentPlanName="Enterprise"
        isOpen={true}
        onClose={vi.fn()}
        onSelectPlan={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /view full basic details/i }));

    expect(screen.getByText('Basic Plan Details')).toBeInTheDocument();
    expect(screen.getByText('1,000')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /view full pro details/i }));

    expect(screen.getByText('Pro Plan Details')).toBeInTheDocument();
    expect(screen.getByText('50,000')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getAllByText('Unlimited')).toHaveLength(2);
  });
});
