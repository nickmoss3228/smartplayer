import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MIN_PASSWORD_LENGTH } from '../passwordRules'
import { Trans, useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
import { authErrorText } from '../authErrors'
import {
  AuthShell,
  CardLede,
  CardTitle,
  Mark,
  Notice,
  PasswordField,
  PasswordStrength,
  QuietLink,
  SecondaryButton,
  SubmitButton,
  TextField,
} from '../authKit'

/** Outlined square badge — the terminal states' one piece of iconography. */
const Badge = ({ stroke, children }: { stroke: string; children: React.ReactNode }) => (
  <div
    className="w-[46px] h-[46px] flex items-center justify-center border rounded-tile mb-5"
    style={{ borderColor: stroke }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  </div>
)

/**
 * The reset token from the emailed link.
 *
 * Links now carry it in the fragment (`#token=…`), which the browser never sends
 * to a server, so it stays out of the Caddy and nginx access logs. Links mailed
 * before that change used `?token=…`; they are valid for an hour, so both are
 * read.
 */
function readResetToken(): string | null {
  const fromHash = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token')
  return fromHash || new URLSearchParams(window.location.search).get('token')
}

const ForgotPassword = () => {
  const { t } = useTranslation()
  // Read once and kept in state, because the effect below removes it from the
  // address bar: a live credential should not sit in the URL where analytics
  // (Webvisor), screenshots and the browser history can pick it up.
  const [token, setToken] = useState<string | null>(readResetToken)
  const navigate = useNavigate()

  useEffect(() => {
    if (token) navigate('/forgot-password', { replace: true })
  }, [token, navigate])
  const { requestPasswordReset, confirmPasswordReset } = useAuth()

  // Step 1: Request reset email
  const [email, setEmail] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [resent, setResent] = useState(false)

  // Step 2: Reset password with token
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [resetSuccess, setResetSuccess] = useState(false)
  // The server refused the link: used already, older than an hour, or replaced by a newer one.
  const [linkDead, setLinkDead] = useState(false)

  // Common states
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const redirectTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(redirectTimer.current), [])

  const requestLink = async (again: boolean) => {
    setError('')
    setResent(false)
    setIsLoading(true)

    const result = await requestPasswordReset(email)

    if (result.error) {
      // Reset requests are capped at 3/hour per IP (each one sends a real
      // email), so a 429 here is expected and needs its own message.
      setError(authErrorText(t, result.error, 'forgotPassword.errors.tooManyAttempts', 3600))
    } else {
      setEmailSent(true)
      setResent(again)
    }

    setIsLoading(false)
  }

  const handleRequestReset = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    void requestLink(false)
  }

  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError('')

    if (newPassword !== confirmPassword) {
      setError(t('forgotPassword.errors.passwordMismatch'))
      return
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(t('forgotPassword.errors.passwordTooShort'))
      return
    }

    if (!token) {
      setError(t('forgotPassword.errors.invalidToken'))
      return
    }

    setIsLoading(true)

    const result = await confirmPasswordReset(token, newPassword)

    if (result.error?.code === 'INVALID_RESET_TOKEN') {
      setLinkDead(true)
    } else if (result.error) {
      setError(authErrorText(t, result.error, 'forgotPassword.errors.tooManyAttempts'))
    } else {
      setResetSuccess(true)
      // Kept so the effect above can cancel it. Leaving the timer dangling
      // meant a visitor who pressed "go to login" themselves was navigated a
      // second time three seconds later, from a component that was gone.
      redirectTimer.current = window.setTimeout(() => {
        navigate('/login', { state: { passwordReset: true } })
      }, 3000)
    }

    setIsLoading(false)
  }

  // ── Setting a new password (a token is in the URL) ──────────────────────
  if (token) {
    if (resetSuccess) {
      return (
        <AuthShell
          asideFoot={t('auth.aside.newFoot')}
        >
          <Badge stroke="#1f8a4c"><path d="M4 12.5 9.5 18 20 6.5" /></Badge>
          <CardTitle><Trans i18nKey="forgotPassword.resetSuccess.title" components={{ mark: <Mark /> }} /></CardTitle>
          {/* The reset now tears down every session server-side, so say so —
              otherwise the other devices simply stop working and it reads as a
              bug rather than as the protection it is. */}
          <p className="m-0 mb-2 text-[15px] leading-relaxed text-dim">
            {t('forgotPassword.resetSuccess.signedOutEverywhere')}
          </p>
          <p className="m-0 mb-7 text-[13px] text-dim">
            {t('forgotPassword.resetSuccess.redirecting')}
          </p>
          <Link
            to="/login"
            state={{ passwordReset: true }}
            className="w-full h-[52px] flex items-center justify-center bg-ink text-white rounded-tile text-[15px] font-semibold no-underline hover:opacity-90"
          >
            {t('forgotPassword.resetSuccess.goToLogin')}
          </Link>
        </AuthShell>
      )
    }

    if (linkDead) {
      return (
        <AuthShell asideFoot={t('auth.aside.resetFoot')}>
          <CardTitle><Trans i18nKey="forgotPassword.linkDead.title" components={{ mark: <Mark /> }} /></CardTitle>
          <CardLede>{t('forgotPassword.linkDead.body')}</CardLede>
          <SecondaryButton
            onClick={() => {
              setToken(null)
              setLinkDead(false)
            }}
          >
            {t('forgotPassword.linkDead.again')}
          </SecondaryButton>
          <div className="mt-7 text-center">
            <QuietLink to="/login">{t('forgotPassword.backToLogin')}</QuietLink>
          </div>
        </AuthShell>
      )
    }

    return (
      <AuthShell
        asideFoot={t('auth.aside.newFoot')}
      >
        <CardTitle><Trans i18nKey="forgotPassword.resetPassword.title" components={{ mark: <Mark /> }} /></CardTitle>
        <CardLede>{t('forgotPassword.resetPassword.subtitle')}</CardLede>

        {error && <Notice kind="error">{error}</Notice>}

        <form onSubmit={handleResetPassword} className="flex flex-col gap-5">
          <PasswordField
            id="newPassword"
            name="new-password"
            label={t('forgotPassword.resetPassword.newPasswordLabel')}
            value={newPassword}
            onChange={setNewPassword}
            show={showNewPassword}
            onToggleShow={() => setShowNewPassword((v) => !v)}
            autoComplete="new-password"
            required
          >
            <PasswordStrength value={newPassword} />
          </PasswordField>

          <PasswordField
            id="confirmPassword"
            name="confirm-password"
            label={t('forgotPassword.resetPassword.confirmPasswordLabel')}
            value={confirmPassword}
            onChange={setConfirmPassword}
            show={showConfirmPassword}
            onToggleShow={() => setShowConfirmPassword((v) => !v)}
            autoComplete="new-password"
            required
          >
            {confirmPassword.length > 0 && confirmPassword !== newPassword && (
              <p className="mt-2 text-[13px] text-signal-ink">
                {t('forgotPassword.errors.passwordMismatch')}
              </p>
            )}
          </PasswordField>

          <SubmitButton loading={isLoading} loadingLabel={t('forgotPassword.resetPassword.submitting')}>
            {t('forgotPassword.resetPassword.submitButton')}
          </SubmitButton>
        </form>

        <p className="mt-5 mb-0 text-[13px] leading-relaxed text-dim">
          {t('forgotPassword.resetPassword.signsOut')}
        </p>

        <div className="mt-7 text-center">
          <QuietLink to="/login">{t('forgotPassword.backToLogin')}</QuietLink>
        </div>
      </AuthShell>
    )
  }

  // ── The link has been sent ──────────────────────────────────────────────
  if (emailSent) {
    return (
      <AuthShell
        asideFoot={t('auth.aside.resetFoot')}
      >
        <Badge stroke="#0f151c">
          <path d="M3 6.5h18v11H3z" />
          <path d="m3.6 7 8.4 6 8.4-6" />
        </Badge>
        <CardTitle><Trans i18nKey="forgotPassword.emailSent.title" components={{ mark: <Mark /> }} /></CardTitle>
        <p className="m-0 mb-1.5 text-[15px] leading-relaxed text-dim">
          {t('forgotPassword.emailSent.message')}{' '}
          <span className="font-semibold text-ink">{email}</span>
        </p>
        <p className="m-0 mb-7 text-[13px] text-dim">
          {t('forgotPassword.emailSent.instructions')}
        </p>

        {error && <Notice kind="error">{error}</Notice>}
        {resent && <Notice kind="success">{t('forgotPassword.emailSent.resent')}</Notice>}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void requestLink(true)
          }}
          className="flex flex-col gap-3"
        >
          <SubmitButton loading={isLoading} loadingLabel={t('forgotPassword.sending')}>
            {t('forgotPassword.emailSent.resend')}
          </SubmitButton>
          <SecondaryButton
            onClick={() => {
              setEmailSent(false)
              setError('')
            }}
          >
            {t('forgotPassword.emailSent.tryAnother')}
          </SecondaryButton>
        </form>

        <div className="mt-7 text-center">
          <QuietLink to="/login">{t('forgotPassword.backToLogin')}</QuietLink>
        </div>
      </AuthShell>
    )
  }

  // ── Asking for the link ─────────────────────────────────────────────────
  return (
    <AuthShell
      asideFoot={t('auth.aside.resetFoot')}
    >
      <CardTitle><Trans i18nKey="forgotPassword.title" components={{ mark: <Mark /> }} /></CardTitle>
      <CardLede>{t('forgotPassword.subtitle')}</CardLede>

      {error && <Notice kind="error">{error}</Notice>}

      <form onSubmit={handleRequestReset} className="flex flex-col gap-5">
        <TextField
          id="email"
          name="email"
          type="email"
          label={t('forgotPassword.emailLabel')}
          value={email}
          onChange={setEmail}
          autoComplete="email"
          placeholder={t('forgotPassword.emailPlaceholder')}
          required
        />
        <SubmitButton loading={isLoading} loadingLabel={t('forgotPassword.sending')}>
          {t('forgotPassword.sendButton')}
        </SubmitButton>
      </form>

      {/*
        Email is optional at signup now that phone is the verified identity, so
        an account can genuinely have no address for this form to reach. Say so
        here rather than letting those users submit a phone number into an email
        field and read the deliberately vague "if an account exists…" reply as
        confirmation that a link is coming.
      */}
      <div className="mt-6 p-4 bg-room border border-line rounded-tile">
        <p className="m-0 text-[13px] leading-relaxed text-dim">
          {t('forgotPassword.noEmailHint')}
        </p>
      </div>

      <div className="mt-7 text-center">
        <QuietLink to="/login">{t('forgotPassword.backToLogin')}</QuietLink>
      </div>
    </AuthShell>
  )
}

export default ForgotPassword
