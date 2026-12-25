// pages/Certificate.tsx: a listening-test certificate (/certificate/:code) and
// the box where a code is typed (/certificate). Public: anyone with a code can
// check it, which is what an employer or a school does.
//
// A status line says whether the certificate is genuine or was withdrawn. The
// certificate face underneath is always bilingual, English first and Russian
// below, whatever language the app is in, because it is shown to people who
// may read only one of them. Those words are constants here, not locale keys,
// for that reason. The claim is exactly "has passed the malako listening
// test at level X": it is not an official exam and the face never says so.
//
// Printing shows only the face (see PRINT_CSS).

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoPrintOutline,
  IoRibbonOutline,
} from 'react-icons/io5';
import CertificateNameForm from '../components/Testing/CertificateNameForm';
import { buttonPrimary, buttonSecondary } from '../components/ui/buttonStyles';
import { themes } from '../modules/levelprogress/themes.levelprogress';
import { TEST_LEVELS } from '../modules/testing/testLevels';
import { fetchCertificate, type Certificate as CertificateData } from '../services/testingServices';

const card = 'bg-white rounded-card border border-line';
const eyebrow = 'm-0 font-mono text-[10px] uppercase tracking-[0.16em] text-dim';

// Print: hide everything on the page except the face, and lay the face out on
// an A4 landscape sheet. Visibility rather than display, so no app chrome
// (navbar, tab bar) has to be named here. The body class is only present
// while this page is mounted.
const PRINT_CSS = `
@page { size: A4 landscape; margin: 10mm; }
@media print {
  body.print-certificate * { visibility: hidden !important; }
  body.print-certificate .certificate-face,
  body.print-certificate .certificate-face * { visibility: visible !important; }
  body.print-certificate .certificate-face {
    position: absolute; left: 0; top: 0; width: 100%;
    box-shadow: none; -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
}
`;

const dateOf = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'long' });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

/** The code box: type a code, go to its page. */
const CodeForm = ({ initial = '' }: { initial?: string }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState(initial);
  const go = (e: FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean) navigate(`/certificate/${encodeURIComponent(clean)}`);
  };
  return (
    <form onSubmit={go} className="flex flex-col gap-2">
      <label htmlFor="certificate-code" className="text-sm font-semibold text-ink">
        {t('testing.certificate.codeLabel')}
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id="certificate-code"
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="MLK-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="flex-1 min-w-0 h-12 px-3 rounded-tile border border-line-strong bg-white text-[15px] text-ink
            font-mono uppercase focus-visible:outline-2 focus-visible:outline-signal"
        />
        <button type="submit" className={`${buttonPrimary} sm:px-8`} disabled={code.trim() === ''}>
          {t('testing.certificate.codeCheck')}
        </button>
      </div>
    </form>
  );
};

/** The certificate itself. Fixed English and Russian wording, by design. */
const Face = ({ certificate, greyed }: { certificate: CertificateData; greyed: boolean }) => {
  const level = TEST_LEVELS.find((l) => l.id === certificate.level);
  const accent = level ? themes[level.shelf].accent : undefined;
  const checkAddress = `${window.location.origin}/certificate/${certificate.code}`;
  const updated = !sameDay(certificate.issuedAt, certificate.updatedAt);

  return (
    <article
      className={`certificate-face ${card} p-5 sm:p-10 text-center shadow-sm ${greyed ? 'opacity-50 grayscale' : ''}`}
      style={{ borderTop: `6px solid ${accent}` }}
      aria-label="Certificate / Сертификат"
    >
      <p className="m-0 text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-ink">malako</p>
      <IoRibbonOutline size={40} aria-hidden="true" className="mx-auto mt-3 text-ink" />
      <h2 className="m-0 mt-2 text-[26px] sm:text-4xl font-extrabold tracking-tight text-ink">Certificate</h2>
      <p className="m-0 text-lg sm:text-xl font-semibold text-dim">Сертификат</p>

      <p className="m-0 mt-6 text-[22px] sm:text-3xl font-bold text-ink break-words">
        {certificate.holderName ?? 'Name not given'}
      </p>
      {certificate.holderName === null && <p className="m-0 text-sm text-dim">Имя не указано</p>}

      <p className="m-0 mt-5 mx-auto max-w-xl text-[15px] sm:text-lg leading-relaxed text-ink">
        has passed the malako listening test at level{' '}
        <strong className="whitespace-nowrap">{certificate.level}</strong> (CEFR scale)
      </p>
      <p className="m-0 mt-1 mx-auto max-w-xl text-[14px] sm:text-base leading-relaxed text-dim">
        сдал(а) тест malako на понимание английского на слух, уровень{' '}
        <strong className="whitespace-nowrap">{certificate.level}</strong> (по шкале CEFR)
      </p>

      <div
        className="mx-auto mt-5 w-24 h-24 rounded-full bg-white border-4 flex flex-col items-center justify-center"
        style={{ borderColor: accent }}
      >
        <span className="text-[26px] font-extrabold text-ink leading-none tabular-nums">{certificate.percent}%</span>
        <span className="mt-1 text-[10px] text-dim leading-tight text-center">
          Score
          <br />
          Результат
        </span>
      </div>

      <div className="mt-6 text-[13px] text-dim leading-relaxed">
        <p className="m-0">
          Issued {dateOf(certificate.issuedAt, 'en-GB')} / Выдан {dateOf(certificate.issuedAt, 'ru-RU')}
        </p>
        {updated && (
          <p className="m-0">
            Result updated {dateOf(certificate.updatedAt, 'en-GB')} / Результат обновлён{' '}
            {dateOf(certificate.updatedAt, 'ru-RU')}
          </p>
        )}
        <p className="m-0 mt-2 font-mono text-[15px] font-bold tracking-wider text-ink">{certificate.code}</p>
        <p className="m-0 mt-1 break-all">
          Check / Проверка: {checkAddress}
        </p>
      </div>
    </article>
  );
};

const CertificatePage = () => {
  const { code } = useParams();
  const { t, i18n } = useTranslation();
  const [certificate, setCertificate] = useState<CertificateData | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>(code ? 'loading' : 'idle');

  // Printing shows only the face: the body class switches PRINT_CSS on.
  useEffect(() => {
    document.body.classList.add('print-certificate');
    return () => document.body.classList.remove('print-certificate');
  }, []);

  useEffect(() => {
    if (!code) {
      setState('idle');
      return;
    }
    let cancelled = false;
    const load = async () => {
      setState('loading');
      try {
        const found = await fetchCertificate(code, localStorage.getItem('token'));
        if (cancelled) return;
        setCertificate(found);
        setState(found ? 'ready' : 'missing');
      } catch {
        if (!cancelled) setState('error');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [code]);

  const [renaming, setRenaming] = useState(false);

  return (
    <div className="min-h-dvh bg-room pt-(--page-top) pb-12 px-4 sm:px-8 lg:px-14">
      <title>{`${t('testing.certificate.title')} · ${t('brand')}`}</title>
      <meta name="robots" content="noindex, nofollow" />
      <style>{PRINT_CSS}</style>
      <div className="max-w-3xl mx-auto">
        {state === 'idle' && (
          <div className={`${card} p-5 sm:p-6`}>
            <p className={eyebrow}>{t('testing.certificate.title')}</p>
            <h1 className="m-0 mt-2 mb-4 text-[22px] sm:text-2xl font-extrabold tracking-tight text-ink">
              {t('testing.certificate.checkTitle')}
            </h1>
            <CodeForm />
          </div>
        )}
        {state === 'loading' && <p className="m-0 text-sm text-dim">{t('testing.attempt.loading')}</p>}
        {state === 'error' && (
          <div className={`${card} p-5`} role="alert">
            <p className="m-0 text-[15px] text-ink">{t('testing.certificate.loadError')}</p>
          </div>
        )}
        {state === 'missing' && (
          <div className={`${card} p-5 sm:p-6`}>
            <p className="m-0 mb-4 flex items-center gap-2 text-[15px] font-bold text-ink" role="status">
              <IoCloseCircleOutline size={22} aria-hidden="true" />
              {t('testing.certificate.notFound')}
            </p>
            <CodeForm initial={code} />
          </div>
        )}
        {state === 'ready' && certificate && (
          <>
            <p className="m-0 mb-3 flex items-center gap-2 text-[15px] font-bold text-ink" role="status">
              {certificate.valid ? (
                <>
                  <IoCheckmarkCircleOutline size={22} aria-hidden="true" />
                  {t('testing.certificate.valid')}
                </>
              ) : (
                <>
                  <IoCloseCircleOutline size={22} aria-hidden="true" />
                  {t('testing.certificate.revoked', {
                    date: certificate.revokedAt ? dateOf(certificate.revokedAt, i18n.language) : '',
                  })}
                </>
              )}
            </p>
            <Face certificate={certificate} greyed={!certificate.valid} />
            {certificate.mine && (
              <div className="mt-4 flex flex-col gap-4 print:hidden">
                <div className="flex flex-col sm:flex-row gap-2">
                  <button type="button" className={`${buttonPrimary} sm:px-8`} onClick={() => window.print()}>
                    <IoPrintOutline size={18} aria-hidden="true" />
                    {t('testing.certificate.print')}
                  </button>
                  <button type="button" className={`${buttonSecondary} sm:px-8`} onClick={() => setRenaming((r) => !r)}>
                    {t('testing.certificate.changeName')}
                  </button>
                </div>
                {renaming && (
                  <CertificateNameForm
                    code={certificate.code}
                    initialName={certificate.holderName}
                    onSaved={(saved) => {
                      setCertificate(saved);
                      setRenaming(false);
                    }}
                  />
                )}
              </div>
            )}
          </>
        )}
        <Link to="/testing" className={`${buttonSecondary} mt-6 w-full sm:w-auto sm:px-8 print:hidden`}>
          {t('testing.attempt.back')}
        </Link>
      </div>
    </div>
  );
};

export default CertificatePage;
