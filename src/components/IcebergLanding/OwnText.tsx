import { useTranslation } from 'react-i18next';
import Rich from './Rich';

/**
 * A line whose Russian the owner writes himself. While the string is empty, a
 * dev build shows a dashed slot saying what belongs there and which key to fill
 * in; a production build shows nothing, so an empty slot can never ship.
 */
export default function OwnText({ k, about, className = '' }: { k: string; about: string; className?: string }) {
  const { t } = useTranslation();
  const text = t(k);
  if (text.trim()) return <p className={className}><Rich text={text} /></p>;
  if (!import.meta.env.DEV) return null;
  return (
    <p className={`${className} own-slot`}>
      Твой текст: {about}
      <code>{k}</code>
    </p>
  );
}
