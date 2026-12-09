import { useState, type SyntheticEvent } from 'react';
import { ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';

export function LoginPage() {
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
      <section className="login-card">
        <h1 style={{ marginTop: 0 }}>Kottravai Rural ERP</h1>
        <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
          Sign in with your assigned organisational account.
        </p>

        <AlertBanner kind="error" message={error} />

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label className="field">
              Email
              <input
                type="email"
                required
                autoComplete="username"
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
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
