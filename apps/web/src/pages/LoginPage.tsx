import { useState, type SyntheticEvent } from 'react';
import { ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';

export function LoginPage({ onBackToLanding }: { onBackToLanding?: () => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err: unknown) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to sign in. Please try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-aside">
        <div>
          {onBackToLanding && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginBottom: '2rem' }}
              onClick={onBackToLanding}
            >
              ← Back to Platform Overview
            </button>
          )}
          <h1>Kottravai Rural Manufacturing ERP</h1>
          <p style={{ color: '#e6d6ca', maxWidth: '46ch' }}>
            Central command console for sales orders, BOM material planning, cluster manufacturing,
            quality inspection, artisan payroll, and grounded AI analytics.
          </p>
          <ul>
            <li>Role-based least-privilege access across 7 operational roles</li>
            <li>Fail-closed cluster scoping for coordinators and field managers</li>
            <li>Authoritative movement ledger preventing negative stock</li>
            <li>Read-only Kottravai AI copilot with verified source references</li>
          </ul>
        </div>
        <div style={{ fontSize: '0.82rem', color: '#cbb8ac' }}>
          Kottravai Craft Supply Chain • Production Console
        </div>
      </section>

      <section className="login-main">
        <div className="login-card">
          <div className="brand-mark" style={{ marginBottom: '1.25rem' }}>
            <div className="brand-emblem" aria-hidden="true">
              K
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '1.1rem' }}>Workspace Sign In</strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Use your organizational ERP credentials
              </span>
            </div>
          </div>

          <AlertBanner kind="error" message={error} />

          <form
            onSubmit={(e) => {
              void handleSubmit(e);
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <label className="field">
                Work Email
                <input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="name@kottravai.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                  }}
                />
              </label>

              <label className="field">
                Password
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    style={{ flex: 1 }}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setShowPassword((prev) => !prev);
                    }}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              <button type="submit" className="btn" disabled={submitting}>
                {submitting ? 'Signing in...' : 'Sign In to Workspace'}
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
