import React, { useState } from 'react';
import { submitStudentFeedback } from '../../services/studentFeedbackApi';
import { useLanguage } from '../../context/LanguageContext';
import StudentFeedbackHistory from './StudentFeedbackHistory';

const CATEGORIES = [
  { id: 'reservation', label: 'studentFlow.feedbackCatReservation' },
  { id: 'survey', label: 'studentFlow.feedbackCatSurvey' },
  { id: 'account', label: 'studentFlow.feedbackCatAccount' },
  { id: 'english_test', label: 'studentFlow.feedbackCatEnglishTest' },
  { id: 'learning_journey', label: 'studentFlow.feedbackCatJourney' },
  { id: 'display', label: 'studentFlow.feedbackCatDisplay' },
  { id: 'other', label: 'studentFlow.feedbackCatOther' },
];

export default function StudentFeedbackPanel({ student, activated }) {
  const { t } = useLanguage();
  const [kind, setKind] = useState('problem');
  const [category, setCategory] = useState('reservation');
  const [message, setMessage] = useState('');
  const [replyRequested, setReplyRequested] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const [revision, setRevision] = useState(0);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setReceipt('');
    try {
      const { ok, data } = await submitStudentFeedback({
        kind,
        category,
        message,
        replyRequested: kind === 'problem' ? replyRequested : false,
      });
      if (!ok) {
        setError(data?.message || t('studentFlow.feedbackSubmitFailed'));
        return;
      }
      setReceipt(data?.message || t('studentFlow.feedbackSent'));
      setMessage('');
      setRevision((value) => value + 1);
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="student-account__section" id="student-account-feedback" aria-labelledby="student-feedback-title">
      <h2 className="h6" id="student-feedback-title">{t('studentFlow.feedbackTitle')}</h2>
      {activated ? (
        <>
          <p className="text-muted small mb-2">
            {t('studentFlow.feedbackLead')}
            {' '}
            {t('studentFlow.feedbackContact')}
          </p>
          <dl className="student-feedback__identity small mb-3">
            <div>
              <dt>{t('studentFlow.studentId')}</dt>
              <dd>{student.studentId}</dd>
            </div>
            <div>
              <dt>{t('studentFlow.name')}</dt>
              <dd>{student.name}</dd>
            </div>
            <div>
              <dt>{t('studentFlow.emailLabel')}</dt>
              <dd>{student.email}</dd>
            </div>
          </dl>
          <form onSubmit={handleSubmit}>
            <fieldset className="mb-3">
              <legend className="form-label mb-2">{t('studentFlow.feedbackKind')}</legend>
              <div className="student-feedback__kinds">
                <label className="form-check-label">
                  <input
                    className="form-check-input me-1"
                    type="radio"
                    name="student-feedback-kind"
                    value="problem"
                    checked={kind === 'problem'}
                    onChange={() => setKind('problem')}
                  />
                  {t('studentFlow.feedbackProblem')}
                </label>
                <label className="form-check-label">
                  <input
                    className="form-check-input me-1"
                    type="radio"
                    name="student-feedback-kind"
                    value="wish"
                    checked={kind === 'wish'}
                    onChange={() => setKind('wish')}
                  />
                  {t('studentFlow.feedbackWish')}
                </label>
              </div>
            </fieldset>
            <div className="mb-3">
              <label className="form-label" htmlFor="student-feedback-category">
                {kind === 'wish' ? t('studentFlow.feedbackCategoryWish') : t('studentFlow.feedbackCategoryProblem')}
              </label>
              <select
                id="student-feedback-category"
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((item) => (
                  <option key={item.id} value={item.id}>{t(item.label)}</option>
                ))}
              </select>
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="student-feedback-message">
                {kind === 'wish' ? t('studentFlow.feedbackMessageWish') : t('studentFlow.feedbackMessageProblem')}
              </label>
              <textarea
                id="student-feedback-message"
                className="form-control"
                rows={4}
                value={message}
                maxLength={2000}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>
            {kind === 'problem' ? (
              <div className="form-check mb-3">
                <input
                  id="student-feedback-reply"
                  className="form-check-input"
                  type="checkbox"
                  checked={replyRequested}
                  onChange={(e) => setReplyRequested(e.target.checked)}
                />
                <label className="form-check-label" htmlFor="student-feedback-reply">
                  {t('studentFlow.feedbackReply')}
                </label>
                <p className="text-muted small mb-0">
                  {replyRequested
                    ? t('studentFlow.feedbackReplyOn')
                    : t('studentFlow.feedbackReplyOff')}
                </p>
              </div>
            ) : null}
            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? t('studentFlow.feedbackSending') : t('studentFlow.feedbackSubmit')}
            </button>
            {error ? <p className="text-danger mt-3 mb-0" role="alert">{error}</p> : null}
            {receipt ? <p className="text-success mt-3 mb-0" role="status">{receipt}</p> : null}
          </form>
          <StudentFeedbackHistory key={revision} />
        </>
      ) : (
        <p className="text-muted small mb-0">
          {t('studentFlow.feedbackInactive')}
        </p>
      )}
    </section>
  );
}
