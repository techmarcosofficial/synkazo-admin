// Browser-level guard for the platform shell. Run after a build whose API base
// is http://127.0.0.1:3001/api. Chrome DevTools records and fulfills requests
// without a backend or test account.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const chromeBin = process.env.CHROME_BIN || '/usr/bin/google-chrome';
const userDataDir = await mkdtemp(join(tmpdir(), 'synkazo-platform-network-'));
const requests = [];
const monitorQueries = [];
const organisationQueries = [];
const projectCreates = [];
let projectConnectionView = false;
let projectConnectionRows = [];
const connectionActions = [];
let historicalMeSeen = false;
let monitorNoActive = false;
let browser;
let server;
let socket;

// Presentation fixtures only; application alerts always come from the API.
const alertContext = {
  resource: 'organisation',
  resourceId: 'org-1',
  organisationId: 'org-1',
  organisationName: 'Test Organisation',
  userEmail: 'operator@example.test',
};
const overview = {
  generatedAt: new Date().toISOString(),
  organisations: {
    total: 0,
    byStatus: {},
    bySubscriptionStatus: {},
    pastDueCount: 0,
    suspendedCount: 0,
  },
  jobs: {
    queue: {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
      workerOnline: true,
    },
  },
  recentAlerts:
    process.env.SUPER_ADMIN_TEST_ALERTS === 'empty'
      ? []
      : [
          {
            ...alertContext,
            id: 'alert-1',
            action: 'billing.payment_failed',
            summary: 'Payment failed',
            severity: 'critical',
            createdAt: new Date(Date.now() - 15 * 60000).toISOString(),
          },
          {
            ...alertContext,
            id: 'alert-2',
            action: 'sync.run.failed',
            summary: 'Sync run failed',
            severity: 'warning',
            createdAt: new Date(Date.now() - 45 * 60000).toISOString(),
          },
          {
            ...alertContext,
            id: 'alert-3',
            action: 'organisation.plan_assigned',
            summary: 'Plan assigned',
            severity: 'warning',
            createdAt: new Date(Date.now() - 90 * 60000).toISOString(),
          },
        ],
  systemHealth: {
    processUptimeSeconds: 1,
    memoryHeapUsedMb: 1,
    memoryHeapTotalMb: 2,
    redisPingMs: 1,
  },
};

function analyticsFixture(url) {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const currency = url.searchParams.get('currency') || 'USD';
  const quality = {
    status: 'provisional',
    source: 'payment_results',
    message: 'Payment totals and dates are awaiting provider reconciliation.',
    verifiedFrom: null,
    verifiedThrough: null,
    reconciliationReference: null,
  };
  const totals = {
    completed: 8,
    failed: 1,
    partial: 1,
    terminalRuns: 10,
    running: 0,
    recordsWritten: 100,
    recordsFetched: 120,
    durationMs: 3600000,
    missingDurationRuns: 2,
    unattributedRuns: 0,
    successRate: 0.8,
  };
  return {
    generatedAt: new Date().toISOString(),
    definitionVersion: 'platform-analytics-v1',
    cohortBasis: 'current-plan',
    currency,
    range: {
      from,
      to,
      granularity: url.searchParams.get('granularity') || 'day',
      timezone: 'UTC',
    },
    sections: {
      revenue: {
        collectedMinor: null,
        recordedPayments: 2,
        unattributedPayments: 0,
        currencies: ['USD'],
        series: [{ bucket: from, collectedMinor: null, payments: 2 }],
        quality,
      },
      processing: {
        totals,
        series: [{ ...totals, bucket: from }],
        quality: { ...quality, source: 'sync_run_logs', status: 'partial' },
      },
      customers: {
        asOf: new Date().toISOString(),
        total: 1,
        paidOrganisations: { confirmed: 0, unverified: 0 },
        byStatus: [{ status: 'active', count: 1 }],
        bySubscriptionStatus: [{ status: 'past_due', count: 1 }],
        byPlan: [{ planId: null, name: 'Unassigned', count: 1 }],
      },
    },
    errors: {},
    unavailableMetrics: [
      {
        metric: 'MRR, ARR and churn',
        reason: 'Effective recurring terms are not yet verified.',
      },
    ],
  };
}

function monitorFixture() {
  const now = new Date().toISOString();
  return {
    generatedAt: now,
    nextCursor: null,
    errors: {},
    queue: {
      observedAt: now,
      data: {
        active: 1,
        waiting: 2,
        delayed: 0,
        failed: 1,
        completed: 10,
        workerOnline: true,
      },
    },
    processes: [
      {
        id: 'api-test',
        role: 'api',
        sampledAt: now,
        uptimeSeconds: 300,
        rssMb: 96,
        heapUsedMb: 50,
        cpuCorePercent: 4,
        memoryLimitMb: 1024,
        executions: [],
        truncated: false,
      },
      {
        id: 'worker-test',
        role: 'queue_worker',
        sampledAt: now,
        uptimeSeconds: 300,
        rssMb: 180,
        heapUsedMb: 96,
        cpuCorePercent: 12,
        memoryLimitMb: 1024,
        executions: [{ id: 'run-1', mode: 'incremental', origin: 'manual' }],
        truncated: false,
      },
    ],
    data: [
      {
        id: 'run-1',
        syncRunLogId: 'log-1',
        bullJobId: 'bull-1',
        organisationId: 'org-1',
        organisationName: 'Test Organisation',
        projectId: 'project-1',
        projectName: 'Scoped project',
        jobId: 'job-1',
        jobName: 'Scoped job',
        trigger: 'manual:1a925122-38ac-471d-b783-7eb51e32ae1c',
        mode: 'incremental',
        status: 'running',
        source: 'HubSpot · contacts',
        destination: 'ServiceTitan · customers',
        startedAt: new Date(Date.now() - 60000).toISOString(),
        finishedAt: null,
        processId: 'worker-test',
        executionObserved: true,
        progress: {
          observedAt: now,
          source: 'live',
          attempted: 25,
          created: 10,
          updated: 10,
          skipped: 3,
          failed: 2,
          total: 100,
          currentBatch: 1,
          completedBatches: 0,
          batchProcessed: 25,
          batchTotal: 100,
          totalBatches: 1,
          ratePerSec: 5,
        },
      },
    ],
  };
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const mime = (file) =>
  ({
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
  })[extname(file)] || 'application/octet-stream';

async function startStaticServer() {
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = join(dist, path === '/' ? 'index.html' : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': mime(file) });
      res.end(body);
    } catch {
      const body = await readFile(join(dist, 'index.html'));
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(body);
    }
  });
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  return server.address().port;
}

async function chromePort() {
  const portFile = join(userDataDir, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    if (browser.exitCode !== null)
      throw new Error(`Chrome exited: ${browser.exitCode}`);
    try {
      return Number((await readFile(portFile, 'utf8')).split('\n')[0]);
    } catch {
      await wait(100);
    }
  }
  throw new Error('Chrome did not expose a debugging port');
}

function connectCdp(url) {
  socket = new WebSocket(url);
  const pending = new Map();
  let nextId = 1;
  const ready = new Promise((done, reject) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const task = pending.get(message.id);
      if (!task) return;
      pending.delete(message.id);
      message.error
        ? task.reject(new Error(message.error.message))
        : task.resolve(message.result);
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const url = new URL(request.url);
      requests.push(`${request.method} ${url.pathname}`);
      if (url.pathname.startsWith('/api/super-admin/platform/sync-operations'))
        monitorQueries.push(url.pathname + url.search);
      if (
        request.method === 'GET' &&
        url.pathname === '/api/super-admin/organisations'
      )
        organisationQueries.push(url.search);
      const historicalSession = request.headers.Authorization?.includes(
        'historical-test-token',
      );
      if (url.pathname === '/api/auth/me' && historicalSession)
        historicalMeSeen = true;
      const responseHeaders = [
        {
          name: 'Access-Control-Allow-Origin',
          value: `http://127.0.0.1:${appPort}`,
        },
        { name: 'Access-Control-Allow-Credentials', value: 'true' },
        {
          name: 'Access-Control-Allow-Headers',
          value: 'authorization,content-type',
        },
        {
          name: 'Access-Control-Allow-Methods',
          value: 'GET,POST,PATCH,DELETE,OPTIONS',
        },
        { name: 'Content-Type', value: 'application/json' },
      ];
      let data =
        url.pathname === '/api/auth/me'
          ? {
              data: {
                id: 'platform-operator',
                email: 'admin@example.test',
                fullName: 'Platform Operator',
                role: 'super_admin',
                organisationId: historicalSession ? 'legacy-org' : null,
              },
            }
          : url.pathname === '/api/super-admin/platform/overview'
            ? { data: overview }
            : url.pathname === '/api/users'
              ? {
                  data: [
                    {
                      id: 'tenant-user-1',
                      email: 'tenant@example.test',
                      fullName: 'Tenant User',
                      role: 'editor',
                      organisationId: 'org-1',
                      isActive: true,
                      createdAt: '2026-01-01T00:00:00.000Z',
                    },
                    {
                      id: 'platform-operator',
                      email: 'admin@example.test',
                      fullName: 'Platform Operator',
                      role: 'super_admin',
                      organisationId: 'legacy-org',
                      isActive: true,
                      createdAt: '2026-01-01T00:00:00.000Z',
                    },
                  ],
                }
              : url.pathname === '/api/super-admin/platform/super-admins'
                ? {
                    data: [
                      {
                        id: 'platform-operator',
                        email: 'admin@example.test',
                        fullName: 'Platform Operator',
                        role: 'super_admin',
                        isActive: true,
                        createdAt: '2026-01-01T00:00:00.000Z',
                        updatedAt: '2026-01-01T00:00:00.000Z',
                      },
                    ],
                  }
                : url.pathname === '/api/super-admin/organisations'
                  ? {
                      data: [
                        {
                          id: 'org-1',
                          name: 'Test Organisation',
                          slug: 'test-org',
                          status: 'active',
                          subscriptionStatus: 'active',
                          owner: {
                            id: 'owner-1',
                            email: 'owner@example.test',
                            fullName: 'Test Owner',
                            isActive: true,
                          },
                          plan: { id: 'plan-1', name: 'Test Plan' },
                          memberCount: 3,
                          projectCount: 2,
                          createdAt: '2026-01-01T00:00:00.000Z',
                        },
                      ],
                      total: 1,
                      page: 1,
                      limit: 10,
                    }
                  : url.pathname === '/api/super-admin/organisations/org-1'
                    ? {
                        data: {
                          id: 'org-1',
                          name: 'Test Organisation',
                          slug: 'test-org',
                          description:
                            'A customer workspace connecting sales and service teams.',
                          logoUrl: null,
                          status: 'active',
                          owner: {
                            id: 'owner-1',
                            email: 'owner@example.test',
                            fullName: 'Test Owner',
                            isActive: true,
                          },
                          settings: { defaultCurrency: 'USD' },
                          plan: {
                            id: 'plan-1',
                            name: 'Test Plan',
                            subscriptionStatus: 'active',
                          },
                          paymentHoldActive: false,
                          paymentHoldSince: null,
                          manualHoldReason: null,
                          usage: {
                            members: { total: 3, active: 3, limit: 10 },
                            projects: { count: 1, limit: 5, over: false },
                            jobs: { count: 1, limit: 20, over: false },
                            records: {
                              used: 1260,
                              limit: 10000,
                              remaining: 8740,
                              periodStart: '2026-10-01T00:00:00.000Z',
                            },
                          },
                          createdAt: '2026-01-01T00:00:00.000Z',
                          updatedAt: '2026-10-01T00:00:00.000Z',
                        },
                      }
                    : url.pathname ===
                        '/api/super-admin/organisations/org-1/billing/overview'
                      ? {
                          data: {
                            plan: {
                              planId: 'plan-1',
                              planName: 'Test Plan',
                              subscriptionStatus: 'active',
                              billingInterval: 'month',
                              trialEndsAt: null,
                              trialPendingStart: false,
                              currentPeriodEnd: '2026-11-01T00:00:00.000Z',
                              cancelAtPeriodEnd: false,
                              overLimit: {
                                projects: {
                                  count: 1,
                                  limit: 5,
                                  over: false,
                                },
                                jobs: { count: 1, limit: 20, over: false },
                                teamMembers: {
                                  count: 3,
                                  limit: 10,
                                  over: false,
                                },
                                records: {
                                  count: 1260,
                                  limit: 10000,
                                  over: false,
                                },
                                isOverLimit: false,
                              },
                            },
                            usage: {
                              recordsSynced: 1260,
                              maxRecordsPerMonth: 10000,
                              periodStart: '2026-10-01T00:00:00.000Z',
                              remaining: 8740,
                            },
                          },
                        }
                      : url.pathname ===
                          '/api/super-admin/organisations/org-1/projects'
                        ? {
                            data: [
                              {
                                id: 'project-1',
                                organisationId: 'org-1',
                                name: 'Scoped project',
                                description: null,
                                status: 'active',
                                sourcePlatformId: 'hubspot',
                                destPlatformId: 'salesforce',
                                syncMode: 'one_way',
                                jobCount: 1,
                                enabledJobCount: 1,
                                lastSyncedAt: null,
                              },
                            ],
                            total: 1,
                            page: 1,
                            limit: 10,
                          }
                        : url.pathname ===
                            '/api/super-admin/organisations/org-1/projects/project-1'
                          ? {
                              data: {
                                id: 'project-1',
                                organisationId: 'org-1',
                                name: 'Scoped project',
                                description: null,
                                status: 'active',
                                sourcePlatformId: 'hubspot',
                                destPlatformId: 'salesforce',
                                syncMode: 'one_way',
                                jobCount: 1,
                                enabledJobCount: 1,
                                lastSyncedAt: null,
                                schedulerMode: 'interval',
                                activeEnvironment: 'production',
                                totalRecordsSynced: 12,
                                totalErrorCount: 0,
                              },
                            }
                          : url.pathname ===
                              '/api/super-admin/organisations/org-1/projects/project-1/jobs'
                            ? {
                                data: [
                                  {
                                    id: 'job-1',
                                    projectId: 'project-1',
                                    organisationId: 'org-1',
                                    name: 'Scoped job',
                                    status: 'active',
                                    isEnabled: true,
                                    syncEnabled: true,
                                    isRunning: false,
                                    scheduleState: 'active',
                                    syncDirection: 'one_way',
                                    sourceObject: 'contacts',
                                    destObject: 'contacts',
                                    lastSyncedAt: null,
                                    nextRunAt: null,
                                    checkpointPage: null,
                                    checkpointSince: null,
                                    checkpointRunId: null,
                                    syncAllPage: null,
                                  },
                                ],
                              }
                            : url.pathname ===
                                '/api/super-admin/organisations/org-1/projects/project-1/jobs/job-1'
                              ? {
                                  data: {
                                    id: 'job-1',
                                    projectId: 'project-1',
                                    organisationId: 'org-1',
                                    name: 'Scoped job',
                                    status: 'active',
                                    isEnabled: true,
                                    syncEnabled: true,
                                    isRunning: false,
                                    scheduleState: 'active',
                                    syncDirection: 'one_way',
                                    sourceObject: 'contacts',
                                    destObject: 'contacts',
                                    lastSyncedAt: null,
                                    nextRunAt: null,
                                    checkpointPage: null,
                                    checkpointSince: null,
                                    checkpointRunId: null,
                                    syncAllPage: null,
                                    scheduleMode: 'interval',
                                    intervalMinutes: 30,
                                    fieldMappings: [],
                                    dependsOnJobId: null,
                                    recentFailures: [],
                                  },
                                }
                              : url.pathname ===
                                  '/api/super-admin/organisations/org-1/projects/project-1/jobs/job-1/sync-logs'
                                ? { data: [], total: 0, page: 1, limit: 20 }
                                : url.pathname ===
                                    '/api/super-admin/organisations/org-1/projects/project-1/discovery/hubspot/contacts/properties'
                                  ? {
                                      data: {
                                        properties: [
                                          {
                                            name: 'email',
                                            label: 'Email',
                                            type: 'string',
                                          },
                                        ],
                                      },
                                    }
                                  : url.pathname ===
                                      '/api/super-admin/organisations/org-1/projects/project-1/discovery/salesforce/contacts/properties'
                                    ? {
                                        data: {
                                          properties: [
                                            {
                                              name: 'Email',
                                              label: 'Email',
                                              type: 'string',
                                            },
                                          ],
                                        },
                                      }
                                    : url.pathname ===
                                        '/api/super-admin/organisations/org-1/projects/project-1/discovery/hubspot/objects'
                                      ? {
                                          data: [
                                            {
                                              id: 'contacts',
                                              label: 'Contacts',
                                              tier: 'core',
                                            },
                                          ],
                                        }
                                      : url.pathname ===
                                          '/api/super-admin/organisations/org-1/projects/project-1/discovery/salesforce/objects'
                                        ? {
                                            data: [
                                              {
                                                id: 'contacts',
                                                label: 'Contacts',
                                                tier: 'core',
                                              },
                                            ],
                                          }
                                        : url.pathname ===
                                            '/api/super-admin/organisations/org-1/projects/project-1/connections'
                                          ? { data: [] }
                                          : url.pathname ===
                                              '/api/super-admin/organisations/org-1/activity'
                                            ? {
                                                data: [
                                                  {
                                                    id: 'event-1',
                                                    action: 'project.created',
                                                    resource: 'project',
                                                    resourceId: 'project-1',
                                                    severity: 'INFO',
                                                    actor: {
                                                      id: 'user-1',
                                                      email:
                                                        'operator@example.test',
                                                    },
                                                    details: null,
                                                    createdAt:
                                                      new Date().toISOString(),
                                                  },
                                                ],
                                                total: 1,
                                                page: 1,
                                                limit: 20,
                                              }
                                            : url.pathname ===
                                                '/api/super-admin/organisations/org-1/notes'
                                              ? { data: [] }
                                              : { data: {} };
      if (url.pathname === '/api/super-admin/platform/analytics')
        data = { data: analyticsFixture(url) };
      const projectConnectionsPath =
        '/api/super-admin/organisations/org-1/projects/project-1/connections';
      if (
        projectConnectionView &&
        url.pathname ===
          '/api/super-admin/organisations/org-1/projects/project-1'
      ) {
        data.data = {
          ...data.data,
          sourcePlatformId: 'servicetitan',
          destPlatformId: 'hubspot',
          activeEnvironment: 'sandbox',
          environmentActivatedAt: '2026-10-01T00:00:00.000Z',
        };
      }
      if (
        projectConnectionView &&
        url.pathname.startsWith(projectConnectionsPath)
      ) {
        connectionActions.push({
          method: request.method,
          path: url.pathname,
          body: request.postData ? JSON.parse(request.postData) : null,
        });
        const source = {
          id: 'source-connection',
          platformId: 'servicetitan',
          connectionType: 'source',
          environment: 'sandbox',
          status: 'disconnected',
          accountName: 'Customer service account',
          connectedAt: null,
          lastCheckedAt: null,
        };
        const hubspot = {
          ...source,
          id: 'hubspot-connection',
          platformId: 'hubspot',
          connectionType: 'destination',
          status: 'connected',
          accountName: 'Customer HubSpot account',
        };
        if (
          url.pathname === projectConnectionsPath &&
          request.method === 'POST'
        ) {
          projectConnectionRows = [source];
          data = { data: source };
        } else if (
          request.method === 'POST' &&
          (url.pathname.endsWith('/hubspot/oauth') ||
            url.pathname.endsWith('/hubspot/reconnect'))
        ) {
          projectConnectionRows = [
            ...projectConnectionRows.filter((row) => row.id !== hubspot.id),
            hubspot,
          ];
          const result = url.pathname.endsWith('/hubspot/reconnect')
            ? 'rescoped=hubspot-connection&added=0&removed=0'
            : 'connected=hubspot';
          data = {
            data: {
              redirectUrl: `http://127.0.0.1:${appPort}/super-admin/organisations/org-1/projects/project-1?tab=connections&env=sandbox&${result}`,
            },
          };
        } else if (
          request.method === 'POST' &&
          url.pathname.endsWith('/test')
        ) {
          const id = url.pathname.split('/').at(-2);
          projectConnectionRows = projectConnectionRows.map((row) =>
            row.id === id ? { ...row, status: 'connected' } : row,
          );
          data = { data: { success: true, message: 'Connection verified' } };
        } else if (url.pathname.endsWith('/permissions')) {
          data = {
            data: {
              platformId: 'hubspot',
              kind: 'hubspot_oauth',
              scopes: ['crm.objects.contacts.read'],
              status: 'connected',
              accountName: hubspot.accountName,
            },
          };
        } else if (request.method === 'DELETE') {
          projectConnectionRows = projectConnectionRows.filter(
            (row) => row.id !== url.pathname.split('/').at(-1),
          );
          data = { data: { removed: true } };
        } else if (url.pathname === projectConnectionsPath)
          data = { data: projectConnectionRows };
      }
      if (url.pathname === '/api/platforms')
        data = {
          data: [
            {
              platformId: 'servicetitan',
              label: 'ServiceTitan',
              supportsOAuth: false,
              supportsEnvironments: true,
            },
            {
              platformId: 'dataforma',
              label: 'Dataforma',
              supportsOAuth: false,
              supportsEnvironments: false,
            },
            {
              platformId: 'texada',
              label: 'Texada',
              supportsOAuth: false,
              supportsEnvironments: false,
            },
            {
              platformId: 'hubspot',
              label: 'HubSpot',
              supportsOAuth: true,
              supportsEnvironments: true,
            },
          ],
        };
      if (
        request.method === 'POST' &&
        url.pathname === '/api/super-admin/organisations/org-1/projects'
      ) {
        projectCreates.push(JSON.parse(request.postData));
        data = {
          success: true,
          message: 'Project created',
          data: { id: 'project-1' },
        };
      }
      const monitor = url.pathname.startsWith(
        '/api/super-admin/platform/sync-operations',
      );
      if (monitor) {
        const snapshot = monitorFixture();
        if (
          url.searchParams.get('status') === 'failed' ||
          (monitorNoActive &&
            !url.pathname.includes('/runs/') &&
            !url.pathname.endsWith('/recent'))
        )
          snapshot.data = [];
        data = { data: snapshot };
      }
      const monitorStream = monitor && url.pathname.endsWith('/stream');
      const body = Buffer.from(
        monitorStream
          ? `event: sync-monitor\ndata: ${JSON.stringify(monitorFixture())}\n\n`
          : JSON.stringify(data),
      ).toString('base64');
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: request.method === 'OPTIONS' ? 204 : 200,
        responseHeaders: responseHeaders.map((header) =>
          monitorStream && header.name === 'Content-Type'
            ? { ...header, value: 'text/event-stream' }
            : header,
        ),
        body,
      }).catch((error) => {
        throw error;
      });
    }
  });
  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { ready, send };
}

let appPort;
try {
  appPort = await startStaticServer();
  browser = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const port = await chromePort();
  const targets = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  const page = targets.find((target) => target.type === 'page');
  if (!page) throw new Error('No Chrome page target');
  const cdp = connectCdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Fetch.enable', {
    patterns: [
      { urlPattern: '*://127.0.0.1:3001/api/*', requestStage: 'Request' },
    ],
  });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source:
      "try { if (!localStorage.getItem('accessToken')) localStorage.setItem('accessToken', 'browser-test-token'); " +
      (process.env.SUPER_ADMIN_TEST_THEME === 'dark'
        ? "localStorage.setItem('sb-theme-v2', 'dark');"
        : '') +
      ' } catch {}',
  });

  const tenantRoutes = [
    '/dashboard',
    '/settings',
    '/organization',
    '/checkout',
    '/welcome',
  ];
  for (const route of [
    '/super-admin/overview',
    '/super-admin/overview?view=analytics',
    '/super-admin/sync-operations',
    '/super-admin/profile',
    '/super-admin/organisations',
    '/super-admin/projects',
    '/super-admin/organisations?status=suspended',
    '/super-admin/organisations/org-1/overview',
    '/super-admin/organisations/org-1/projects',
    '/super-admin/organisations/org-1/projects/project-1',
    '/super-admin/organisations/org-1/projects/project-1?tab=connections',
    '/super-admin/organisations/org-1/projects/project-1?tab=settings',
    '/super-admin/organisations/org-1/projects/project-1/jobs/job-1',
    '/super-admin/organisations/org-1/projects/project-1/jobs/job-1?tab=field-mapping',
    '/super-admin/organisations/org-1/projects/project-1/jobs/job-1?tab=run-history',
    '/super-admin/organisations/org-1/activity',
    '/super-admin/organisations/org-1/support',
    '/super-admin/users',
    '/super-admin/users?tab=super-admins',
    '/super-admin/super-admins',
    ...tenantRoutes,
  ]) {
    projectConnectionView = route.endsWith('project-1?tab=connections');
    const requestStart = requests.length;
    await cdp.send('Page.navigate', {
      url: `http://127.0.0.1:${appPort}${route}`,
    });
    let state;
    const expectedContent = new Map([
      ['/super-admin/overview', 'Customer portfolio'],
      ['/super-admin/overview?view=analytics', 'Customer portfolio'],
      ['/super-admin/sync-operations', '25 / 100 attempted'],
      ['/super-admin/organisations/org-1/projects', 'Scoped project'],
      ['/super-admin/organisations', 'Test Organisation'],
      ['/super-admin/projects', 'Test Organisation'],
      ['/super-admin/organisations?status=suspended', 'Test Organisation'],
      ['/super-admin/organisations/org-1/overview', 'Scoped project'],
      ['/super-admin/organisations/org-1/projects/project-1', 'Scoped job'],
      [
        '/super-admin/organisations/org-1/projects/project-1?tab=connections',
        'Connect source',
      ],
      [
        '/super-admin/organisations/org-1/projects/project-1?tab=settings',
        'Support operations',
      ],
      [
        '/super-admin/organisations/org-1/projects/project-1/jobs/job-1',
        'Sync overview',
      ],
      [
        '/super-admin/organisations/org-1/projects/project-1/jobs/job-1?tab=field-mapping',
        'Field Mappings',
      ],
      [
        '/super-admin/organisations/org-1/projects/project-1/jobs/job-1?tab=run-history',
        'Sync History',
      ],
      ['/super-admin/organisations/org-1/activity', 'project.created'],
      ['/super-admin/organisations/org-1/support', 'Support notes'],
      ['/super-admin/users', 'tenant@example.test'],
      ['/super-admin/users?tab=super-admins', 'admin@example.test'],
      ['/super-admin/super-admins', 'admin@example.test'],
    ]).get(route);
    for (let i = 0; i < 100; i++) {
      try {
        state = (
          await cdp.send('Runtime.evaluate', {
            expression:
              '({ path: location.pathname, search: location.search, text: document.body.innerText, mainText: document.querySelector("main")?.innerText ?? "" })',
            returnByValue: true,
          })
        ).result.value;
      } catch {
        /* navigation replaces the execution context */
      }
      const expectedPath = tenantRoutes.includes(route)
        ? '/super-admin/overview'
        : route === '/super-admin/super-admins'
          ? '/super-admin/users'
          : route === '/super-admin/projects'
            ? '/super-admin/organisations'
            : new URL(route, 'http://example.test').pathname;
      if (
        state?.path === expectedPath &&
        (route !== '/super-admin/super-admins' ||
          state.search === '?tab=super-admins') &&
        state?.text?.includes('Platform Operator') &&
        (route !== '/super-admin/overview' ||
          state.text.includes('Platform overview')) &&
        (!route.includes('/organisations/org-1/') ||
          state.text.includes('Test Organisation')) &&
        (!expectedContent || state.mainText.includes(expectedContent))
      )
        break;
      await wait(100);
    }
    if (tenantRoutes.includes(route) && state?.path !== '/super-admin/overview')
      throw new Error(`Tenant route did not redirect: ${state?.path}`);
    const expectedPath =
      route === '/super-admin/super-admins'
        ? '/super-admin/users'
        : route === '/super-admin/projects'
          ? '/super-admin/organisations'
          : new URL(route, 'http://example.test').pathname;
    if (!tenantRoutes.includes(route) && state?.path !== expectedPath)
      throw new Error(
        `Wrong route for ${route}: ${state?.path}; recent requests: ${requests.slice(-8).join(', ')}`,
      );
    if (
      (route === '/super-admin/users?tab=super-admins' ||
        route === '/super-admin/super-admins') &&
      state?.search !== '?tab=super-admins'
    )
      throw new Error(`Super Admins tab URL missing at ${route}`);
    if (
      !state?.text?.includes('Organisations') ||
      !state?.text?.includes('Audit log')
    )
      throw new Error(`Platform shell missing at ${route}`);
    if (expectedContent && !state?.mainText?.includes(expectedContent))
      throw new Error(
        `Scoped page content missing at ${route}: ${expectedContent}`,
      );
    const badgeAudit = (
      await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const probe = document.createElement('span');
          probe.className = 'text-foreground';
          document.body.append(probe);
          const neutral = getComputedStyle(probe).color;
          probe.remove();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const rgba = (color) => {
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, 1, 1);
            return [...ctx.getImageData(0, 0, 1, 1).data];
          };
          const badges = [...document.querySelectorAll('[data-slot="badge"]')];
          const failures = [];
          for (const badge of badges) {
            const style = getComputedStyle(badge);
            const localProbe = document.createElement('span');
            localProbe.className = 'text-foreground';
            badge.parentElement.append(localProbe);
            const labelColor = getComputedStyle(localProbe).color;
            localProbe.remove();
            const dots = badge.querySelectorAll('[data-slot="badge-dot"]');
            const errors = [];
            if (badge.dataset.appearance !== 'tinted') errors.push('missing platform appearance');
            if ([style.borderTopWidth, style.borderBottomWidth, style.borderLeftWidth, style.borderRightWidth].some(w => w !== '0px')) errors.push('visible border');
            if (style.color !== labelColor) errors.push('accented label text');
            const labels = [...badge.querySelectorAll('*')].filter(el => [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim()));
            if (labels.some(el => getComputedStyle(el).color !== labelColor)) errors.push('accented nested label text');
            if (dots.length !== 1) errors.push('expected one dot, got ' + dots.length);
            if (dots.length === 1) {
              const bg = rgba(style.backgroundColor);
              const dot = rgba(getComputedStyle(dots[0]).backgroundColor);
              if (bg[3] < 20 || bg[3] > 42) errors.push('background is not a subtle tint');
              if (bg.slice(0, 3).some((c, i) => Math.abs(c - dot[i]) > 6)) errors.push('background does not match dot');
            }
            if (errors.length) failures.push({ label: badge.textContent.trim(), errors });
          }
          for (const control of document.querySelectorAll('[data-badge-control="tinted"]')) {
            const style = getComputedStyle(control);
            if (style.borderTopWidth !== '0px' || style.color !== neutral) failures.push({ label: control.textContent.trim(), errors: ['inconsistent status control'] });
          }
          return { count: badges.length, failures };
        })()`,
        returnByValue: true,
      })
    ).result.value;
    if (!badgeAudit || badgeAudit.failures.length)
      throw new Error(`Badge appearance failed at ${route}: ${JSON.stringify(badgeAudit)}`);
    if (route.includes('tab=run-history')) {
      const repeatedProgress = (
        await cdp.send('Runtime.evaluate', {
          expression: `!!document.querySelector('main [data-slot="sync-summary-header"]')`,
          returnByValue: true,
        })
      ).result.value;
      if (repeatedProgress)
        throw new Error(
          'Run history still renders the overview progress summary',
        );
    }
    if (route === '/super-admin/organisations/org-1/projects') {
      for (const width of [375, 768, 1440]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        });
        await wait(150);
        const header = (
          await cdp.send('Runtime.evaluate', {
            expression: `(() => { const h = document.querySelector('main input[aria-label="Search projects"]')?.closest('header'); const link = document.querySelector('main a[href="/super-admin/organisations/org-1/projects/project-1"]'); return { separate: !!h && !!link && !h.contains(link), create: !!h && [...h.querySelectorAll('button')].some(b => b.textContent.includes('Create Project')), overflow: document.documentElement.scrollWidth > innerWidth + 1 }; })()`,
            returnByValue: true,
          })
        ).result.value;
        if (!header.separate || !header.create || header.overflow)
          throw new Error(
            `Project directory layout failed at ${width}px: ${JSON.stringify(header)}`,
          );
        if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
          const shot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `project-directory-${width}.png`,
            ),
            Buffer.from(shot.data, 'base64'),
          );
        }
        await cdp.send('Runtime.evaluate', {
          expression: `[...document.querySelectorAll('main button')].find(b => b.textContent.includes('Create Project')).click()`,
        });
        for (let attempt = 0; attempt < 40; attempt++) {
          const ready = (
            await cdp.send('Runtime.evaluate', {
              expression: `!!document.querySelector('[role="dialog"] #source-platform-servicetitan')`,
              returnByValue: true,
            })
          ).result.value;
          if (ready) break;
          await wait(100);
        }
        const dialog = (
          await cdp.send('Runtime.evaluate', {
            expression: `(() => { const d = document.querySelector('[role="dialog"]'); const b = d?.getBoundingClientRect(); return { organisation: d?.textContent.includes('Test Organisation'), fits: b && b.left >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1, overflow: d && d.scrollWidth > d.clientWidth + 1, bodyOverflow: d?.querySelector('form')?.scrollWidth > d?.querySelector('form')?.clientWidth + 1 }; })()`,
            returnByValue: true,
          })
        ).result.value;
        if (
          !dialog.organisation ||
          !dialog.fits ||
          dialog.overflow ||
          dialog.bodyOverflow
        )
          throw new Error(
            `Project create dialog layout failed at ${width}px: ${JSON.stringify(dialog)}`,
          );
        if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
          const shot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `project-create-${width}.png`,
            ),
            Buffer.from(shot.data, 'base64'),
          );
        }
        if (width < 1440) {
          await cdp.send('Runtime.evaluate', {
            expression: `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'Cancel').click()`,
          });
          await wait(150);
        }
      }
      await cdp.send('Runtime.evaluate', {
        expression: `(() => { const input = document.getElementById('sa-project-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Browser-created project'); input.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('source-platform-servicetitan').click(); document.getElementById('sa-project-two-way').click(); })()`,
      });
      await wait(100);
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'Create Project').click()`,
      });
      let created = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        created = (
          await cdp.send('Runtime.evaluate', {
            expression: `location.pathname === '/super-admin/organisations/org-1/projects/project-1' && !document.querySelector('[role="dialog"]')`,
            returnByValue: true,
          })
        ).result.value;
        if (created) break;
        await wait(100);
      }
      if (
        !created ||
        projectCreates.length !== 1 ||
        projectCreates[0].name !== 'Browser-created project' ||
        projectCreates[0].syncMode !== 'two_way' ||
        projectCreates[0].sourcePlatformId !== 'servicetitan' ||
        projectCreates[0].destPlatformId !== 'hubspot' ||
        'organisationId' in projectCreates[0] ||
        'bypass' in projectCreates[0]
      )
        throw new Error('Scoped project creation or navigation failed');
    }
    if (route.endsWith('project-1?tab=connections')) {
      if (
        requests
          .slice(requestStart)
          .some((request) => /^(POST|PATCH|PUT|DELETE) \/api\//.test(request))
      )
        throw new Error('Connection page mutated before operator interaction');
      const waitForExpression = async (expression) => {
        for (let i = 0; i < 60; i++) {
          const result = await cdp.send('Runtime.evaluate', {
            expression,
            returnByValue: true,
          });
          if (result.result?.value) return;
          await wait(100);
        }
        throw new Error(`Connection flow timed out: ${expression}`);
      };
      await waitForExpression(
        `!![...document.querySelectorAll('main button')].find(b => b.textContent.includes('Connect ServiceTitan'))`,
      );
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('main button')].find(b => b.textContent.includes('Connect ServiceTitan')).click()`,
      });
      await waitForExpression(
        `!!document.querySelector('[role="dialog"] input[placeholder="Enter your client ID"]')`,
      );
      await cdp.send('Runtime.evaluate', {
        expression: `(() => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const [placeholder, value] of [['Enter your client ID', 'fixture-client'], ['Enter your client secret', 'fixture-secret'], ['Enter your application key', 'fixture-key'], ['e.g. 1234567', '1234']]) { const el = document.querySelector('input[placeholder="' + placeholder + '"]'); set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); } })()`,
      });
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'Connect').click()`,
      });
      await waitForExpression(
        `!document.querySelector('[role="dialog"]') && !![...document.querySelectorAll('main button')].find(b => b.textContent.includes('Connect HubSpot') && !b.disabled)`,
      );
      const sourceAction = connectionActions.find(
        (action) =>
          action.method === 'POST' && action.path.endsWith('/connections'),
      );
      if (
        !sourceAction ||
        sourceAction.body.platformId !== 'servicetitan' ||
        'status' in sourceAction.body ||
        'organisationId' in sourceAction.body
      )
        throw new Error(
          'Source connection did not use the scoped credential contract',
        );
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('main button')].find(b => b.textContent.includes('Connect HubSpot')).click()`,
      });
      await waitForExpression(
        `location.search === '?tab=connections' && !![...document.querySelectorAll('main button')].find(b => b.textContent === 'Reconnect') && !document.querySelector('[role="dialog"]')`,
      );
      if (
        !connectionActions.some(
          (action) =>
            action.path.endsWith('/hubspot/oauth') &&
            action.method === 'POST' &&
            action.body.environment === 'sandbox',
        )
      )
        throw new Error('HubSpot did not start scoped OAuth');
      for (const width of [375, 768, 1440]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        });
        await wait(150);
        const fits = (
          await cdp.send('Runtime.evaluate', {
            expression: `(() => { const env = document.querySelector('[data-slot="card-header"] [data-slot="dropdown-menu-trigger"]'); const r = env?.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector('a[href$="?tab=connections"][aria-current="page"]') && r && r.left >= 0 && r.right <= innerWidth; })()`,
            returnByValue: true,
          })
        ).result.value;
        if (!fits)
          throw new Error(
            `Project Connections overflow or inactive navigation at ${width}px`,
          );
        if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
          const shot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: true,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `project-connections-${width}.png`,
            ),
            Buffer.from(shot.data, 'base64'),
          );
        }
      }
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('main button')].find(b => b.textContent === 'Reconnect').click()`,
      });
      await waitForExpression(
        `location.search === '?tab=connections' && !![...document.querySelectorAll('main button')].find(b => b.textContent === 'Reconnect')`,
      );
      if (
        !connectionActions.some((action) =>
          action.path.endsWith('/hubspot-connection/hubspot/reconnect'),
        )
      )
        throw new Error('HubSpot reconnect used an incorrect endpoint');
      await cdp.send('Runtime.evaluate', {
        expression: `document.querySelector('button[aria-label="Retest HubSpot"]').click()`,
      });
      await waitForExpression(
        `!!document.querySelector('button[aria-label="Retest HubSpot"]:not(:disabled)')`,
      );
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('main button')].filter(b => b.textContent === 'Disconnect').at(-1).click()`,
      });
      await waitForExpression(
        `!!document.getElementById('lifecycle-name-confirm')`,
      );
      await cdp.send('Runtime.evaluate', {
        expression: `(() => { for (const [id, value, ctor] of [['lifecycle-name-confirm', 'Scoped project', HTMLInputElement], ['lifecycle-reason', 'Customer requested reconnection', HTMLTextAreaElement]]) { const el = document.getElementById(id); Object.getOwnPropertyDescriptor(ctor.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); } })()`,
      });
      await cdp.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'Disconnect').click()`,
      });
      await waitForExpression(
        `!document.querySelector('[role="dialog"]') && !![...document.querySelectorAll('main button')].find(b => b.textContent.includes('Connect HubSpot'))`,
      );
      if (
        !connectionActions.some(
          (action) =>
            action.method === 'DELETE' &&
            action.body.confirmation === 'Scoped project' &&
            action.body.reason === 'Customer requested reconnection',
        )
      )
        throw new Error(
          'Disconnect confirmation was not sent to the scoped API',
        );
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    if (route === '/super-admin/sync-operations') {
      const baselineStreams = requests.filter((request) =>
        request.includes('/sync-operations/runs/'),
      ).length;
      if (baselineStreams)
        throw new Error('Run detail subscribed before opening a drawer');
      for (const width of [375, 768, 1440]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        });
        await wait(150);
        const checks = (
          await cdp.send('Runtime.evaluate', {
            expression: `(() => {
              const card = document.querySelector('[data-sync-run-card]');
              const identity = card.querySelector('[data-slot="monitor-run-identity"]').getBoundingClientRect();
              const progress = card.querySelector('[data-slot="monitor-run-progress"]').getBoundingClientRect();
              const actions = card.querySelector('[data-slot="monitor-run-actions"]').getBoundingClientRect();
              return {
                overflow: document.documentElement.scrollWidth > innerWidth,
                actions: Array.from(document.querySelectorAll('main button')).filter(button => /pause|resume|stop|disable|cancel/i.test(button.textContent)).length,
                cards: document.querySelectorAll('[data-sync-run-card]').length,
                tables: document.querySelectorAll('main table').length,
                progressHeight: card.querySelector('[role="progressbar"]').getBoundingClientRect().height,
                batchVisible: document.querySelector('main').innerText.includes('Current batch'),
                horizontal: identity.right <= progress.left && progress.right <= actions.left && Math.abs(identity.y + identity.height / 2 - progress.y - progress.height / 2) < 1,
                headerHeight: card.querySelector('[data-slot="monitor-run-header"]').getBoundingClientRect().height,
                titleWidth: card.querySelector('h3').getBoundingClientRect().width,
                rawTrigger: card.innerText.includes('1a925122'),
                ownership: card.innerText.includes('Organisation:') && card.innerText.includes('Project:'),
                headerControls: !!document.querySelector('header input[aria-label="Search by integration ID"]') && !!document.querySelector('header [aria-label="Run origin"]') && !!document.querySelector('header [aria-label="Sort sync runs"]'),
                flatActivity: !card.closest('[data-slot="card"]') && !document.querySelector('[aria-label="Sync activity view"]').closest('[data-slot="card"]'),
                heading: document.querySelector('main h1')?.textContent.includes('Platform sync activity'),
                removedDecorations: !/refreshes about every|Snapshot |Queue active|Retained failures/.test(document.querySelector('main').innerText),
                resourceCards: document.querySelectorAll('[data-resource-card]').length,
                resourceLayout: Array.from(document.querySelectorAll('[data-resource-card]')).every(resource => !resource.parentElement.closest('[data-slot="card"]') && !!(resource.compareDocumentPosition(document.querySelector('main h1')) & Node.DOCUMENT_POSITION_FOLLOWING)),
                defaultTabs: document.querySelector('[aria-label="Sync activity view"]').dataset.variant === 'default',
                statusFilter: !!document.querySelector('header [aria-label="Run status"]'),
              };
            })()`,
            returnByValue: true,
          })
        ).result.value;
        if (
          checks.overflow ||
          checks.actions ||
          checks.cards !== 1 ||
          checks.tables ||
          checks.progressHeight !== 4 ||
          checks.batchVisible ||
          checks.rawTrigger ||
          checks.titleWidth < 40 ||
          !checks.ownership ||
          !checks.headerControls ||
          !checks.flatActivity ||
          !checks.heading ||
          !checks.removedDecorations ||
          checks.resourceCards !== 2 ||
          !checks.resourceLayout ||
          !checks.defaultTabs ||
          !checks.statusFilter ||
          (width === 1440 && (!checks.horizontal || checks.headerHeight > 80))
        )
          throw new Error(`Sync monitor layout/actions failed at ${width}px`);
        if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
          const headerBounds = (
            await cdp.send('Runtime.evaluate', {
              expression: `(() => { const r = document.querySelector('input[aria-label="Search by integration ID"]').closest('header').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`,
              returnByValue: true,
            })
          ).result.value;
          const headerScreenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            clip: headerBounds,
            captureBeyondViewport: true,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `sync-management-header-${width}.png`,
            ),
            Buffer.from(headerScreenshot.data, 'base64'),
          );
          const bounds = (
            await cdp.send('Runtime.evaluate', {
              expression: `(() => { const r = document.querySelector('[data-sync-run-card]').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`,
              returnByValue: true,
            })
          ).result.value;
          const cardScreenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            clip: bounds,
            captureBeyondViewport: true,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `sync-run-header-${width}.png`,
            ),
            Buffer.from(cardScreenshot.data, 'base64'),
          );
          const screenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `sync-operations-${width}.png`,
            ),
            Buffer.from(screenshot.data, 'base64'),
          );
        }
      }
      await cdp.send('Runtime.evaluate', {
        expression: `document.querySelector('button[aria-label="View details for Scoped job"]').click()`,
      });
      await wait(600);
      const drawer = (
        await cdp.send('Runtime.evaluate', {
          expression: `({ open: !!document.querySelector('[role="dialog"]'), text: document.querySelector('[role="dialog"]')?.innerText })`,
          returnByValue: true,
        })
      ).result.value;
      if (
        !drawer.open ||
        !drawer.text?.includes('Sync run progress') ||
        !drawer.text?.includes('25% complete')
      )
        throw new Error('Sync monitor drawer did not open');
      for (const width of [375, 768, 1440]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        });
        await wait(100);
        const bounds = (
          await cdp.send('Runtime.evaluate', {
            expression: `(() => { const dialog = document.querySelector('[role="dialog"]'); const rect = dialog.getBoundingClientRect(); const summary = dialog.querySelector('[data-embedded="true"]'); return { fits: rect.left >= 0 && rect.right <= innerWidth + 1, batch: dialog.querySelector('[role="progressbar"][aria-label="Current batch progress"]')?.getAttribute('aria-valuenow'), plain: !!summary && !summary.closest('[data-slot="card"]'), noClose: !!summary && !Array.from(summary.querySelectorAll('button')).some(button => button.textContent.trim() === 'Close') }; })()`,
            returnByValue: true,
          })
        ).result.value;
        if (
          !bounds.fits ||
          bounds.batch !== '25' ||
          !bounds.plain ||
          !bounds.noClose
        )
          throw new Error(
            `Monitor drawer or batch progress failed at ${width}px`,
          );
        if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
          const screenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `sync-operations-drawer-${width}.png`,
            ),
            Buffer.from(screenshot.data, 'base64'),
          );
        }
      }
      if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
        const screenshot = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        });
        await writeFile(
          join(
            process.env.SUPER_ADMIN_SCREENSHOT_DIR,
            'sync-operations-drawer.png',
          ),
          Buffer.from(screenshot.data, 'base64'),
        );
      }
      await cdp.send('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('[role="dialog"] button')).find(button => button.textContent.trim() === 'Close').click()`,
      });
      await wait(300);
      await cdp.send('Runtime.evaluate', {
        expression: `document.querySelector('[aria-label="Run status"]').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}))`,
      });
      await wait(100);
      await cdp.send('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('[role="option"]')).find(option => option.textContent.trim() === 'Failed').click()`,
      });
      await wait(400);
      const filteredEmpty = (
        await cdp.send('Runtime.evaluate', {
          expression: `({ filtered: document.querySelector('main').innerText.includes('No syncs match these filters'), overflow: document.documentElement.scrollWidth > innerWidth })`,
          returnByValue: true,
        })
      ).result.value;
      if (
        !filteredEmpty.filtered ||
        filteredEmpty.overflow ||
        !monitorQueries.some(
          (request) =>
            request.includes('/sync-operations/recent?') &&
            request.includes('status=failed'),
        )
      )
        throw new Error('Filtered sync empty state/status request failed');
      await cdp.send('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('main button')).find(button => button.textContent.trim() === 'Clear filters').click()`,
      });
      await wait(300);
      monitorNoActive = true;
      await cdp.send('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('[role="tab"]')).find(tab => tab.textContent.trim() === 'Active runs').dispatchEvent(new MouseEvent('mousedown', {bubbles: true, button: 0}))`,
      });
      await wait(300);
      await cdp.send('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('main button')).find(button => button.textContent.trim() === 'Refresh').click()`,
      });
      await wait(400);
      const idle = (
        await cdp.send('Runtime.evaluate', {
          expression: `document.querySelector('main').innerText.includes('No syncs are running right now')`,
          returnByValue: true,
        })
      ).result.value;
      if (!idle) throw new Error('Idle sync state did not appear');
      if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
        for (const width of [375, 1440]) {
          await cdp.send('Emulation.setDeviceMetricsOverride', {
            width,
            height: 900,
            deviceScaleFactor: 1,
            mobile: width < 768,
          });
          await wait(100);
          const bounds = (
            await cdp.send('Runtime.evaluate', {
              expression: `(() => { const r = document.querySelector('[aria-label="Sync activity"]').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`,
              returnByValue: true,
            })
          ).result.value;
          const screenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            clip: bounds,
            captureBeyondViewport: true,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `sync-idle-${width}.png`,
            ),
            Buffer.from(screenshot.data, 'base64'),
          );
        }
      }
      monitorNoActive = false;
    }
    if (route.startsWith('/super-admin/overview')) {
      if (
        requests
          .slice(requestStart)
          .some((request) =>
            request.includes('/platform/analytics/organisations'),
          )
      )
        throw new Error('Overview requested removed organisation analytics');
      if (state.search.includes('view='))
        throw new Error('Overview view parameter should be removed');
      if (/Collections|Organisation economics/.test(state.mainText))
        throw new Error('Removed Analytics sections are still rendered');
      const obsoleteControls = await cdp.send('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('main button, main a')).filter(el => /^(Summary|Analytics|Classic view|Details)$/.test(el.textContent.trim()) || el.getAttribute('href')?.includes('view=')).map(el => el.textContent)`,
        returnByValue: true,
      });
      if (obsoleteControls.result.value.length)
        throw new Error('Removed overview navigation is still rendered');
      if (
        !state.mainText.includes('Processing demand') ||
        !state.mainText.includes('Queue health')
      )
        throw new Error('Platform overview sections are missing');
      for (const width of [375, 768, 1440]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        });
        await wait(100);
        const overflow = await cdp.send('Runtime.evaluate', {
          expression:
            'document.documentElement.scrollWidth > window.innerWidth',
          returnByValue: true,
        });
        if (overflow.result.value)
          throw new Error(`Platform analytics overflows at ${width}px`);
        if (route === '/super-admin/overview') {
          await cdp.send('Runtime.evaluate', {
            expression: `document.querySelector('button[aria-label="Choose date range"]').click()`,
          });
          await wait(200);
          const picker = await cdp.send('Runtime.evaluate', {
            expression: `(() => { const el = document.querySelector('[role="dialog"][aria-label="Choose reporting dates"]'); if (!el) return null; const rect = el.getBoundingClientRect(); return {clip: {x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height, scale: 1}, months: el.querySelectorAll('.rdp-month').length, hasNativeInput: !!el.querySelector('input[type="date"]'), fits: rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1}; })()`,
            returnByValue: true,
          });
          if (
            !picker.result.value?.fits ||
            picker.result.value.hasNativeInput ||
            picker.result.value.months !== (width < 768 ? 1 : 2)
          )
            throw new Error(
              `Range calendar layout is incorrect at ${width}px: ${JSON.stringify(picker.result.value)}`,
            );
          if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
            const screenshot = await cdp.send('Page.captureScreenshot', {
              format: 'png',
              captureBeyondViewport: true,
              clip: picker.result.value.clip,
            });
            await writeFile(
              join(
                process.env.SUPER_ADMIN_SCREENSHOT_DIR,
                `date-range-${width}.png`,
              ),
              Buffer.from(screenshot.data, 'base64'),
            );
          }
          await cdp.send('Runtime.evaluate', {
            expression: `Array.from(document.querySelectorAll('[role="dialog"] button')).find(button => button.textContent.trim() === 'Cancel').click()`,
          });
          await wait(100);
        }
        if (process.env.SUPER_ADMIN_SCREENSHOT_DIR) {
          const screenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              `platform-${route.includes('analytics') ? 'legacy-url' : 'summary'}-${width}.png`,
            ),
            Buffer.from(screenshot.data, 'base64'),
          );
          if (route === '/super-admin/overview') {
            const bounds = await cdp.send('Runtime.evaluate', {
              expression:
                '(() => { const rect = document.querySelector(\'[aria-labelledby="overview-attention-title"]\').getBoundingClientRect(); return {x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height, scale: 1}; })()',
              returnByValue: true,
            });
            const attentionScreenshot = await cdp.send(
              'Page.captureScreenshot',
              {
                format: 'png',
                captureBeyondViewport: true,
                clip: bounds.result.value,
              },
            );
            await writeFile(
              join(
                process.env.SUPER_ADMIN_SCREENSHOT_DIR,
                `needs-attention-${width}.png`,
              ),
              Buffer.from(attentionScreenshot.data, 'base64'),
            );
          }
        }
      }
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    if (
      process.env.SUPER_ADMIN_SCREENSHOT_DIR &&
      (route === '/super-admin/organisations/org-1/overview' ||
        route === '/super-admin/organisations/org-1/projects/project-1' ||
        route ===
          '/super-admin/organisations/org-1/projects/project-1/jobs/job-1')
    ) {
      const name = route.endsWith('/overview')
        ? 'organisation-overview'
        : route.endsWith('job-1')
          ? 'job'
          : 'project';
      for (const [viewport, width, height] of [
        ['desktop', 1440, 900],
        ['mobile', 390, 844],
      ]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: viewport === 'mobile',
        });
        await wait(150);
        const screenshot = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        });
        await writeFile(
          join(
            process.env.SUPER_ADMIN_SCREENSHOT_DIR,
            `${name}-${viewport}.png`,
          ),
          Buffer.from(screenshot.data, 'base64'),
        );
        if (name === 'organisation-overview' && viewport === 'mobile') {
          await cdp.send('Runtime.evaluate', {
            expression: 'window.scrollTo(0, 600)',
          });
          await wait(150);
          const lowerScreenshot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false,
          });
          await writeFile(
            join(
              process.env.SUPER_ADMIN_SCREENSHOT_DIR,
              'organisation-overview-mobile-lower.png',
            ),
            Buffer.from(lowerScreenshot.data, 'base64'),
          );
          await cdp.send('Runtime.evaluate', {
            expression: 'window.scrollTo(0, 0)',
          });
        }
        if (name === 'job' && viewport === 'mobile') {
          await cdp.send('Runtime.evaluate', {
            expression: 'window.scrollTo(0, 500)',
          });
          await wait(200);
          const sticky = (
            await cdp.send('Runtime.evaluate', {
              expression:
                '({ stuck: document.querySelector("[data-slot=sticky-detail-header]")?.dataset.stuck, top: document.querySelector("[data-slot=sticky-detail-header]")?.getBoundingClientRect().top, scrollY: window.scrollY })',
              returnByValue: true,
            })
          ).result.value;
          if (sticky.scrollY < 100 || sticky.stuck !== 'true' || sticky.top < 0)
            throw new Error(
              `Context card did not stay sticky on mobile: ${JSON.stringify(sticky)}`,
            );
          await cdp.send('Runtime.evaluate', {
            expression: 'window.scrollTo(0, 0)',
          });
        }
      }
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    if (
      route.startsWith('/super-admin/organisations/org-1/projects/project-1') &&
      !projectConnectionView
    ) {
      const mutations = requests
        .slice(requestStart)
        .filter((request) => /^(POST|PATCH|PUT|DELETE) \/api\//.test(request));
      if (mutations.length)
        throw new Error(
          `Project detail mutated on load: ${mutations.join(', ')}`,
        );
    }
    if (route === '/super-admin/organisations/org-1/projects/project-1') {
      await cdp.send('Runtime.evaluate', {
        expression:
          'Array.from(document.querySelectorAll("main button")).find((button) => button.textContent?.includes("Create Sync Flow"))?.click()',
      });
      let popupOpen = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        popupOpen = Boolean(
          (
            await cdp.send('Runtime.evaluate', {
              expression:
                'document.body.innerText.includes("Create New Sync Job")',
              returnByValue: true,
            })
          ).result.value,
        );
        if (popupOpen) break;
        await wait(100);
      }
      if (!popupOpen)
        throw new Error('Create Sync Flow did not open the existing job popup');
      if (
        !requests
          .slice(requestStart)
          .some((request) =>
            request.includes(
              '/api/super-admin/organisations/org-1/projects/project-1/discovery/hubspot/objects',
            ),
          )
      )
        throw new Error('Create popup did not use scoped object discovery');
    }
    if (
      route ===
      '/super-admin/organisations/org-1/projects/project-1?tab=settings'
    ) {
      const settingsNavigation = (
        await cdp.send('Runtime.evaluate', {
          expression: `(() => {
            const region = document.querySelector('main [aria-label="Project settings"]');
            const links = [...region?.querySelectorAll('aside nav a') ?? []];
            const labels = links.map(link => link.textContent.trim());
            const content = region?.querySelector('[aria-label="Project settings content"]');
            return ['General', 'Bulk Scheduler', 'Associations', 'Environments'].every(label => labels.includes(label))
              && links.some(link => link.getAttribute('aria-current') === 'page' && link.textContent.trim() === 'General')
              && !!content?.querySelector('#sa-project-name')
              && !!content?.querySelector('#sa-project-description');
          })()`,
          returnByValue: true,
        })
      ).result.value;
      if (!settingsNavigation)
        throw new Error(
          'Project Settings is missing section navigation or its general settings form',
        );
    }
    if (
      process.env.SCREENSHOT_DIR &&
      (route === '/super-admin/organisations/org-1/projects/project-1' ||
        route ===
          '/super-admin/organisations/org-1/projects/project-1?tab=settings')
    ) {
      const screenshotName = route.includes('tab=settings')
        ? 'project-settings'
        : 'project-detail';
      const desktop = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      await writeFile(
        `${process.env.SCREENSHOT_DIR}/${screenshotName}-desktop.png`,
        Buffer.from(desktop.data, 'base64'),
      );
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await wait(150);
      const mobile = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      await writeFile(
        `${process.env.SCREENSHOT_DIR}/${screenshotName}-mobile.png`,
        Buffer.from(mobile.data, 'base64'),
      );
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    if (route === '/super-admin/organisations/org-1/projects') {
      // Detail links are checked at every viewport before the create flow navigates.
      if (
        !state.mainText.includes('Association rules') ||
        !state.mainText.includes('Migration')
      )
        throw new Error('Project support tools are missing from the directory');
    }
    if (
      route === '/super-admin/users' &&
      state.mainText.includes('admin@example.test')
    )
      throw new Error('Super Admin appeared in the tenant Users tab');
    if (
      route.includes('super-admins') &&
      state.mainText.includes('tenant@example.test')
    )
      throw new Error('Tenant user appeared in the Super Admins tab');
    if (
      (route === '/super-admin/users' || route.includes('super-admins')) &&
      state.mainText.includes('Cards')
    )
      throw new Error('People directory still offers card view');
    if (
      process.env.SCREENSHOT_DIR &&
      (route === '/super-admin/users' ||
        route === '/super-admin/users?tab=super-admins')
    ) {
      await wait(500);
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      const filename =
        route === '/super-admin/users' ? 'users.png' : 'super-admins.png';
      await writeFile(
        `${process.env.SCREENSHOT_DIR}/${filename}`,
        Buffer.from(data, 'base64'),
      );
    }
    if (route === '/super-admin/organisations') {
      if (!state.mainText.includes('View organisation'))
        throw new Error('Organisation card view was not shown by default');
      if (process.env.SCREENSHOT_DIR) {
        const { data } = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        });
        await writeFile(
          `${process.env.SCREENSHOT_DIR}/organisations-card.png`,
          Buffer.from(data, 'base64'),
        );
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: 390,
          height: 844,
          deviceScaleFactor: 1,
          mobile: true,
        });
        await wait(150);
        const mobile = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        });
        await writeFile(
          `${process.env.SCREENSHOT_DIR}/organisations-card-mobile.png`,
          Buffer.from(mobile.data, 'base64'),
        );
        const mobileOverflow = await cdp.send('Runtime.evaluate', {
          expression:
            'document.documentElement.scrollWidth > window.innerWidth',
          returnByValue: true,
        });
        if (mobileOverflow.result.value)
          throw new Error(
            'Organisation directory overflows the mobile viewport',
          );
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: 768,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await wait(150);
        const tablet = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        });
        await writeFile(
          `${process.env.SCREENSHOT_DIR}/organisations-card-tablet.png`,
          Buffer.from(tablet.data, 'base64'),
        );
        const tabletOverflow = await cdp.send('Runtime.evaluate', {
          expression:
            'document.documentElement.scrollWidth > window.innerWidth',
          returnByValue: true,
        });
        if (tabletOverflow.result.value)
          throw new Error(
            'Organisation directory overflows the tablet viewport',
          );
        await cdp.send('Emulation.clearDeviceMetricsOverride');
        await wait(150);
      }
      await cdp.send('Runtime.evaluate', {
        expression:
          'document.querySelector("main [aria-label=\\"List view\\"]")?.click()',
      });
      let listVisible = false;
      for (let i = 0; i < 50; i++) {
        const result = await cdp.send('Runtime.evaluate', {
          expression:
            'Boolean(document.querySelector("main table") && document.querySelector("main table")?.innerText.includes("Test Organisation"))',
          returnByValue: true,
        });
        listVisible = result.result.value === true;
        if (listVisible) break;
        await wait(100);
      }
      if (!listVisible)
        throw new Error('Organisation list view did not render after toggle');
      await cdp.send('Runtime.evaluate', {
        expression:
          'Array.from(document.querySelectorAll("main table thead button")).find((button) => button.textContent?.includes("Organisation"))?.click()',
      });
      for (let i = 0; i < 50; i++) {
        if (
          organisationQueries.some((search) => search.includes('sortBy=name'))
        )
          break;
        await wait(100);
      }
      if (!organisationQueries.some((search) => search.includes('sortBy=name')))
        throw new Error('Organisation name sort did not reach the API');
      if (process.env.SCREENSHOT_DIR) {
        const { data } = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        });
        await writeFile(
          `${process.env.SCREENSHOT_DIR}/organisations-list.png`,
          Buffer.from(data, 'base64'),
        );
      }
    }
  }

  // The historical seeded operator still carries an organisation ID. It must
  // remain in the platform workspace until the separate identity migration.
  await cdp.send('Runtime.evaluate', {
    expression: "localStorage.setItem('accessToken', 'historical-test-token')",
  });
  await cdp.send('Page.navigate', {
    url: `http://127.0.0.1:${appPort}/super-admin/overview`,
  });
  let historicalShellVisible = false;
  for (let i = 0; i < 100; i++) {
    try {
      const state = (
        await cdp.send('Runtime.evaluate', {
          expression:
            '({ path: location.pathname, text: document.body.innerText })',
          returnByValue: true,
        })
      ).result.value;
      historicalShellVisible =
        state?.path === '/super-admin/overview' &&
        state.text.includes('Platform overview') &&
        state.text.includes('Audit log');
    } catch {
      /* navigation replaces the execution context */
    }
    if (historicalShellVisible && historicalMeSeen) break;
    await wait(100);
  }
  if (!historicalShellVisible || !historicalMeSeen)
    throw new Error(
      'Historical Super Admin fixture did not remain in the platform workspace',
    );

  const blocked = requests.filter((request) =>
    /^\w+ \/api\/(?:billing|notifications|organisations\/me|projects(?:\/|$)|jobs(?:\/|$)|events\/stream)/.test(
      request,
    ),
  );
  if (blocked.length)
    throw new Error(
      `Tenant requests from platform workspace: ${blocked.join(', ')}`,
    );
  const unclassified = requests.filter(
    (request) =>
      request !== 'GET /api/platforms' &&
      request !== 'OPTIONS /api/platforms' &&
      !/^\w+ \/api\/(?:auth\/|users(?:\/me)?$|super-admin\/)/.test(request),
  );
  if (unclassified.length)
    throw new Error(
      `Unclassified platform API requests: ${unclassified.join(', ')}`,
    );
  if (!requests.some((request) => request.includes('/api/auth/me')))
    throw new Error('No /auth/me request observed');
  if (
    !requests.some((request) =>
      request.includes('/api/super-admin/platform/overview'),
    )
  )
    throw new Error('No platform overview request observed');
  if (
    !organisationQueries.some((search) => search.includes('status=suspended'))
  )
    throw new Error('Organisation status deep link did not reach the API');
  if (
    !requests.some((request) =>
      request.includes('/api/super-admin/organisations/org-1/projects'),
    )
  )
    throw new Error(
      'No explicitly scoped organisation projects request observed',
    );
  for (const path of [
    '/api/users',
    '/api/super-admin/platform/super-admins',
    '/api/super-admin/organisations/org-1/projects/project-1/jobs/job-1',
    '/api/super-admin/organisations/org-1/activity',
    '/api/super-admin/organisations/org-1/billing/overview',
    '/api/super-admin/organisations/org-1/notes',
  ]) {
    if (!requests.some((request) => request.includes(path)))
      throw new Error(`Scoped workspace request missing: ${path}`);
  }
  console.log(
    `Platform network invariant passed (${requests.length} API requests, no tenant shell requests).`,
  );
} finally {
  socket?.close();
  if (browser?.exitCode === null) {
    await new Promise((done) => {
      browser.once('exit', done);
      browser.kill();
    });
  }
  await new Promise((done) => server?.close(done) ?? done());
  await rm(userDataDir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
