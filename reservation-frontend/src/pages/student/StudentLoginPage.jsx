import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import StudentAccountEmailVerification from '../../components/student/StudentAccountEmailVerification';
import {
  completeCampusEmailSetup,
  loginStudentAccount,
} from '../../services/studentAuthApi';
import { clearStudentSession, DEFAULT_STUDENT_NEXT, safeStudentNext, saveStudentSession } from '../../utils/studentSession';
import useCampusSso from '../../hooks/useCampusSso';
import useStudentSession from '../../hooks/useStudentSession';
import { useLanguage } from '../../context/LanguageContext';

export default function StudentLoginPage() {
  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [passwordUpdateUrl, setPasswordUpdateUrl] = useState('');
  const campusSso = useCampusSso();
  const [emailSetup, setEmailSetup] = useState(null);
  const [mailbox, setMailbox] = useState('');
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useStudentSession();
  const { t } = useLanguage();
  const next = safeStudentNext(params.get('next') || DEFAULT_STUDENT_NEXT);
  const notice = params.get('notice');
  const noticeText = notice === 'password-reset'
    ? t('studentFlow.noticePasswordReset')
    : notice === 'password-updated'
      ? t('studentFlow.noticePasswordUpdated')
      : '';
  const leavingAfterPasswordChange = notice === 'password-reset' || notice === 'password-updated';

  useEffect(() => {
    if (leavingAfterPasswordChange) clearStudentSession();
  }, [leavingAfterPasswordChange]);

  if (session && !leavingAfterPasswordChange) {
    if (!session.student.emailVerifiedAt) {
      return <Navigate to="/student/account" replace />;
    }
    return <Navigate to={next} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setPasswordUpdateUrl('');
    try {
      const { ok, data } = await loginStudentAccount(studentId, password);
      if (data?.code === 'CAMPUS_EMAIL_REQUIRED' && data.setupToken) {
        setEmailSetup({
          setupToken: data.setupToken,
          studentId: data.studentId,
          name: data.name,
        });
        setError('');
        return;
      }
      if (!ok || !data?.token || !data?.student) {
        setError(data?.message || t('studentFlow.loginFailed'));
        setPasswordUpdateUrl(data?.code === 'CAMPUS_PASSWORD_UPDATE_REQUIRED' ? (data.redirectUrl || '') : '');
        return;
      }
      saveStudentSession({ token: data.token, student: data.student });
      if (!data.student.emailVerifiedAt) {
        const target = next && next !== '/student/account'
          ? `/student/account?next=${encodeURIComponent(next)}`
          : '/student/account';
        navigate(target, { replace: true });
        return;
      }
      navigate(next, { replace: true });
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteEmail = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { ok, data } = await completeCampusEmailSetup({
        setupToken: emailSetup.setupToken,
        email: mailbox,
        emailVerificationToken,
      });
      if (!ok || !data?.token || !data?.student) {
        setError(data?.message || t('studentFlow.finishLoginFailed'));
        return;
      }
      saveStudentSession({ token: data.token, student: data.student });
      navigate(next, { replace: true });
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSubmitting(false);
    }
  };

  const mailboxReady = Boolean(
    emailVerificationToken
    && verifiedEmail
    && verifiedEmail === mailbox.trim().toLowerCase(),
  );

  return (
    <div className="d-flex justify-content-center">
      <div className="card p-4" style={{ width: '100%', maxWidth: 440 }}>
        <h1 className="h4 mb-2">{t('studentFlow.loginTitle')}</h1>
        <p className="text-muted small">
          {campusSso ? t('studentFlow.loginLeadSso') : t('studentFlow.loginLeadLocal')}
          {params.get('next') ? ` ${t('studentFlow.loginReturn')}` : ''}
        </p>
        {campusSso ? (
          <ul className="small mb-3 ps-3">
            <li>{t('studentFlow.ssoPasswordNote')}</li>
            <li>{t('studentFlow.ssoAfterActivate')}</li>
            <li>{t('studentFlow.ssoMailboxNote')}</li>
            <li>{t('studentFlow.ssoForgotPassword')}</li>
            <li>{t('studentFlow.ssoCancelNote')}</li>
          </ul>
        ) : null}
        {noticeText ? <p className="text-success small">{noticeText}</p> : null}
        {emailSetup ? (
          <form onSubmit={handleCompleteEmail}>
            <p className="small">
              {t('studentFlow.emailSetupLead', { name: emailSetup.name, studentId: emailSetup.studentId })}
            </p>
            <div className="mb-3">
              <label className="form-label" htmlFor="student-login-mailbox">{t('studentFlow.emailLabel')}</label>
              <input
                id="student-login-mailbox"
                className="form-control"
                type="email"
                value={mailbox}
                autoComplete="email"
                onChange={(e) => setMailbox(e.target.value)}
                required
              />
            </div>
            <StudentAccountEmailVerification
              email={mailbox}
              studentId={emailSetup.studentId}
              emailVerificationToken={emailVerificationToken}
              verifiedEmail={verifiedEmail}
              onVerified={({ token, verifiedEmail: nextEmail }) => {
                setEmailVerificationToken(token);
                setVerifiedEmail(nextEmail);
              }}
            />
            <button className="btn btn-primary w-100 mt-3" type="submit" disabled={submitting || !mailboxReady}>
              {submitting ? t('studentFlow.loggingIn') : t('studentFlow.finishLogin')}
            </button>
          </form>
        ) : (
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-login-id">{t('studentFlow.studentId')}</label>
            <input
              id="student-login-id"
              className="form-control"
              value={studentId}
              autoComplete="username"
              onChange={(e) => setStudentId(e.target.value)}
              required
            />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-login-password">
              {campusSso ? t('studentFlow.ssoPassword') : t('studentFlow.password')}
            </label>
            <input
              id="student-login-password"
              className="form-control"
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button className="btn btn-primary w-100" type="submit" disabled={submitting}>
            {submitting ? t('studentFlow.loggingIn') : t('studentFlow.login')}
          </button>
        </form>
        )}
        {error ? <p className="text-danger mt-3 mb-0">{error}</p> : null}
        {passwordUpdateUrl ? (
          <p className="small mt-2 mb-0">
            <a href={passwordUpdateUrl}>{t('studentFlow.goUpdatePassword')}</a>
          </p>
        ) : null}
        {campusSso ? (
          <p className="small mt-3 mb-0">
            <a href="https://sso.nsysu.edu.tw">{t('studentFlow.forgotPasswordSso')}</a>
          </p>
        ) : (
          <>
            <p className="small mt-3 mb-0">
              <Link to={`/student/forgot-password?next=${encodeURIComponent(next)}`}>{t('studentFlow.forgotPassword')}</Link>
            </p>
            <p className="small mt-2 mb-0">
              {t('studentFlow.noAccount')}
              {' '}
              <Link to={`/student/register?next=${encodeURIComponent(next)}`}>{t('studentFlow.createAccount')}</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
