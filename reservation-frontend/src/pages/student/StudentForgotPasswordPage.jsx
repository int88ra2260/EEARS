import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  confirmStudentPasswordReset,
  sendStudentPasswordReset,
} from '../../services/studentAuthApi';
import useCampusSso from '../../hooks/useCampusSso';
import { clearStudentSession, DEFAULT_STUDENT_NEXT, safeStudentNext } from '../../utils/studentSession';
import { useLanguage } from '../../context/LanguageContext';

export default function StudentForgotPasswordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeStudentNext(params.get('next') || DEFAULT_STUDENT_NEXT);
  const [studentId, setStudentId] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const campusSso = useCampusSso();
  const { t } = useLanguage();

  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const timer = setTimeout(() => setCooldownSec((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  const handleSend = async (event) => {
    event.preventDefault();
    setSending(true);
    setError('');
    setMessage('');
    try {
      const { ok, data } = await sendStudentPasswordReset(studentId.trim());
      if (!ok) {
        setError(data?.message || t('studentFlow.sendCodeFailed'));
        return;
      }
      setSent(true);
      setCode('');
      setMessage(data?.message || t('studentFlow.resetCodeSent'));
      setCooldownSec(60);
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { ok, data } = await confirmStudentPasswordReset({
        studentId: studentId.trim(),
        code: code.trim(),
        newPassword,
        newPasswordConfirm,
      });
      if (!ok) {
        setError(data?.message || t('studentFlow.passwordUpdateFailed'));
        return;
      }
      clearStudentSession();
      navigate(`/student/login?notice=password-reset&next=${encodeURIComponent(next)}`, { replace: true });
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSubmitting(false);
    }
  };

  if (campusSso) {
    return (
      <div className="d-flex justify-content-center">
        <div className="card p-4" style={{ width: '100%', maxWidth: 440 }}>
          <h1 className="h4 mb-2">{t('studentFlow.forgotTitle')}</h1>
          <p className="text-muted small">{t('studentFlow.forgotSsoLead')}</p>
          <a className="btn btn-primary" href="https://sso.nsysu.edu.tw">{t('studentFlow.goSso')}</a>
          <p className="small mt-3 mb-0">
            <Link to={`/student/login?next=${encodeURIComponent(next)}`}>{t('studentFlow.backToLogin')}</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="d-flex justify-content-center">
      <div className="card p-4" style={{ width: '100%', maxWidth: 440 }}>
        <h1 className="h4 mb-2">{t('studentFlow.forgotTitle')}</h1>
        <p className="text-muted small">{t('studentFlow.forgotLead')}</p>
        <form onSubmit={handleSend}>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-reset-id">{t('studentFlow.studentId')}</label>
            <input
              id="student-reset-id"
              className="form-control"
              value={studentId}
              autoComplete="username"
              onChange={(event) => {
                setStudentId(event.target.value);
                setSent(false);
                setCode('');
              }}
              required
            />
          </div>
          <button className="btn btn-outline-primary" type="submit" disabled={sending || cooldownSec > 0}>
            {sending ? t('studentFlow.sending') : cooldownSec > 0 ? t('studentFlow.resendIn', { seconds: cooldownSec }) : sent ? t('studentFlow.resendCode') : t('studentFlow.sendCode')}
          </button>
        </form>
        {sent ? (
          <form className="mt-4" onSubmit={handleConfirm}>
            <div className="mb-3">
              <label className="form-label" htmlFor="student-reset-code">{t('studentFlow.verificationCode')}</label>
              <input
                id="student-reset-code"
                className="form-control"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="student-reset-password">{t('studentFlow.newPassword')}</label>
              <input
                id="student-reset-password"
                className="form-control"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
              <p className="form-text mb-0">{t('studentFlow.passwordRule')}</p>
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="student-reset-password-2">{t('studentFlow.passwordAgain')}</label>
              <input
                id="student-reset-password-2"
                className="form-control"
                type="password"
                autoComplete="new-password"
                value={newPasswordConfirm}
                onChange={(event) => setNewPasswordConfirm(event.target.value)}
                required
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={submitting || code.length !== 6}>
              {submitting ? t('studentFlow.updating') : t('studentFlow.updatePassword')}
            </button>
          </form>
        ) : null}
        {message ? <p className="text-success small mt-3 mb-0">{message}</p> : null}
        {error ? <p className="text-danger small mt-3 mb-0">{error}</p> : null}
        <p className="small mt-3 mb-0">
          <Link to={`/student/login?next=${encodeURIComponent(next)}`}>{t('studentFlow.backToLogin')}</Link>
        </p>
      </div>
    </div>
  );
}
