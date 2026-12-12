import { type SyntheticEvent, useState } from 'react';
import { ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { useToast } from '../components/ui/ToastProvider.tsx';
import {
  BrandMark,
  IconArrowRight,
  IconChevronLeft,
  IconEye,
  IconEyeOff,
  IconShield,
  IconSparkles,
} from '../components/ui/Icons.tsx';

export function LoginPage({ onBack }: { onBack?: () => void }) {
  const { login } = useAuth();
  const { pushToast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);

  async function handleSubmit(event: SyntheticEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-split">
      <aside className="auth-showcase" aria-label="Kottravai Brand Narrative">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <BrandMark size={36} />
          <div>
            <strong style={{ display: 'block', fontSize: '1.05rem', color: '#ffffff' }}>
              Kottravai Craft OS
            </strong>
            <span style={{ fontSize: '0.78rem', color: '#b9ada2' }}>
              Rural Manufacturing Enterprise Portal
            </span>
          </div>
        </div>

        <div className="auth-showcase-copy">
          <span
            className="lp-eyebrow"
            style={{
              background: 'rgba(255,255,255,0.1)',
              borderColor: 'rgba(255,255,255,0.18)',
              color: '#F4C977',
            }}
          >
            <IconSparkles size={13} /> Tamil Nadu Craft Clusters
          </span>
          <h1>Every Artisan Stitch, Batch Inspection &amp; Dispatch — Unified.</h1>
          <p>
            Coordinating Mathalampaarai coconut shell workshops, Surandai terracotta artisans, and
            Sankarankovil banana fiber hubs under real-time cluster-isolated governance.
          </p>
        </div>

        <div>
          <div className="auth-metrics-mini">
            <div className="auth-metric-box">
              <strong>Cluster-Safe</strong>
              <span>Strict tenant isolation by assigned workshop</span>
            </div>
            <div className="auth-metric-box">
              <strong>BOM Checked</strong>
              <span>Instant material shortage &amp; margin analysis</span>
            </div>
            <div className="auth-metric-box">
              <strong>AI Grounded</strong>
              <span>16 read-only tools backed by PostgreSQL</span>
            </div>
          </div>
          <p
            style={{
              margin: '1.25rem 0 0',
              fontSize: '0.76rem',
              color: '#9e9288',
              letterSpacing: '0.04em',
            }}
          >
            TENKASI · MATHALAMPAARAI · SURANDAI · SANKARANKOVIL
          </p>
        </div>
      </aside>

      <main className="auth-form-pane">
        <div style={{ width: '100%', maxWidth: 430 }}>
          {onBack && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onBack}
              style={{ marginBottom: '0.9rem', paddingLeft: '0.35rem' }}
            >
              <IconChevronLeft size={15} /> Back to Kottravai Overview
            </button>
          )}

          <div className="auth-card">
            <div style={{ marginBottom: '1.35rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800 }}>
                Sign in to Workspace
              </h2>
              <p className="muted" style={{ margin: '0.3rem 0 0', fontSize: '0.88rem' }}>
                Use your assigned Kottravai organizational email and password.
              </p>
            </div>

            <AlertBanner kind="error" message={error} />

            <form
              className="form-stack"
              onSubmit={(e) => {
                void handleSubmit(e);
              }}
            >
              <div>
                <label htmlFor="login-email">Work Email</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                  }}
                  placeholder="coordinator@kottravai.com"
                />
              </div>

              <div>
                <label htmlFor="login-password">Password</label>
                <div className="password-input-wrap">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                    }}
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => {
                      setShowPassword((prev) => !prev);
                    }}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-lg"
                disabled={submitting}
                style={{ marginTop: '0.25rem', width: '100%' }}
              >
                {submitting ? 'Authenticating...' : 'Sign In to Kottravai ERP'}
                {!submitting && <IconArrowRight size={16} />}
              </button>
            </form>

            <div className="auth-secondary-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setResetMode((prev) => !prev);
                }}
              >
                {resetMode ? 'Back to Sign In' : 'Forgot password?'}
              </button>
            </div>

            {resetMode && (
              <div className="auth-reset-box">
                <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.82rem' }}>
                  Enter your organizational email above and request a password reset link from your
                  cluster administrator.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    pushToast({
                      variant: 'info',
                      title: 'Password Reset Requested',
                      description: email
                        ? `Reset instructions queued for ${email}.`
                        : 'Please enter your organizational email first.',
                    });
                  }}
                >
                  Send Reset Request
                </button>
              </div>
            )}

            <div className="auth-sso-divider">
              <span>Or continue with Enterprise SSO</span>
            </div>

            <div className="auth-sso-grid">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  pushToast({
                    variant: 'info',
                    title: 'Google Workspace SSO',
                    description: 'Configure SAML/OIDC tenant credentials in Organization settings.',
                  });
                }}
              >
                Google Workspace
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  pushToast({
                    variant: 'info',
                    title: 'Microsoft Entra ID',
                    description: 'Configure SAML/OIDC tenant credentials in Organization settings.',
                  });
                }}
              >
                Microsoft Entra ID
              </button>
            </div>

            <div
              style={{
                marginTop: '1.35rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.78rem',
                color: 'var(--muted)',
              }}
            >
              <IconShield size={15} color="var(--emerald)" />
              <span>Protected by role-based access control &amp; HTTP-only session refresh.</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
