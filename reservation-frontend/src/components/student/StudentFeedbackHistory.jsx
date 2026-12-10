import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  fetchMyStudentFeedback,
  fetchMyStudentFeedbackDetail,
  postMyStudentFeedbackMessage,
  STUDENT_FEEDBACK_SEEN_EVENT,
} from '../../services/studentFeedbackApi';

function formatWhen(value, lang) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export default function StudentFeedbackHistory() {
  const { t, lang } = useLanguage();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [followUp, setFollowUp] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { ok, data } = await fetchMyStudentFeedback(page);
      if (!ok) {
        setError(data?.message || t('studentFlow.feedbackLoadFailed'));
        setItems([]);
        return;
      }
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total) || 0);
    } catch {
      setError(t('studentFlow.connectionError'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [page, t]);

  useEffect(() => {
    load();
  }, [load]);

  const openCase = async (id) => {
    if (openId === id) {
      setOpenId(null);
      setDetail(null);
      return;
    }
    setOpenId(id);
    setDetail(null);
    setFollowUp('');
    setError('');
    try {
      const { ok, data } = await fetchMyStudentFeedbackDetail(id);
      if (!ok) {
        setError(data?.message || t('studentFlow.feedbackItemFailed'));
        return;
      }
      setDetail(data?.item || null);
      setItems((current) => current.map((entry) => (
        entry.id === id ? { ...entry, unread: false } : entry
      )));
      window.dispatchEvent(new Event(STUDENT_FEEDBACK_SEEN_EVENT));
    } catch {
      setError(t('studentFlow.connectionError'));
    }
  };

  const sendFollowUp = async (event) => {
    event.preventDefault();
    if (!openId) return;
    setSending(true);
    setError('');
    try {
      const { ok, data } = await postMyStudentFeedbackMessage(openId, followUp);
      if (!ok) {
        setError(data?.message || t('studentFlow.feedbackSubmitFailed'));
        return;
      }
      setDetail(data?.item || null);
      setFollowUp('');
      load();
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSending(false);
    }
  };

  const pageSize = 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="student-feedback__history mt-4">
      <h3 className="h6">{t('studentFlow.feedbackHistoryTitle')}</h3>
      {loading ? <p className="text-muted small mb-0">{t('studentFlow.feedbackLoading')}</p> : null}
      {error ? <p className="text-danger small" role="alert">{error}</p> : null}
      {!loading && items.length === 0 ? <p className="text-muted small mb-0">{t('studentFlow.feedbackEmpty')}</p> : null}
      <div className="student-feedback__thread">
        {items.map((item) => (
          <article key={item.id} className="student-feedback__case">
            <button type="button" className="student-feedback__case-toggle" onClick={() => openCase(item.id)}>
              <span>{formatWhen(item.createdAt, lang)}</span>
              <span>{item.kindLabel}</span>
              <span>{item.statusLabel}</span>
              {item.unread ? <span>{t('studentFlow.newReply')}</span> : null}
            </button>
            <p className="small mb-0">{item.categoryLabel}{item.replyRequested ? '' : t('studentFlow.feedbackNoIndividualReply')}</p>
            {openId === item.id && detail ? (
              <div className="mt-2">
                <p className="mb-2" style={{ whiteSpace: 'pre-wrap' }}>{detail.message}</p>
                {(detail.messages || []).map((entry) => (
                  <div key={entry.id} className="student-feedback__entry">
                    <p className="small text-muted mb-1">{entry.authorLabel} · {formatWhen(entry.createdAt, lang)}</p>
                    <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{entry.body}</p>
                  </div>
                ))}
                <form className="mt-3" onSubmit={sendFollowUp}>
                  <label className="form-label" htmlFor={`student-feedback-follow-${item.id}`}>{t('studentFlow.feedbackFollowLabel')}</label>
                  <textarea
                    id={`student-feedback-follow-${item.id}`}
                    className="form-control mb-2"
                    rows={3}
                    value={followUp}
                    maxLength={2000}
                    onChange={(e) => setFollowUp(e.target.value)}
                    required
                  />
                  <button className="btn btn-outline-primary btn-sm" type="submit" disabled={sending}>
                    {sending ? t('studentFlow.feedbackSending') : t('studentFlow.feedbackFollow')}
                  </button>
                </form>
              </div>
            ) : null}
          </article>
        ))}
      </div>
      {pages > 1 ? (
        <div className="d-flex gap-2 mt-3">
          <button className="btn btn-outline-secondary btn-sm" type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t('studentFlow.feedbackPrev')}</button>
          <span className="small align-self-center">{page} / {pages}</span>
          <button className="btn btn-outline-secondary btn-sm" type="button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>{t('studentFlow.feedbackNext')}</button>
        </div>
      ) : null}
    </div>
  );
}
