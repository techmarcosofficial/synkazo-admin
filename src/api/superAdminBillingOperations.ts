import type { AxiosResponse } from 'axios';

import apiClient from './apiClient';
import { createIdempotencyKey } from '@/lib/idempotency';

export type BillingEnvironment = 'production' | 'sandbox';
export type BillingTab = 'subscriptions' | 'charges' | 'activity';

export interface BillingOperationsPage<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

interface ApiPage<T> extends BillingOperationsPage<T> {
  success: boolean;
  message: string;
}

interface ApiResult<T> {
  success: boolean;
  message: string;
  data: T;
}

const page = <T>({
  data,
}: AxiosResponse<ApiPage<T>>): BillingOperationsPage<T> => ({
  data: data.data,
  total: data.total,
  page: data.page,
  limit: data.limit,
});

export interface BillingListParams {
  environment: BillingEnvironment;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  gateway?: 'stripe' | 'razorpay';
  planId?: string;
  interval?: 'month' | 'year' | 'day';
  milestone?: 'trial_ending' | 'renewing' | 'pending_change';
  subscriptionOrigin?: 'marketplace' | 'self_serve' | 'manual_override';
  currency?: string;
  from?: string;
  to?: string;
  sortBy?: 'name' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  eventType?: string;
  category?: 'payments' | 'refunds' | 'lifecycle' | 'admin' | 'holds';
  origin?: 'admin' | 'gateway' | 'system';
  paymentsOnly?: boolean;
  subscriptionId?: string;
}

export interface GlobalSubscriptionRow {
  organisationId: string;
  organisationName: string;
  ownerEmail: string;
  createdAt: string | null;
  planAccessSource: string;
  paymentHoldActive: boolean;
  subscriptionId: string | null;
  status: string | null;
  gateway: string | null;
  source: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  pendingPlanChangeAt: string | null;
  planId: string | null;
  planName: string | null;
  interval: string | null;
  priceAmount: number | null;
  currency: string | null;
}

export interface GlobalChargeRow {
  id: string;
  subscriptionId: string;
  organisationId: string;
  organisationName: string;
  planName: string | null;
  stripeInvoiceId: string | null;
  razorpayInvoiceId: string | null;
  gateway: string;
  status: string;
  currency: string;
  totalAmount: number;
  createdAt: string;
  hostedInvoiceUrl?: string | null;
  receiptUrl?: string | null;
}

export interface GlobalBillingActivityRow {
  id: string;
  subscriptionId: string;
  orderId: string | null;
  eventType: string;
  oldStatus: string | null;
  newStatus: string | null;
  createdAt: string;
  organisationId: string;
  organisationName: string;
  gateway: string;
  amount: number | null;
  currency: string | null;
  actorEmail: string | null;
  reason?: string | null;
  planName?: string | null;
  gatewaySubscriptionId?: string | null;
  paymentReferenceId?: string | null;
  environment?: BillingEnvironment | string | null;
  summary?: string | null;
  origin: 'admin' | 'gateway' | 'system';
  invoiceId: string | null;
}

export interface GlobalSubscriptionDetail {
  isCurrentSubscription: boolean;
  organisation: {
    id: string;
    name: string;
    ownerEmail: string;
    paymentHoldActive: boolean;
    manualHoldReason: string | null;
    planAccessSource: string;
  };
  subscription: {
    id: string;
    status: string;
    gateway: string;
    source: string | null;
    providerStatus: string | null;
    stripeSubscriptionId: string | null;
    razorpaySubscriptionId: string | null;
    stripeCustomerId: string | null;
    razorpayCustomerId: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    trialEndsAt: string | null;
    pendingPlanChangeAt: string | null;
    pendingPlanId: string | null;
    cancelAtPeriodEnd: boolean;
    canceledAt: string | null;
    cancelScheduledBy?: 'super_admin' | 'customer' | null;
    cancelScheduledAt?: string | null;
    cancelScheduledReason?: string | null;
  } | null;
  plan: { id: string; name: string } | null;
  price: { amount: number; currency: string; interval: string } | null;
  environment: BillingEnvironment;
}

export interface GlobalChargeDetail {
  id: string;
  organisationId: string;
  organisationName: string;
  subscriptionId: string;
  isCurrentSubscription: boolean;
  gateway: string;
  status: string;
  environment: BillingEnvironment;
  currency: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  refundedAmount: number;
  netCollected: number;
  couponCode: string | null;
  invoiceNumber: string | null;
  stripeInvoiceId: string | null;
  razorpayInvoiceId: string | null;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  razorpayPaymentId: string | null;
  receiptUrl: string | null;
  hostedInvoiceUrl: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  createdAt: string | null;
  paidAt: string | null;
  attempts: Array<{
    id: string;
    status: string;
    amount: number;
    currency: string;
    reason: string | null;
    occurredAt: string | null;
    attemptCount: number;
  }>;
}

export const superAdminBillingOperationsApi = {
  currencyOptions: (environment: BillingEnvironment) =>
    apiClient
      .get<ApiResult<string[]>>('/super-admin/billing/currency-options', {
        params: { environment },
      })
      .then((response) => response.data.data),
  planOptions: () =>
    apiClient
      .get<ApiResult<Array<{ id: string; name: string }>>>(
        '/super-admin/billing/plan-options',
      )
      .then((response) => response.data.data),
  subscriptions: (params: BillingListParams) =>
    apiClient
      .get<ApiPage<GlobalSubscriptionRow>>(
        '/super-admin/billing/subscriptions',
        { params },
      )
      .then(page<GlobalSubscriptionRow>),
  charges: (params: BillingListParams) =>
    apiClient
      .get<ApiPage<GlobalChargeRow>>('/super-admin/billing/charges', { params })
      .then(page<GlobalChargeRow>),
  activity: (params: BillingListParams) =>
    apiClient
      .get<ApiPage<GlobalBillingActivityRow>>('/super-admin/billing/activity', {
        params,
      })
      .then(page<GlobalBillingActivityRow>),
  subscription: (organisationId: string, environment: BillingEnvironment) =>
    apiClient
      .get<ApiResult<GlobalSubscriptionDetail>>(
        `/super-admin/billing/subscriptions/${organisationId}`,
        { params: { environment } },
      )
      .then((response) => response.data.data),
  charge: (chargeId: string, environment: BillingEnvironment) =>
    apiClient
      .get<ApiResult<GlobalChargeDetail>>(
        `/super-admin/billing/charges/${chargeId}`,
        { params: { environment } },
      )
      .then((response) => response.data.data),
  exportCharges: (params: BillingListParams): Promise<Blob> =>
    apiClient
      .get<Blob>('/super-admin/billing/charges/export', {
        params,
        responseType: 'blob',
      })
      .then((response) => response.data),
  syncGateway: (
    organisationId: string,
    environment: BillingEnvironment,
    reason: string,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<{
    subscriptionId: string;
    gateway: string;
    status: string;
    environment: BillingEnvironment;
  }> =>
    apiClient
      .post<
        ApiResult<{
          subscriptionId: string;
          gateway: string;
          status: string;
          environment: BillingEnvironment;
        }>
      >(
        `/super-admin/billing/subscriptions/${organisationId}/sync-gateway`,
        { reason },
        {
          params: { environment },
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      )
      .then((response) => response.data.data),
  retryCharge: (
    organisationId: string,
    chargeId: string,
    environment: BillingEnvironment,
    reason: string,
    idempotencyKey = createIdempotencyKey(),
  ) =>
    apiClient
      .post<ApiResult<{ status: string; orderId: string }>>(
        `/super-admin/billing/charges/${organisationId}/${chargeId}/retry`,
        { reason },
        {
          params: { environment },
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      )
      .then((response) => response.data.data),
  refundCharge: (
    organisationId: string,
    chargeId: string,
    environment: BillingEnvironment,
    reason: string,
    idempotencyKey = createIdempotencyKey(),
  ) =>
    apiClient
      .post<
        ApiResult<{
          invoiceId: string;
          refundId?: string;
          amount: number;
          alreadyRefunded: boolean;
        }>
      >(
        `/super-admin/billing/charges/${organisationId}/${chargeId}/refund`,
        { reason },
        {
          params: { environment },
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      )
      .then((response) => response.data.data),
  setPaymentHold: (
    organisationId: string,
    environment: BillingEnvironment,
    reason: string,
    hold: boolean,
    idempotencyKey = createIdempotencyKey(),
  ) => {
    const path = `/super-admin/billing/subscriptions/${organisationId}/payment-hold`;
    const config = {
      params: { environment },
      headers: { 'Idempotency-Key': idempotencyKey },
    };
    return (
      hold
        ? apiClient.post<
            ApiResult<{ organisationId: string; paymentHoldActive: boolean }>
          >(path, { reason }, config)
        : apiClient.delete<
            ApiResult<{ organisationId: string; paymentHoldActive: boolean }>
          >(path, { ...config, data: { reason } })
    ).then((response) => response.data.data);
  },
};
