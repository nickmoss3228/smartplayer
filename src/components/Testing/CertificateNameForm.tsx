// components/Testing/CertificateNameForm.tsx
//
// A small form for the name printed on the student's certificates. Used where
// the certificate is earned (pages/TestAttempt) and on its own page
// (pages/Certificate). The server checks the name (1-80 characters, at least
// one letter) and answers 400 otherwise; that is shown as a hint, not a failure.

import { useState, type FormEvent } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { buttonPrimary } from '../ui/buttonStyles';
import { setCertificateName, type Certificate } from '../../services/testingServices';

interface CertificateNameFormProps {
  code: string;
  initialName?: string | null;
  onSaved: (certificate: Certificate) => void;
  /** Label above the field; defaults to the "name to print" text. */
  label?: string;
}

const CertificateNameForm = ({ code, initialName, onSaved, label }: CertificateNameFormProps) => {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName ?? '');
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setHint(null);
    try {
      const saved = await setCertificateName(localStorage.getItem('token') ?? '', code, name.trim());
      onSaved(saved);
    } catch (err) {
      const badName = axios.isAxiosError(err) && err.response?.status === 400;
      setHint(badName ? t('testing.certificate.nameHint') : t('testing.certificate.nameError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-ink" htmlFor={`cert-name-${code}`}>
        {label ?? t('testing.certificate.nameLabel')}
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id={`cert-name-${code}`}
          type="text"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          className="flex-1 min-w-0 h-12 px-3 rounded-tile border border-line-strong bg-white text-[15px] text-ink
            focus-visible:outline-2 focus-visible:outline-signal"
        />
        <button type="submit" className={`${buttonPrimary} sm:px-8`} disabled={busy || name.trim() === ''}>
          {t('testing.certificate.nameSave')}
        </button>
      </div>
      {hint && (
        <p role="alert" className="m-0 text-[13px] text-ink">
          {hint}
        </p>
      )}
    </form>
  );
};

export default CertificateNameForm;
