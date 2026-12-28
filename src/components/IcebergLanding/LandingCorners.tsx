import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setLanguage } from '../../i18n';

const LANGUAGES = [
  { code: 'ru', short: 'RU', name: 'Русский' },
  { code: 'en', short: 'EN', name: 'English' },
] as const;

/**
 * What is left of the navbar on the landing (LANDING_TOPBAR in config/features.ts):
 * the language and the way in, in the corners over the hero. They are part of the
 * page and scroll away with it; the links at the page's end have the rest.
 */
export default function LandingCorners() {
  const { t, i18n } = useTranslation();
  // English arrives by itself (it is not in the main bundle): the pressed button answers the click at once
  const [language, setCurrent] = useState(i18n.language?.startsWith('en') ? 'en' : 'ru');

  const choose = (code: 'ru' | 'en') => {
    setCurrent(code);
    void setLanguage(code);
  };

  return (
    <div className="ib-corners">
      <div role="group" aria-label={t('navbar.language')}>
        {LANGUAGES.map(({ code, short, name }) => (
          <button key={code} type="button" lang={code} aria-label={`${short}, ${name}`} aria-pressed={language === code} onClick={() => choose(code)}>
            {short}
          </button>
        ))}
      </div>
      <Link to="/login">{t('navbar.signIn')}</Link>
    </div>
  );
}
