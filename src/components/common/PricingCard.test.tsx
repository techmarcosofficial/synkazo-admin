import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PricingCard } from './PricingCard';
import type { PricingPlan } from '@/types/pricing';

function makePlan(overrides: Partial<PricingPlan> = {}): PricingPlan {
  return {
    id: 'plan-1',
    name: 'Pro',
    tagline: 'For growing teams',
    price: { month: '$19', year: '$190' },
    period: { month: '/month', year: '/year' },
    features: ['Unlimited projects', 'Priority support'],
    previewFeatures: ['Unlimited projects'],
    highlighted: false,
    sellable: true,
    rawFeatures: {},
    ...overrides,
  };
}

describe('PricingCard', () => {
  afterEach(() => {
    cleanup();
  });

  it('gives the Most Popular highlighted plan distinct visual treatment while preserving CTA behavior', () => {
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <PricingCard
          plan={makePlan({ id: 'pro', name: 'Pro', highlighted: true })}
          interval="month"
          features={['Unlimited projects']}
          cta={{ label: 'Choose plan', onClick: onSelect }}
        />
        <PricingCard
          plan={makePlan({ id: 'basic', name: 'Basic', highlighted: false })}
          interval="month"
          features={['2 projects']}
          cta={{ label: 'Choose basic', onClick: vi.fn() }}
        />
      </MemoryRouter>,
    );

    const cards = document.querySelectorAll('[data-slot="card"]');
    expect(cards[0]).toHaveAttribute('data-highlighted', 'true');
    expect(cards[0]?.className).toContain('border-primary');
    expect(cards[0]?.className).toContain('ring-1');
    expect(cards[1]).toHaveAttribute('data-highlighted', 'false');
    expect(cards[1]?.className).not.toContain('border-primary');

    expect(screen.getAllByText('Most Popular')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Choose plan' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
