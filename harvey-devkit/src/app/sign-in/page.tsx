'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';

type Mode = 'sign-in' | 'sign-up';

function normalizeCallback(raw: string | null) {
  if (!raw) return '/';
  try {
    const decoded = decodeURIComponent(raw);
    return decoded || '/';
  } catch {
    return raw;
  }
}

export default function SignInPage() {
  const params = useSearchParams();
  const callbackUrl = useMemo(
    () => normalizeCallback(params.get('callbackUrl')),
    [params]
  );

  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);

    const endpoint =
      mode === 'sign-in' ? '/api/auth/sign-in/email' : '/api/auth/sign-up/email';
    const payload: Record<string, string> = {
      email: email.trim(),
      password,
      callbackURL: callbackUrl,
    };
    if (mode === 'sign-up') {
      payload.name = name.trim() || email.split('@')[0] || 'User';
    }

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `${mode} failed (${response.status})`);
      }

      window.location.href = callbackUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : `${mode} failed`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ maxWidth: 420, margin: '48px auto', padding: 16, fontFamily: 'sans-serif' }}>
      <h1 style={{ marginBottom: 8 }}>{mode === 'sign-in' ? 'Sign In' : 'Create Account'}</h1>
      <p style={{ marginTop: 0, marginBottom: 16, color: '#666' }}>
        After authentication, you will return to desktop authorization.
      </p>

      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        {mode === 'sign-up' ? (
          <input
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            required
            style={{ padding: 10 }}
          />
        ) : null}

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
          style={{ padding: 10 }}
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          required
          style={{ padding: 10 }}
        />
        <button type="submit" disabled={loading} style={{ padding: 10 }}>
          {loading ? 'Please wait...' : mode === 'sign-in' ? 'Sign In' : 'Create Account'}
        </button>
      </form>

      <div style={{ marginTop: 12 }}>
        <button
          type="button"
          onClick={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
          style={{ background: 'transparent', border: 0, padding: 0, color: '#0a58ca', cursor: 'pointer' }}
        >
          {mode === 'sign-in' ? 'No account? Create one' : 'Already have an account? Sign in'}
        </button>
      </div>

      {error ? (
        <pre
          style={{
            marginTop: 12,
            padding: 10,
            background: '#fff3f3',
            border: '1px solid #ffd6d6',
            color: '#b00020',
            whiteSpace: 'pre-wrap',
          }}
        >
          {error}
        </pre>
      ) : null}
    </main>
  );
}
