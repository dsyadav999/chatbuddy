import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const {
    isAuthenticated,
    loading,
    authError,
    pendingVerificationUser,
    loginWithGoogle,
    loginWithEmail,
    resendVerificationEmail,
    refreshVerificationStatus,
    sendPasswordReset,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await loginWithGoogle();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in with Google.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const signedInUser = await loginWithEmail(trimmedEmail, password);
      if (signedInUser?.emailVerified) {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter your email address above first to reset your password.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await sendPasswordReset(trimmedEmail);
      setNotice(`Password reset link sent to ${trimmedEmail}.`);
    } catch (err) {
      setError(err.message || 'Unable to send password reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const verified = await refreshVerificationStatus();
      if (verified) {
        navigate('/', { replace: true });
      } else {
        setError('Your email is not verified yet. Please open the verification link sent to your inbox.');
      }
    } catch (err) {
      setError(err.message || 'Could not verify status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await resendVerificationEmail();
      setNotice('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setError(err.message || 'Could not resend verification email.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authError;

  if (!loading && pendingVerificationUser) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="auth-header">
            <div className="auth-brand">ChatBuddy</div>
            <h1>Verify your email</h1>
            <p>
              We sent a verification link to{' '}
              <strong>{pendingVerificationUser.email}</strong>. Click the link in your
              inbox, then continue below.
            </p>
          </div>

          {displayError && (
            <div className="alert-error" role="alert">
              {displayError}
            </div>
          )}
          {notice && (
            <div className="alert-success" role="status">
              {notice}
            </div>
          )}

          <div className="auth-actions-stack">
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={handleCheckVerification}
              disabled={submitting}
            >
              {submitting ? 'Checking...' : "I've verified my email"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-full"
              onClick={handleResend}
              disabled={submitting}
            >
              Resend verification email
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-full"
              onClick={() => logout()}
              disabled={submitting}
            >
              Use another account
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-header">
          <div className="auth-brand">ChatBuddy</div>
          <h1>Sign in to your account</h1>
          <p>Message classmates privately or collaborate in study groups.</p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          onClick={handleGoogleSignIn}
          disabled={submitting || loading}
        >
          Continue with Google
        </button>

        <div className="auth-divider">or sign in with email</div>

        <form className="auth-form" onSubmit={handleEmailSubmit} noValidate>
          {displayError && (
            <div className="alert-error" role="alert">
              {displayError}
            </div>
          )}
          {notice && (
            <div className="alert-success" role="status">
              {notice}
            </div>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor="login-email">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              className="input"
              autoComplete="email"
              placeholder="you@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field-group">
            <div className="auth-row-between">
              <label className="field-label" htmlFor="login-password">
                Password
              </label>
              <button
                type="button"
                className="btn-link-inline"
                onClick={handleForgotPassword}
                disabled={submitting}
              >
                Forgot password?
              </button>
            </div>
            <input
              id="login-password"
              type="password"
              className="input"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={submitting || loading}
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="auth-switch">
          New to ChatBuddy? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </main>
  );
}
