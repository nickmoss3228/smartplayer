import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IoFlaskOutline, IoPersonAddOutline, IoLockOpenOutline } from 'react-icons/io5'
import { api } from '../../services/apiClient'
import { useAuth } from '../../context/AuthContext'
import { buttonBase, buttonTone } from '../../components/ui/buttonStyles'
import { Notice } from '../authKit'

type Preset = 'fresh' | 'unlocked'

/**
 * Staging's "sign in without registering" block.
 *
 * Renders nothing unless GET /api/guest-login answers 200, which only a
 * backend with GUEST_LOGIN=true does — so on production the request 404s and
 * this stays invisible, with no build flag to forget.
 */
const TesterLogin = ({ onSignedIn }: { onSignedIn: () => void }) => {
  const { t } = useTranslation()
  const { signInAsTester } = useAuth()
  const [ttlHours, setTtlHours] = useState<number | null>(null)
  const [busy, setBusy] = useState<Preset | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api
      .get<{ enabled: boolean; ttlHours: number }>('/api/guest-login', { skipAuthRedirect: true })
      .then((res) => {
        if (!cancelled && res.data.enabled) setTtlHours(res.data.ttlHours)
      })
      .catch(() => {
        /* 404 everywhere but staging: nothing to show */
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (ttlHours === null) return null

  const start = async (preset: Preset) => {
    setError('')
    setBusy(preset)
    const result = await signInAsTester(preset)
    setBusy(null)
    if (result.error) {
      setError(t('login.tester.failed'))
      return
    }
    onSignedIn()
  }

  const option = (preset: Preset, Icon: typeof IoPersonAddOutline) => (
    <button
      type="button"
      onClick={() => start(preset)}
      disabled={busy !== null}
      className={`${buttonBase} w-full h-auto py-3 px-4 justify-start gap-3 text-left ${buttonTone.secondary}`}
    >
      <Icon className="w-5 h-5 flex-none" aria-hidden="true" />
      <span className="flex flex-col">
        <span className="font-semibold">{t(`login.tester.${preset}`)}</span>
        <span className="text-xs text-dim font-normal">{t(`login.tester.${preset}Hint`)}</span>
      </span>
    </button>
  )

  return (
    <section className="mb-7 pb-6 border-b border-line">
      <div className="flex items-center gap-2 mb-1.5 text-ink font-semibold">
        <IoFlaskOutline className="w-5 h-5" aria-hidden="true" />
        {t('login.tester.title')}
      </div>
      <p className="text-sm text-dim mb-4">{t('login.tester.description', { hours: ttlHours })}</p>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {option('fresh', IoPersonAddOutline)}
        {option('unlocked', IoLockOpenOutline)}
      </div>
    </section>
  )
}

export default TesterLogin
