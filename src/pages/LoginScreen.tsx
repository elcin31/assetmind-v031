import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import './LoginScreen.css';

type LoginMode = 'magic' | 'signin' | 'signup' | 'forgot';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function messageFromError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function AuthLoadingScreen() {
  return (
    <main className="login-shell login-loading-shell" aria-busy="true" aria-label="Checking session">
      <div className="login-loading-card" role="status" aria-live="polite">
        <span className="login-brand-mark" aria-hidden="true">
          <img src="/favicon.svg" alt="" width="28" height="28" />
        </span>
        <span className="login-brand-name">ASSETMIND</span>
        <span className="login-loader" aria-hidden="true" />
        <span className="login-loading-text">Проверяем сессию…</span>
      </div>
    </main>
  );
}

export function LoginScreen() {
  const {
    recoveryMode,
    configurationError,
    startupError,
    sendMagicLink,
    signIn,
    signUp,
    resetPassword,
    updatePassword,
  } = useAuth();
  const [mode, setMode] = useState<LoginMode>('magic');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const normalizedEmail = email.trim();
  const activeMode = recoveryMode ? 'recovery' : mode;
  const disabled = busy || Boolean(configurationError);

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const switchMode = (nextMode: LoginMode) => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    resetFeedback();
  };

  const validateEmail = () => {
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError('Введите корректный адрес почты.');
      return false;
    }
    return true;
  };

  const validateNewPassword = () => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return false;
    }
    if (password !== confirmPassword) {
      setError('Пароли должны совпадать.');
      return false;
    }
    return true;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();

    if (activeMode === 'recovery') {
      if (!validateNewPassword()) return;
      setBusy(true);
      try {
        await updatePassword(password);
      } catch (authError) {
        setError(messageFromError(authError, 'Could not update your password.'));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!validateEmail()) return;

    if (activeMode === 'magic') {
      setBusy(true);
      try {
        await sendMagicLink(normalizedEmail);
        setNotice('Проверьте почту и откройте ссылку для входа.');
      } catch (issue) {
        setError(messageFromError(issue, 'Не удалось отправить письмо.'));
      } finally { setBusy(false); }
      return;
    }
    if (activeMode === 'forgot') {
      setBusy(true);
      try {
        await resetPassword(normalizedEmail);
        setNotice('Check your email for a password reset link.');
      } catch (authError) {
        setError(messageFromError(authError, 'Could not send the recovery email.'));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (activeMode === 'signup' && !validateNewPassword()) return;
    if (activeMode === 'signin' && !password) {
      setError('Введите пароль.');
      return;
    }

    setBusy(true);
    try {
      if (activeMode === 'signup') {
        const result = await signUp(normalizedEmail, password);
        if (result.requiresEmailConfirmation) {
          setMode('signin');
          setPassword('');
          setConfirmPassword('');
          setNotice('Check your email to confirm your account.');
        }
      } else {
        await signIn(normalizedEmail, password);
      }
    } catch (authError) {
      setError(messageFromError(authError, activeMode === 'signup' ? 'Could not create the account.' : 'Could not sign in.'));
    } finally {
      setBusy(false);
    }
  };

  const heading = activeMode === 'signup'
    ? 'Создать аккаунт'
    : activeMode === 'forgot'
      ? 'Восстановление пароля'
      : activeMode === 'recovery'
        ? 'Новый пароль'
        : 'Вход в портфель';

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <aside className="folio-cover">
          <div className="folio-mast">AssetMind <small>3.0</small></div>
          <div className="folio-seal" aria-hidden="true"><i>A</i></div>
          <div className="folio-title">Инвестиционный<br/><em>терминал</em></div>
          <div className="folio-caption">Американские акции и ETF <span>USD</span></div>
        </aside>
        <div className="login-panel login-panel-enter">
          {(activeMode === 'signin' || activeMode === 'magic') && <div className="login-tabs">{(['magic', 'signin'] as const).map(method => <button key={method} type="button" aria-pressed={activeMode === method} disabled={busy} onClick={() => switchMode(method)}>{method === 'magic' ? 'По ссылке' : 'По паролю'}</button>)}</div>}
          <h1 id="login-title" className="login-heading">{heading}</h1>

          {activeMode === 'forgot' && (
            <p className="login-intro">Введите почту вашего аккаунта.</p>
          )}
          {activeMode === 'recovery' && (
            <p className="login-intro">Задайте новый пароль для аккаунта.</p>
          )}

          <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
            {activeMode !== 'recovery' && (
              <div className="login-field">
                <label htmlFor="login-email">Email</label>
                <input
                  id="login-email"
                  className="login-input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => { setEmail(event.target.value); resetFeedback(); }}
                  placeholder="Email"
                  disabled={disabled}
                  required
                />
              </div>
            )}

            {activeMode !== 'forgot' && activeMode !== 'magic' && (
              <div className="login-field">
                <label htmlFor="login-password">{activeMode === 'recovery' ? 'Новый пароль' : 'Пароль'}</label>
                <div className="login-password-wrap">
                  <input
                    id="login-password"
                    className="login-input login-password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={activeMode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(event) => { setPassword(event.target.value); resetFeedback(); }}
                    placeholder={activeMode === 'recovery' ? 'Новый пароль' : 'Пароль'}
                    disabled={disabled}
                    required
                  />
                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    disabled={disabled}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? 'Скрыть' : 'Показать'}
                  </button>
                </div>
              </div>
            )}

            {(activeMode === 'signup' || activeMode === 'recovery') && (
              <div className="login-field">
                <label htmlFor="login-confirm-password">Повторите пароль</label>
                <input
                  id="login-confirm-password"
                  className="login-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => { setConfirmPassword(event.target.value); resetFeedback(); }}
                  placeholder="Повторите пароль"
                  disabled={disabled}
                  required
                />
              </div>
            )}

            <button type="submit" className="login-continue" disabled={disabled} aria-busy={busy}>
              {busy && <span className="login-spinner" aria-hidden="true" />}
              <span>{busy ? 'Подождите…' : activeMode === 'magic' ? 'Отправить ссылку' : activeMode === 'signup' ? 'Создать аккаунт' : activeMode === 'forgot' ? 'Отправить письмо' : activeMode === 'recovery' ? 'Сохранить пароль' : 'Войти'}</span>
            </button>
          </form>

          {(activeMode === 'signin' || activeMode === 'magic') && (
            <div className="login-secondary-actions">
              <button type="button" className="login-link" onClick={() => switchMode('forgot')} disabled={disabled}>Забыли пароль?</button>
              <p>Впервые в AssetMind? <button type="button" className="login-link" onClick={() => switchMode('signup')} disabled={disabled}>Создать аккаунт</button></p>
            </div>
          )}

          {activeMode === 'signup' && (
            <p className="login-secondary-actions">Уже есть аккаунт? <button type="button" className="login-link" onClick={() => switchMode('signin')} disabled={disabled}>Вход в портфель</button></p>
          )}

          {activeMode === 'forgot' && (
            <button type="button" className="login-back-link" onClick={() => switchMode('signin')} disabled={disabled}>Вернуться ко входу</button>
          )}

        {(configurationError || error || startupError) && (
          <p className="login-error" role="alert" aria-live="assertive">
            {configurationError ?? error ?? startupError}
          </p>
        )}
        {notice && <p className="login-notice" role="status" aria-live="polite">{notice}</p>}

        
        </div>
      </section>
    </main>
  );
}
