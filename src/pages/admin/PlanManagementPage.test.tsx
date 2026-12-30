import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import PlanManagementPage from './PlanManagementPage';
import type { AdminApiPlan } from '@/types';

const state = vi.hoisted(() => ({
  activeGateway: 'razorpay' as 'stripe' | 'razorpay',
  plans: [] as AdminApiPlan[],
  createPlan: vi.fn(),
  addPrice: vi.fn(),
  syncRazorpay: vi.fn(),
  updatePlan: vi.fn(),
  updatePrice: vi.fn(),
  updateFeatures: vi.fn(),
  resyncPlan: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('@/queries/usePaymentGateways', () => ({
  usePublicPaymentConfigQuery: () => ({
    data: { activeGateway: state.activeGateway },
  }),
}));

vi.mock('@/queries/useBilling', () => ({
  usePlanQuery: () => ({ data: undefined }),
  useAdminPlansQuery: () => ({
    data: state.plans,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreatePlanMutation: () => ({
    mutateAsync: state.createPlan,
    isPending: false,
  }),
  useUpdatePlanMutation: () => ({
    mutate: state.updatePlan,
    mutateAsync: state.updatePlan,
    isPending: false,
  }),
  useAddPriceMutation: () => ({
    mutateAsync: state.addPrice,
    isPending: false,
  }),
  useUpdatePriceMutation: () => ({
    mutateAsync: state.updatePrice,
    isPending: false,
  }),
  useSyncPlanToRazorpayMutation: () => ({
    mutateAsync: state.syncRazorpay,
    isPending: false,
  }),
  useUpdateFeaturesMutation: () => ({
    mutateAsync: state.updateFeatures,
    isPending: false,
  }),
  useResyncPlanMutation: () => ({
    mutateAsync: state.resyncPlan,
    isPending: false,
  }),
}));

vi.mock('@/lib/toast', () => ({ showToast: state.toast }));

const basePlan = (over: Partial<AdminApiPlan> = {}): AdminApiPlan => ({
  id: 'plan-1',
  name: 'Pro',
  description: 'Pro plan',
  sortOrder: 0,
  isActive: true,
  stripeProductId: 'prod_1',
  lockedFields: [],
  prices: [
    {
      id: 'price-1',
      amount: 2000,
      currency: 'usd',
      billingInterval: 'month',
      discountPercent: null,
      isActive: true,
      stripePriceId: 'price_stripe_1',
      razorpayPlanId: null,
      razorpaySupported: true,
    },
  ],
  features: { show_on_pricing: 'true' },
  ...over,
});

function renderPage() {
  return render(
    <MemoryRouter>
      <TooltipProvider>
        <PlanManagementPage />
      </TooltipProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  state.activeGateway = 'razorpay';
  state.plans = [basePlan()];
  state.createPlan.mockResolvedValue(basePlan({ id: 'plan-new', prices: [] }));
  state.addPrice.mockResolvedValue(basePlan({ id: 'plan-new' }));
  state.syncRazorpay.mockResolvedValue(
    basePlan({
      id: 'plan-new',
      prices: [
        {
          id: 'price-1',
          amount: 2000,
          currency: 'usd',
          billingInterval: 'month',
          discountPercent: null,
          isActive: true,
          stripePriceId: 'price_stripe_1',
          razorpayPlanId: 'plan_rzp_1',
          razorpaySupported: true,
        },
      ],
    }),
  );
});

describe('PlanManagementPage', () => {
  it('syncs staged monthly/yearly prices to Razorpay when creating a plan on the Razorpay tab', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /New plan/i }));
    await screen.findByRole('dialog');

    await user.type(screen.getByLabelText(/Name/i), 'Growth');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByText(
        /Add Monthly or Yearly prices to sync this plan to Razorpay on save/i,
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Add price/i }));
    await user.type(screen.getByLabelText(/Amount/i), '29');
    await user.click(screen.getByRole('button', { name: 'Queue price' }));

    await user.click(screen.getByRole('button', { name: 'Create plan' }));

    await waitFor(() =>
      expect(state.createPlan).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Growth' }),
      ),
    );
    expect(state.addPrice).toHaveBeenCalledWith({
      id: 'plan-new',
      body: { amount: 2900, billingInterval: 'month', discountPercent: null },
    });
    expect(state.syncRazorpay).toHaveBeenCalledWith('plan-new');
    expect(state.toast.success).toHaveBeenCalledWith(
      'Plan created and synced to Razorpay.',
    );
  });

  it('does not call syncRazorpay when creating a plan on the Stripe tab', async () => {
    state.activeGateway = 'stripe';
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /New plan/i }));
    await screen.findByRole('dialog');

    await user.type(screen.getByLabelText(/Name/i), 'Starter');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByText(
        /Opens the add-price dialog; queued prices are created once you save the plan/i,
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create plan' }));

    await waitFor(() => expect(state.createPlan).toHaveBeenCalled());
    expect(state.syncRazorpay).not.toHaveBeenCalled();
    expect(state.toast.success).toHaveBeenCalledWith('Plan created.');
  });

  it('shows the error toast instead of a false success when Sync to Razorpay fails', async () => {
    state.activeGateway = 'stripe';
    state.syncRazorpay.mockRejectedValueOnce(
      new Error('USD subscriptions have not been verified for this Razorpay account.'),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /Sync to Razorpay/i }));

    await waitFor(() => expect(state.syncRazorpay).toHaveBeenCalledWith('plan-1'));
    expect(state.toast.error).toHaveBeenCalled();
    expect(state.toast.success).not.toHaveBeenCalled();
  });

  it('warns on the Razorpay tab when synced plans have unverified currencies', () => {
    state.plans = [
      basePlan({
        prices: [
          {
            id: 'price-1',
            amount: 2000,
            currency: 'usd',
            billingInterval: 'month',
            discountPercent: null,
            isActive: true,
            stripePriceId: 'price_stripe_1',
            razorpayPlanId: 'plan_rzp_1',
            razorpaySupported: false,
          },
        ],
      }),
    ];
    renderPage();

    expect(
      screen.getByText('Razorpay currency verification required for checkout'),
    ).toBeInTheDocument();
    expect(screen.getByText('Currency unverified')).toBeInTheDocument();
  });

  it('hides Razorpay / Not on Razorpay badges when the Stripe tab is selected', () => {
    state.activeGateway = 'stripe';
    state.plans = [
      basePlan({
        prices: [
          {
            id: 'price-synced',
            amount: 2000,
            currency: 'usd',
            billingInterval: 'month',
            discountPercent: null,
            isActive: true,
            stripePriceId: 'price_stripe_1',
            razorpayPlanId: 'plan_rzp_1',
            razorpaySupported: true,
          },
          {
            id: 'price-unsynced',
            amount: 20000,
            currency: 'usd',
            billingInterval: 'year',
            discountPercent: null,
            isActive: true,
            stripePriceId: 'price_stripe_2',
            razorpayPlanId: null,
            razorpaySupported: false,
          },
        ],
      }),
    ];
    renderPage();

    expect(screen.queryByText('Not on Razorpay')).not.toBeInTheDocument();
    // Tab button says "Razorpay", price rows must not render a "Razorpay" badge.
    expect(screen.getAllByText('Razorpay')).toHaveLength(1);
  });

  it('rejects adding a price below $0.10 and accepts $0.10 in the Add price modal', async () => {
    state.plans = [
      basePlan({
        prices: [
          {
            ...basePlan().prices[0],
            razorpayPlanId: 'plan_rzp_1',
          },
        ],
      }),
    ];
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /Add price/i }));
    const amountInput = screen.getByLabelText(/Amount/i);
    await user.type(amountInput, '0.05');
    await user.click(screen.getByRole('button', { name: 'Add price' }));

    expect(
      screen.getByText('Enter an amount of at least $0.10.'),
    ).toBeInTheDocument();
    expect(state.addPrice).not.toHaveBeenCalled();

    await user.clear(amountInput);
    await user.type(amountInput, '0.1');
    await user.click(screen.getByRole('button', { name: 'Add price' }));

    await waitFor(() =>
      expect(state.addPrice).toHaveBeenCalledWith({
        id: 'plan-1',
        body: { amount: 10, billingInterval: 'month', discountPercent: null },
      }),
    );
  });
});
