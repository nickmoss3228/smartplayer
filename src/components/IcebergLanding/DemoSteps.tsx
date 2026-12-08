import { lazy } from 'react';
import { useTranslation } from 'react-i18next';
import Rich from './Rich';
import {
  ArrowPathIcon,
  BuildingLibraryIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  DocumentTextIcon,
  MicrophoneIcon,
  PhotoIcon,
  ScissorsIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import Bubbles from './Bubbles';
import Fish from './Fish';
import Wave from './Wave';
import Lazy3D from './Lazy3D';
import AudioWords from './AudioWords';

const MarineSnow = lazy(() => import('./three/MarineSnow'));

/**
 * The short «Что с этим делать?» of /landing-demo: the three answers as three
 * short cards (one line, one picture each), then the claim. Compared with Steps
 * on the live landing it drops the long part texts, the comics card and the
 * photo deck: what else malako has becomes a row of labelled icons in card 3.
 * Same water and same claim, so the bands after it join as before.
 */

interface Item {
  title: string;
  short?: string;
  text: string;
  parts?: { title: string }[];
}

/** Which problems each card answers, named as in the problem bands. */
const FOR: string[][] = [['spelling'], ['speed', 'perception', 'linking'], []];
const PART_ICONS = [ClockIcon, ScissorsIcon, ArrowPathIcon];

export default function DemoSteps() {
  const { t } = useTranslation();
  const items = t('iceberg.steps.items', { returnObjects: true }) as Item[];
  const forLabel = (i: number) =>
    FOR[i]
      .map((k, n) => {
        const name = t(`iceberg.berg.${k}.title`);
        return n ? name.toLowerCase() : name;
      })
      .join(', ');
  // slow down, split, repeat: the order of the card's title («Замедление, фрагменты, повтор»)
  const partsInOrder = items[1]?.parts ?? [];
  const extras = [
    { Icon: CheckCircleIcon, label: t('iceberg.features.items.0.title') },
    { Icon: Squares2X2Icon, label: t('iceberg.steps.more.wordQuiz.title') },
    { Icon: MicrophoneIcon, label: t('iceberg.features.items.3.title') },
    { Icon: PhotoIcon, label: t('iceberg.features.items.5.title') },
    { Icon: DocumentTextIcon, label: t('iceberg.steps.more.pdf.title') },
    { Icon: BuildingLibraryIcon, label: t('iceberg.steps.more.school.title') },
  ];

  return (
    <>
      <section className="ib-sec ib-steps dv-ascent dm-steps" aria-labelledby="ib-steps-title">
        <Fish count={4} seed={3} />
        <Bubbles count={6} />
        <Lazy3D className="dv-3d"><MarineSnow density={1.2} /></Lazy3D>
        <svg className="dv-rays" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
          <path d="M300 700 L360 700 L240 0 L200 0Z" />
          <path d="M560 700 L600 700 L620 0 L590 0Z" />
          <path d="M780 700 L840 700 L930 0 L890 0Z" />
        </svg>

        <div className="ib-wrap">
          <h2 id="ib-steps-title" className="ib-kicker">{t('iceberg.steps.micro')}</h2>

          <ol className="dm-cards">
            {items.slice(0, 3).map((it, i) => (
              <li key={i} className="ib-card dm-card">
                <p className="dm-card-head">
                  <span className="dm-num" aria-hidden="true">{i + 1}</span>
                  {forLabel(i) && <span className="dm-for">{forLabel(i)}</span>}
                </p>
                <h3 className="dm-title">{it.short ?? it.title}</h3>
                <p className="dm-text"><Rich text={it.text} /></p>

                {i === 0 && <AudioWords />}

                {i === 1 && (
                  <ul className="dm-chips">
                    {partsInOrder.map((p, k) => {
                      const Icon = PART_ICONS[k];
                      return (
                        <li key={p.title} className="dm-chip">
                          <Icon aria-hidden="true" />
                          {p.title}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {i === 2 && (
                  <ul className="dm-chips dm-extras" aria-label={t('iceberg.steps.more.label')}>
                    {extras.map(({ Icon, label }) => (
                      <li key={label} className="dm-chip">
                        <Icon aria-hidden="true" />
                        {label}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* breaking the surface: the claim in the open air, as on the landing */}
      <Wave from="#cfe6f3" to="#eef6fb" tall />
      <section className="dv-air">
        <span className="dv-sun" aria-hidden="true" />
        <div className="ib-wrap">
          <div className="ib-claim">
            <ol className="ib-claim-dots" aria-hidden="true">
              {items.map((_, i) => (
                <li key={i} style={{ animationDelay: `${i * 0.18}s` }}>
                  <CheckIcon />
                </li>
              ))}
            </ol>
            <p className="ib-claim-text">
              {t('iceberg.steps.claimA')} <em>{t('iceberg.steps.claimB')}</em>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
