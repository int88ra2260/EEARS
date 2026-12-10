import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import StudentAccountEmailVerification from '../../components/student/StudentAccountEmailVerification';
import { registerStudentAccount } from '../../services/studentAuthApi';
import { DEFAULT_STUDENT_NEXT, safeStudentNext, saveStudentSession } from '../../utils/studentSession';
import useCampusSso from '../../hooks/useCampusSso';
import useStudentSession from '../../hooks/useStudentSession';
import { useLanguage } from '../../context/LanguageContext';

export default function StudentRegisterPage() {
  const [form, setForm] = useState({
    studentId: '',
    name: '',
    email: '',
    password: '',
    passwordConfirm: '',
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const campusSso = useCampusSso();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useStudentSession();
  const { t } = useLanguage();
  const next = safeStudentNext(params.get('next') || DEFAULT_STUDENT_NEXT);

  if (session) {
    return <Navigate to={next} replace />;
  }

  const setField = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const { ok, data } = await registerStudentAccount({
        ...form,
        emailVerificationToken,
      });
      if (data?.pending) {
        setNotice(data.message || t('studentFlow.registerPending'));
        return;
      }
      if (!ok || !data?.token || !data?.student) {
        setError(data?.message || t('studentFlow.registerFailed'));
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

  return (
    <div className="d-flex justify-content-center">
      <div className="card p-4" style={{ width: '100%', maxWidth: 480 }}>
        <h1 className="h4 mb-2">{t('studentFlow.registerTitle')}</h1>
        {campusSso ? (
          <>
            <p className="text-muted small">{t('studentFlow.registerSsoLead')}</p>
            <Link className="btn btn-primary" to={`/student/login?next=${encodeURIComponent(next)}`}>{t('studentFlow.goLogin')}</Link>
          </>
        ) : (
        <>
        <p className="text-muted small">{t('studentFlow.registerLead')}</p>
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-register-id">{t('studentFlow.studentId')}</label>
            <input id="student-register-id" className="form-control" value={form.studentId} onChange={setField('studentId')} autoComplete="username" required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-register-name">{t('studentFlow.name')}</label>
            <input id="student-register-name" className="form-control" value={form.name} onChange={setField('name')} autoComplete="name" required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-register-email">{t('studentFlow.emailLabel')}</label>
            <input id="student-register-email" className="form-control" type="email" value={form.email} onChange={setField('email')} autoComplete="email" required />
          </div>
          <StudentAccountEmailVerification
            email={form.email}
            studentId={form.studentId}
            emailVerificationToken={emailVerificationToken}
            verifiedEmail={verifiedEmail}
            onVerified={({ token, verifiedEmail: nextEmail }) => {
              setEmailVerificationToken(token || '');
              setVerifiedEmail(nextEmail || '');
            }}
          />
          <div className="mb-3">
            <label className="form-label" htmlFor="student-register-password">{t('studentFlow.password')}</label>
            <input id="student-register-password" className="form-control" type="password" value={form.password} onChange={setField('password')} autoComplete="new-password" required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="student-register-password-2">{t('studentFlow.passwordAgain')}</label>
            <input id="student-register-password-2" className="form-control" type="password" value={form.passwordConfirm} onChange={setField('passwordConfirm')} autoComplete="new-password" required />
          </div>
          <button
            className="btn btn-primary w-100"
            type="submit"
            disabled={submitting || !emailVerificationToken || verifiedEmail !== form.email.trim().toLowerCase()}
          >
            {submitting ? t('studentFlow.creatingAccount') : t('studentFlow.createAndLogin')}
          </button>
        </form>
        {notice ? <p className="text-success mt-3 mb-0">{notice}</p> : null}
        {error ? <p className="text-danger mt-3 mb-0">{error}</p> : null}
        <p className="small mt-3 mb-0">
          {t('studentFlow.haveAccount')}
          {' '}
          <Link to={`/student/login?next=${encodeURIComponent(next)}`}>{t('studentFlow.login')}</Link>
        </p>
        </>
        )}
      </div>
    </div>
  );
}
