import type { TFunction } from 'i18next'
import type { AuthError } from '../types/Auth'

/** The server's codes and what the person reads. The server's own text is English. */
const TEXT: Record<string, string> = {
  INVALID_CREDENTIALS: 'auth.errors.invalidCredentials',
  USERNAME_TAKEN: 'auth.errors.usernameTaken',
  EMAIL_TAKEN: 'auth.errors.emailTaken',
  PHONE_TAKEN: 'auth.errors.phoneTaken',
  IDENTITY_TAKEN: 'auth.errors.identityTaken',
  ACCOUNT_BANNED: 'login.errors.accountBanned',
  AGREEMENTS_REQUIRED: 'signup.errors.agreementsRequired',
  PASSWORD_TOO_SHORT: 'signup.errors.passwordLength',
  INVALID_VERIFICATION: 'auth.errors.wrongCode',
  TOO_MANY_VERIFICATION_ATTEMPTS: 'auth.errors.tooManyCodes',
  PHONE_ALREADY_VERIFIED: 'auth.errors.phoneVerified',
  EMAIL_NOT_SENT: 'auth.errors.emailNotSent',
}

/** An auth failure in the person's language. `tooManyKey` is the page's own "wait N minutes" line. */
export const authErrorText = (t: TFunction, error: AuthError, tooManyKey: string, waitSeconds = 900): string =>
  error.code === 'RATE_LIMITED'
    ? t(tooManyKey, { minutes: Math.ceil((error.retryAfterSeconds ?? waitSeconds) / 60) })
    : t((error.code && TEXT[error.code]) || 'auth.errors.generic')
