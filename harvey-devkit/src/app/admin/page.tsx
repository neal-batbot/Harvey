'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

type Org = {
  id: string;
  name: string;
  slug: string;
  plan?: string | null;
  maxUsers?: number | null;
  maxCredits?: number | null;
};

type AuthMode = 'session' | 'internal';

type CreditRecord = {
  id: string;
  userId?: string | null;
  organizationId?: string | null;
  transactionType?: string | null;
  transactionScene?: string | null;
  credits?: number | null;
  createdAt?: string | null;
};

type AuditRecord = {
  id: string;
  action: string;
  resourceType: string;
  organizationId?: string | null;
  actorUserId?: string | null;
  createdAt?: string | null;
};

type Entitlements = {
  organizationId: string;
  planCode: string;
  source?: 'subscription' | 'organization' | 'default' | 'legacy';
  maxUsers: number;
  includedCredits: number;
  creditPolicy: {
    consumeEnabled: boolean;
    hardLimit: number;
  };
  featureFlags: Record<string, boolean>;
};

type PlanRecord = {
  id: string;
  code: string;
  name: string;
  maxUsers: number;
  includedCredits: number;
  status: string;
};

async function readResponsePayload(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export default function AdminPage() {
  const [authMode, setAuthMode] = useState<AuthMode>('session');
  const [internalKey, setInternalKey] = useState('');
  const [internalUserId, setInternalUserId] = useState('dev-user-001');

  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [totalConsumed, setTotalConsumed] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgSlug, setNewOrgSlug] = useState('');
  const [newOrgPlan, setNewOrgPlan] = useState('pro');

  const [credits, setCredits] = useState<CreditRecord[]>([]);
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [grantUserId, setGrantUserId] = useState('dev-user-001');
  const [grantAmount, setGrantAmount] = useState('100');
  const [grantScene, setGrantScene] = useState('reward');

  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [plans, setPlans] = useState<PlanRecord[]>([]);

  const [auditAction, setAuditAction] = useState('');
  const [auditActorUserId, setAuditActorUserId] = useState('');

  const [editPlan, setEditPlan] = useState('');
  const [editMaxUsers, setEditMaxUsers] = useState('');
  const [editMaxCredits, setEditMaxCredits] = useState('');

  const buildHeaders = useCallback(function buildHeaders(): Record<string, string> {
    if (authMode !== 'internal') {
      return {};
    }

    const headers: Record<string, string> = {};
    const trimmedKey = internalKey.trim();
    const trimmedUserId = internalUserId.trim();
    if (trimmedKey) headers['x-harvey-internal-key'] = trimmedKey;
    if (trimmedUserId) headers['x-harvey-user-id'] = trimmedUserId;
    return headers;
  }, [authMode, internalKey, internalUserId]);

  const requestJson = useCallback(
    async function requestJson(path: string, init?: RequestInit): Promise<any> {
      const response = await fetch(path, {
        ...init,
        headers: {
          ...(init?.headers || {}),
          ...buildHeaders(),
        },
      });

      const payload = await readResponsePayload(response);
      if (!response.ok) {
        throw new Error(`${path} failed (${response.status}): ${JSON.stringify(payload)}`);
      }

      return payload;
    },
    [buildHeaders]
  );

  const runWithStatus = useCallback(
    async function runWithStatus<T>(
      fn: () => Promise<T>,
      fallbackMessage: string
    ): Promise<T | null> {
      setLoading(true);
      setError('');
      try {
        return await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : fallbackMessage);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const fetchOrganizations = useCallback(async function fetchOrganizations(): Promise<void> {
    const data = await runWithStatus(
      async () => requestJson('/api/admin/organizations'),
      'organizations request failed'
    );
    if (!data) return;

    const list: Org[] = data?.organizations ?? [];
    setOrgs(list);
    if (!selectedOrgId && list.length > 0) {
      setSelectedOrgId(list[0].id);
    }
  }, [requestJson, runWithStatus, selectedOrgId]);

  const fetchUsage = useCallback(async function fetchUsage(): Promise<void> {
    const query = selectedOrgId
      ? `/api/admin/usage?organizationId=${encodeURIComponent(selectedOrgId)}`
      : '/api/admin/usage';

    const data = await runWithStatus(
      async () => requestJson(query),
      'usage request failed'
    );
    if (!data) return;

    setTotalConsumed(Number(data?.totalConsumed || 0));
  }, [requestJson, runWithStatus, selectedOrgId]);

  const createOrganization = useCallback(
    async function createOrganization(event: FormEvent<HTMLFormElement>): Promise<void> {
      event.preventDefault();
      const body = {
        name: newOrgName.trim(),
        slug: newOrgSlug.trim(),
        plan: newOrgPlan.trim() || null,
      };

      const ok = await runWithStatus(async () => {
        await requestJson('/api/admin/organizations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        return true;
      }, 'create organization failed');

      if (!ok) return;
      setNewOrgName('');
      setNewOrgSlug('');
      await fetchOrganizations();
    },
    [fetchOrganizations, newOrgName, newOrgPlan, newOrgSlug, requestJson, runWithStatus]
  );

  const fetchCredits = useCallback(async function fetchCredits(): Promise<void> {
    const query = selectedOrgId
      ? `/api/admin/credits?organizationId=${encodeURIComponent(selectedOrgId)}&page=1&limit=20`
      : '/api/admin/credits?page=1&limit=20';

    const data = await runWithStatus(
      async () => requestJson(query),
      'credits request failed'
    );
    if (!data) return;

    setCredits(data?.records || []);
  }, [requestJson, runWithStatus, selectedOrgId]);

  const grantCredits = useCallback(
    async function grantCredits(event: FormEvent<HTMLFormElement>): Promise<void> {
      event.preventDefault();
      if (!selectedOrgId) {
        setError('select organization first');
        return;
      }

      const body = {
        userId: grantUserId.trim(),
        organizationId: selectedOrgId,
        credits: Number(grantAmount),
        scene: grantScene.trim() || 'reward',
      };

      const ok = await runWithStatus(async () => {
        await requestJson('/api/admin/credits', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        return true;
      }, 'grant credits failed');

      if (!ok) return;
      await fetchCredits();
    },
    [
      fetchCredits,
      grantAmount,
      grantScene,
      grantUserId,
      requestJson,
      runWithStatus,
      selectedOrgId,
    ]
  );

  const fetchAuditEvents = useCallback(async function fetchAuditEvents(): Promise<void> {
    const params = new URLSearchParams();
    params.set('page', '1');
    params.set('limit', '20');
    if (selectedOrgId) params.set('organizationId', selectedOrgId);
    if (auditAction.trim()) params.set('action', auditAction.trim());
    if (auditActorUserId.trim()) params.set('actorUserId', auditActorUserId.trim());

    const data = await runWithStatus(
      async () => requestJson(`/api/audit/events?${params.toString()}`),
      'audit request failed'
    );
    if (!data) return;

    setAudits(data?.records || []);
  }, [auditAction, auditActorUserId, requestJson, runWithStatus, selectedOrgId]);

  const fetchEntitlements = useCallback(async function fetchEntitlements(): Promise<void> {
    const query = selectedOrgId
      ? `/api/organization/entitlements?organizationId=${encodeURIComponent(selectedOrgId)}`
      : '/api/organization/entitlements';

    const data = await runWithStatus(
      async () => requestJson(query),
      'entitlements request failed'
    );
    if (!data) return;

    setEntitlements(data);
  }, [requestJson, runWithStatus, selectedOrgId]);

  const fetchPlans = useCallback(async function fetchPlans(): Promise<void> {
    const data = await runWithStatus(
      async () => requestJson('/api/admin/plans'),
      'plans request failed'
    );
    if (!data) return;

    setPlans(data?.plans || []);
  }, [requestJson, runWithStatus]);

  const selectedOrg = useMemo(
    () => orgs.find((org) => org.id === selectedOrgId) ?? null,
    [orgs, selectedOrgId]
  );

  useEffect(() => {
    if (!selectedOrg) return;

    setEditPlan(selectedOrg.plan || '');
    setEditMaxUsers(
      selectedOrg.maxUsers === null || typeof selectedOrg.maxUsers === 'undefined'
        ? ''
        : String(selectedOrg.maxUsers)
    );
    setEditMaxCredits(
      selectedOrg.maxCredits === null || typeof selectedOrg.maxCredits === 'undefined'
        ? ''
        : String(selectedOrg.maxCredits)
    );
  }, [selectedOrg]);

  const updateOrganizationPolicy = useCallback(
    async function updateOrganizationPolicy(): Promise<void> {
      if (!selectedOrgId) {
        setError('select organization first');
        return;
      }

      const body = {
        organizationId: selectedOrgId,
        plan: editPlan.trim() ? editPlan.trim() : null,
        maxUsers: editMaxUsers.trim() ? Number(editMaxUsers) : null,
        maxCredits: editMaxCredits.trim() ? Number(editMaxCredits) : null,
      };

      const ok = await runWithStatus(async () => {
        await requestJson('/api/admin/organizations', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        return true;
      }, 'update organization policy failed');

      if (!ok) return;
      await fetchOrganizations();
      await fetchEntitlements();
      await fetchAuditEvents();
    },
    [
      editMaxCredits,
      editMaxUsers,
      editPlan,
      fetchAuditEvents,
      fetchEntitlements,
      fetchOrganizations,
      requestJson,
      runWithStatus,
      selectedOrgId,
    ]
  );

  return (
    <main style={{ maxWidth: 980, margin: '32px auto', padding: 16, fontFamily: 'sans-serif' }}>
      <h1 style={{ margin: 0 }}>Admin Panel</h1>
      <p style={{ color: '#666' }}>Organizations, usage metrics, and admin operations.</p>

      <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Auth Mode</h3>
        <div style={{ display: 'flex', gap: 16, marginBottom: 10 }}>
          <label>
            <input
              type="radio"
              checked={authMode === 'session'}
              onChange={() => setAuthMode('session')}
            />{' '}
            Session Cookie
          </label>
          <label>
            <input
              type="radio"
              checked={authMode === 'internal'}
              onChange={() => setAuthMode('internal')}
            />{' '}
            Internal Header (dev)
          </label>
        </div>

        {authMode === 'internal' ? (
          <div style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
            <input
              placeholder="HARVEY_INTERNAL_API_KEY"
              value={internalKey}
              onChange={(e) => setInternalKey(e.target.value)}
              style={{ padding: 8 }}
            />
            <input
              placeholder="user id"
              value={internalUserId}
              onChange={(e) => setInternalUserId(e.target.value)}
              style={{ padding: 8 }}
            />
          </div>
        ) : null}
      </section>

      <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Organizations</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button onClick={fetchOrganizations} disabled={loading}>
            Refresh Organizations
          </button>
          <button onClick={fetchUsage} disabled={loading || orgs.length === 0}>
            Load Usage
          </button>
        </div>

        {orgs.length > 0 ? (
          <div style={{ marginBottom: 12 }}>
            <select
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              style={{ padding: 8, minWidth: 300 }}
            >
              {orgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.slug})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div style={{ color: '#666', marginBottom: 12 }}>No organizations loaded.</div>
        )}

        {selectedOrg ? (
          <div style={{ padding: 10, background: '#f8f8f8', borderRadius: 6 }}>
            <div>
              <b>Plan:</b> {selectedOrg.plan || '-'}
            </div>
            <div>
              <b>Max Users:</b> {selectedOrg.maxUsers ?? '-'}
            </div>
            <div>
              <b>Max Credits:</b> {selectedOrg.maxCredits ?? '-'}
            </div>
            <div>
              <b>Total Consumed Credits:</b> {totalConsumed ?? '-'}
            </div>
            <div style={{ display: 'grid', gap: 8, maxWidth: 360, marginTop: 10 }}>
              <input
                placeholder="plan code (free/pro/enterprise)"
                value={editPlan}
                onChange={(e) => setEditPlan(e.target.value)}
                style={{ padding: 8 }}
              />
              <input
                placeholder="max users"
                value={editMaxUsers}
                onChange={(e) => setEditMaxUsers(e.target.value)}
                style={{ padding: 8 }}
              />
              <input
                placeholder="max credits"
                value={editMaxCredits}
                onChange={(e) => setEditMaxCredits(e.target.value)}
                style={{ padding: 8 }}
              />
              <button onClick={updateOrganizationPolicy} disabled={loading}>
                Update Org Policy
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Create Organization</h3>
        <form onSubmit={createOrganization} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
          <input
            required
            placeholder="Organization Name"
            value={newOrgName}
            onChange={(e) => setNewOrgName(e.target.value)}
            style={{ padding: 8 }}
          />
          <input
            required
            placeholder="organization-slug"
            value={newOrgSlug}
            onChange={(e) => setNewOrgSlug(e.target.value)}
            style={{ padding: 8 }}
          />
          <input
            placeholder="plan (free/pro/enterprise)"
            value={newOrgPlan}
            onChange={(e) => setNewOrgPlan(e.target.value)}
            style={{ padding: 8 }}
          />
          <button type="submit" disabled={loading}>
            Create
          </button>
        </form>
      </section>

      <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Credits</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button onClick={fetchCredits} disabled={loading || !selectedOrgId}>
            Load Credits
          </button>
        </div>

        <form
          onSubmit={grantCredits}
          style={{ display: 'grid', gap: 8, maxWidth: 420, marginBottom: 12 }}
        >
          <input
            placeholder="Target User ID"
            value={grantUserId}
            onChange={(e) => setGrantUserId(e.target.value)}
            style={{ padding: 8 }}
          />
          <input
            placeholder="Credits"
            value={grantAmount}
            onChange={(e) => setGrantAmount(e.target.value)}
            style={{ padding: 8 }}
          />
          <input
            placeholder="Scene (reward/gift/...)"
            value={grantScene}
            onChange={(e) => setGrantScene(e.target.value)}
            style={{ padding: 8 }}
          />
          <button type="submit" disabled={loading || !selectedOrgId}>
            Grant Credits
          </button>
        </form>

        <div
          style={{
            maxHeight: 240,
            overflow: 'auto',
            background: '#fafafa',
            border: '1px solid #eee',
            borderRadius: 6,
            padding: 8,
          }}
        >
          {credits.length === 0 ? (
            <div style={{ color: '#666' }}>No credit records loaded.</div>
          ) : (
            credits.map((item) => (
              <div
                key={item.id}
                style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid #eee' }}
              >
                <b>{item.transactionType}</b> {item.credits} ({item.transactionScene || '-'})
                {' '}org={item.organizationId || '-'}
              </div>
            ))
          )}
        </div>
      </section>

      <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Audit</h3>
        <div style={{ display: 'grid', gap: 8, maxWidth: 420, marginBottom: 10 }}>
          <input
            placeholder="Action filter (e.g. credits.grant)"
            value={auditAction}
            onChange={(e) => setAuditAction(e.target.value)}
            style={{ padding: 8 }}
          />
          <input
            placeholder="Actor User ID filter"
            value={auditActorUserId}
            onChange={(e) => setAuditActorUserId(e.target.value)}
            style={{ padding: 8 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button onClick={fetchAuditEvents} disabled={loading}>
            Load Audit Events
          </button>
        </div>
        <div
          style={{
            maxHeight: 240,
            overflow: 'auto',
            background: '#fafafa',
            border: '1px solid #eee',
            borderRadius: 6,
            padding: 8,
          }}
        >
          {audits.length === 0 ? (
            <div style={{ color: '#666' }}>No audit events loaded.</div>
          ) : (
            audits.map((item) => (
              <div
                key={item.id}
                style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid #eee' }}
              >
                <b>{item.action}</b> {item.resourceType} org={item.organizationId || '-'}
                {' '}actor={item.actorUserId || '-'}
              </div>
            ))
          )}
        </div>
      </section>

      <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Entitlements</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button onClick={fetchEntitlements} disabled={loading}>
            Load Entitlements
          </button>
          <button onClick={fetchPlans} disabled={loading}>
            Load Plans
          </button>
        </div>
        <pre
          style={{
            margin: 0,
            background: '#fafafa',
            border: '1px solid #eee',
            borderRadius: 6,
            padding: 10,
            whiteSpace: 'pre-wrap',
          }}
        >
          {entitlements ? JSON.stringify(entitlements, null, 2) : 'No entitlements loaded.'}
        </pre>
        {plans.length > 0 ? (
          <pre
            style={{
              marginTop: 10,
              background: '#fafafa',
              border: '1px solid #eee',
              borderRadius: 6,
              padding: 10,
              whiteSpace: 'pre-wrap',
            }}
          >
            {JSON.stringify(plans, null, 2)}
          </pre>
        ) : null}
      </section>

      {error ? (
        <pre
          style={{
            marginTop: 16,
            background: '#fff3f3',
            border: '1px solid #ffd6d6',
            color: '#b00020',
            padding: 10,
            whiteSpace: 'pre-wrap',
          }}
        >
          {error}
        </pre>
      ) : null}
    </main>
  );
}
