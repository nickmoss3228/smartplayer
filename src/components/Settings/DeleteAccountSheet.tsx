// components/Settings/DeleteAccountSheet.tsx
//
// Settings → «Удалить аккаунт». Says plainly what goes (progress, words, the
// penguin, his house and wallet) and that it can't be undone, then asks for
// the password again. On success the session is cleared and the learner
// lands on the start page.

import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoClose } from 'react-icons/io5';
import Sheet from '../Sheet/Sheet';
import { Notice, PasswordField } from '../../auth/authKit';
import { deleteAccount } from '../../services/profileServices';
import { useAuth } from '../../context/AuthContext';

const ERROR_KEYS: Record<string, string> = {
  WRONG_PASSWORD: 'settings.delete.errors.wrongPassword',
  PASSWORD_REQUIRED: 'settings.delete.errors.required',
  HAS_PAYMENTS: 'settings.delete.errors.hasPayments',
};

const DeleteAccountSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    setError('');
    try {
      await deleteAccount(password);
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      const data = axios.isAxiosError(err) ? err.response?.data : undefined;
      if (data?.code === 'RATE_LIMITED') {
        setError(t('settings.delete.errors.tooMany', { minutes: Math.ceil((data.retryAfterSeconds ?? 900) / 60) }));
      } else {
        setError(t(data?.code && ERROR_KEYS[data.code] ? ERROR_KEYS[data.code] : 'settings.delete.errors.generic'));
      }
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} labelledBy="delete-account-title">
      <div className="p-5 flex items-center justify-between border-b border-line">
        <h2 id="delete-account-title" className="m-0 text-lg font-extrabold text-ink">
          {t('settings.delete.title')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('settings.delete.close')}
          className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full hover:bg-black/5"
        >
          <IoClose size={20} aria-hidden="true" />
        </button>
      </div>
      <form onSubmit={submit} className="p-5 flex flex-col gap-4 overflow-y-auto" noValidate>
        <p className="m-0 text-[14px] leading-relaxed text-ink">{t('settings.delete.body')}</p>
        {error && (
          <div className="-mb-5">
            <Notice kind="error">{error}</Notice>
          </div>
        )}
        <PasswordField
          id="delete-password"
          name="current-password"
          label={t('settings.delete.password')}
          value={password}
          onChange={setPassword}
          show={show}
          onToggleShow={() => setShow((v) => !v)}
          autoComplete="current-password"
          required
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-12 rounded-[14px] border-2 border-ink bg-white text-ink text-[15px] font-extrabold"
          >
            {t('settings.delete.cancel')}
          </button>
          <button
            type="submit"
            disabled={!password || busy}
            className="flex-1 h-12 rounded-[14px] border-2 border-signal-ink bg-signal-ink text-white text-[15px] font-extrabold disabled:opacity-50"
          >
            {busy ? t('settings.delete.busy') : t('settings.delete.submit')}
          </button>
        </div>
      </form>
    </Sheet>
  );
};

export default DeleteAccountSheet;
