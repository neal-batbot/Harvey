'use client';

import { FormEvent, useCallback, useMemo, useState } from 'react';

type Org = {
  id: string;
  name: string;
  slug: string;
  plan?: string | null;
  maxUsers?: number | null;
  maxCredits?: number | null;
};

type AuthMode = 'session' | 'internal';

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

  const buildHeaders = useCallback(() => {
    const headers: Record<string, string> = {};
    if (authMode === 'internal') {
      if (internalKey.trim()) headers['x-harvey-internal-key'] = internalKey.trim();
      if (internalUserId.trim()) headers['x-harvey-user-id'] = internalUserId.trim();
    }
    return headers;
  }, [authMode, internalKey, internalUserId]);

  const fetchOrganizations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/organizations', {
        headers: buildHeaders(),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`organizations failed (${res.status}): ${text}`);
      }
      const data = await res.json();
      const list: Org[] = data?.organizations ?? [];
      setOrgs(list);
      if (list.length > 0 && !selectedOrgId) {
        setSelectedOrgId(list[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'organizations request failed');
    } finally {
      setLoading(false);
    }
  }, [buildHeaders, selectedOrgId]);

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = selectedOrgId
        ? `/api/admin/usage?organizationId=${encodeURIComponent(selectedOrgId)}`
        : '/api/admin/usage';
      const res = await fetch(query, { headers: buildHeaders() });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`usage failed (${res.status}): ${text}`);
      }
      const data = await res.json();
      setTotalConsumed(Number(data?.totalConsumed || 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'usage request failed');
    } finally {
      setLoading(false);
    }
  }, [buildHeaders, selectedOrgId]);

  const createOrganization = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setLoading(true);
      setError('');
      try {
        const body = {
          name: newOrgName.trim(),
          slug: newOrgSlug.trim(),
          plan: newOrgPlan.trim() || null,
        };
        const res = await fetch('/api/admin/organizations', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...buildHeaders(),
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`create org failed (${res.status}): ${text}`);
        }
        setNewOrgName('');
        setNewOrgSlug('');
        await fetchOrganizations();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'create organization failed');
      } finally {
        setLoading(false);
      }
    },
    [buildHeaders, fetchOrganizations, newOrgName, newOrgPlan, newOrgSlug]
  );

  const selectedOrg = useMemo(
    () => orgs.find((org) => org.id === selectedOrgId) ?? null,
    [orgs, selectedOrgId]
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
