import React, { useEffect, useState } from 'react';
import {
  sendStudentEmailVerification,
  verifyStudentEmailCode,
} from '../../services/studentAuthApi';
import { useLanguage } from '../../context/LanguageContext';

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export default function StudentAccountEmailVerification({
  email,
  studentId,
  emailVerificationToken,
  verifiedEmail,
  onVerified,
  hint,
  verifiedMessage,
}) {
  const { t } = useLanguage();
  const hintText = hint || t('studentFlow.emailHintDefault');
  const verifiedText = verifiedMessage || t('studentFlow.emailVerifiedCanRegister');
  const [code, setCode] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [statusVariant, setStatusVariant] = useState('secondary');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);

  const normalizedEmail = normalizeEmail(email);
  const verifiedOk = Boolean(
    emailVerificationToken
    && normalizeEmail(verifiedEmail) === normalizedEmail
    && normalizedEmail,
  );

  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const timer = setTimeout(() => setCooldownSec((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  useEffect(() => {
    setCode('');
    setStatusMsg('');
  }, [normalizedEmail]);

  if (!normalizedEmail) {
    return <p className="form-text">{t('studentFlow.emailRequiredFirst')}</p>;
  }

  const handleSend = async () => {
    setSending(true);
    setStatusMsg('');
    try {
      const { ok, data } = await sendStudentEmailVerification({
        email: normalizedEmail,
        studentId: studentId || undefined,
      });
      if (!ok) {
        setStatusVariant('danger');
        setStatusMsg(data.message || data.error || t('studentFlow.sendFailed'));
        if (data.retryAfterSec) setCooldownSec(Number(data.retryAfterSec) || 60);
        return;
      }
      setStatusVariant('success');
      setStatusMsg(data.message || t('studentFlow.codeSent'));
      setCooldownSec(60);
      onVerified({ token: '', verifiedEmail: '' });
    } catch {
      setStatusVariant('danger');
      setStatusMsg(t('studentFlow.sendFailed'));
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setStatusMsg('');
    try {
      const { ok, data } = await verifyStudentEmailCode({
        email: normalizedEmail,
        code: String(code || '').trim(),
      });
      if (!ok) {
        setStatusVariant('danger');
        setStatusMsg(data.message || data.error || t('studentFlow.verifyFailed'));
        return;
      }
      setStatusVariant('success');
      setStatusMsg(verifiedText);
      onVerified({
        token: data.emailVerificationToken,
        verifiedEmail: data.email || normalizedEmail,
      });
    } catch {
      setStatusVariant('danger');
      setStatusMsg(t('studentFlow.verifyFailedLater'));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="mb-3">
      <label className="form-label" htmlFor="student-register-code">{t('studentFlow.codeLabel')}</label>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
        <button
          type="button"
          className="btn btn-outline-primary btn-sm"
          onClick={handleSend}
          disabled={sending || cooldownSec > 0}
        >
          {sending ? t('studentFlow.sending') : cooldownSec > 0 ? t('studentFlow.resendIn', { seconds: cooldownSec }) : t('studentFlow.sendCode')}
        </button>
        <span className="form-text mb-0">{t('studentFlow.sendTo', { email: normalizedEmail })}</span>
      </div>
      <div className="input-group">
        <input
          id="student-register-code"
          className="form-control"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder={t('studentFlow.codePlaceholder')}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
          disabled={verifiedOk}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleVerify}
          disabled={verifying || verifiedOk || code.length !== 6}
        >
          {verifiedOk ? t('studentFlow.verified') : verifying ? t('studentFlow.verifying') : t('studentFlow.confirmCode')}
        </button>
      </div>
      {verifiedOk ? <p className="text-success small mt-2 mb-0">{t('studentFlow.mailboxVerified')}</p> : null}
      {statusMsg ? <p className={`text-${statusVariant} small mt-2 mb-0`}>{statusMsg}</p> : null}
      <p className="form-text mb-0">{hintText}</p>
    </div>
  );
}
