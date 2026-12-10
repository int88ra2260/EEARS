import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

const VARIANTS = {
  'before-booking': {
    title: 'studentFlow.etBeforeTitle',
    steps: [
      'studentFlow.etBefore1',
      'studentFlow.etBefore2',
      'studentFlow.etBefore3',
      'studentFlow.etBefore4',
    ],
  },
  'after-booking': {
    title: 'studentFlow.etAfterTitle',
    steps: [
      'studentFlow.etAfter1',
      'studentFlow.etAfter2',
      'studentFlow.etAfter3',
      'studentFlow.etAfter4',
    ],
  },
  reservation: {
    title: 'studentFlow.etReservationTitle',
    steps: [
      'studentFlow.etReservation1',
      'studentFlow.etReservation2',
      'studentFlow.etReservation3',
    ],
  },
};

export default function EnglishTablePracticeGuide({ variant = 'after-booking' }) {
  const { t } = useLanguage();
  const copy = VARIANTS[variant] || VARIANTS['after-booking'];
  const title = t(copy.title);
  return (
    <section className="et-practice-guide" aria-label={title}>
      <h3 className="et-practice-guide__title">{title}</h3>
      <ol className="et-practice-guide__steps">
        {copy.steps.map((step) => <li key={step}>{t(step)}</li>)}
      </ol>
    </section>
  );
}
