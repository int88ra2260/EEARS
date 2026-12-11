import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import StudentAccountEmailVerification from '../../components/student/StudentAccountEmailVerification';
import StudentFeedbackPanel from '../../components/student/StudentFeedbackPanel';
import {
  changeStudentNotificationEmail,
  changeStudentPassword,
} from '../../services/studentAuthApi';
import {
  fetchEnglishTestRegistrationEditEnabledPublic,
  fetchEnglishTestRegistrationEnabledPublic,
} from '../../services/settingsAdminApi';
import { saveStudentSession } from '../../utils/studentSession';
import { fetchMySemesterSurveys } from '../../services/surveyPublicApi';
import { fetchMyStudentFeedbackAttention, STUDENT_FEEDBACK_SEEN_EVENT } from '../../services/studentFeedbackApi';
import { fetchMyRewardAccounts } from '../../services/learningPartnerRewardAccountApi';
import { getStudentProficiencySurvey } from '../../services/proficiencySurveyApi';
import useCampusSso from '../../hooks/useCampusSso';
import useStudentSession from '../../hooks/useStudentSession';
import { useLanguage } from '../../context/LanguageContext';
import { safeStudentNext } from '../../utils/studentSession';
import '../../components/student/StudentRecordShell.css';

function AppIcon({ name }) {
  const common = {
    viewBox: '0 0 24 24',
    width: '28',
    height: '28',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.8',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  if (name === 'calendar') {
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </svg>
    );
  }
  if (name === 'survey') {
    return (
      <svg {...common}>
        <rect x="6" y="3" width="12" height="18" rx="2" />
        <path d="M9 8h6M9 12h6M9 16h4" />
      </svg>
    );
  }
  if (name === 'list') {
    return (
      <svg {...common}>
        <path d="M9 7h11M9 12h11M9 17h11" />
        <circle cx="5" cy="7" r="1" fill="currentColor" stroke="none" />
        <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="5" cy="17" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === 'chart') {
    return (
      <svg {...common}>
        <path d="M4 19V5M4 19h16" />
        <path d="M8 15v4M12 10v9M16 7v12" />
      </svg>
    );
  }
  if (name === 'mic') {
    return (
      <svg {...common}>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
      </svg>
    );
  }
  if (name === 'award') {
    return (
      <svg {...common}>
        <circle cx="12" cy="9" r="5" />
        <path d="M9 13.5 8 21l4-2 4 2-1-7.5" />
      </svg>
    );
  }
  if (name === 'edit') {
    return (
      <svg {...common}>
        <path d="M4 20h4L18 10l-4-4L4 16v4z" />
      </svg>
    );
  }
  if (name === 'book') {
    return (
      <svg {...common}>
        <path d="M5 4.5h6a3 3 0 0 1 3 3V20a3 3 0 0 0-3-3H5z" />
        <path d="M19 4.5h-6a3 3 0 0 0-3 3V20a3 3 0 0 1 3-3h6z" />
      </svg>
    );
  }
  if (name === 'mail') {
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    );
  }
  if (name === 'feedback') {
    return (
      <svg {...common}>
        <path d="M5 6.5h14a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2H9l-4 3.5V8.5a2 2 0 0 1 2-2z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="8" cy="14" r="3.2" />
      <path d="M11 14h9M17 14v2.5M20 14v2" />
    </svg>
  );
}

function accountShortcuts(t) {
  return {
    booking: {
      to: '/events',
      title: t('studentFlow.shortcutBookTitle'),
      short: t('studentFlow.shortcutBookShort'),
      detail: t('studentFlow.shortcutBookDetail'),
      icon: 'calendar',
      primary: true,
    },
    reservations: {
      to: '/my-reservations',
      title: t('studentFlow.shortcutReservationsTitle'),
      short: t('studentFlow.shortcutReservationsShort'),
      detail: t('studentFlow.shortcutReservationsDetail'),
      icon: 'list',
    },
    record: {
      to: '/student/progress',
      title: t('studentFlow.shortcutRecordTitle'),
      short: t('studentFlow.shortcutRecordShort'),
      detail: t('studentFlow.shortcutRecordDetail'),
      icon: 'chart',
    },
    proficiency: {
      to: '/student/proficiency-survey',
      title: t('studentFlow.shortcutProficiencyTitle'),
      short: t('studentFlow.shortcutProficiencyShort'),
      detail: t('studentFlow.shortcutProficiencyDetail'),
      icon: 'edit',
    },
    speaking: {
      to: '/student/speaking-portfolio',
      title: t('studentFlow.shortcutSpeakingTitle'),
      short: t('studentFlow.shortcutSpeakingShort'),
      detail: t('studentFlow.shortcutSpeakingDetail'),
      icon: 'mic',
    },
    credit: {
      to: '/student/class-credit-allocation',
      title: t('studentFlow.shortcutCreditTitle'),
      short: t('studentFlow.shortcutCreditShort'),
      detail: t('studentFlow.shortcutCreditDetail'),
      icon: 'award',
    },
    passport: {
      to: '/student/english-learning-passport',
      title: t('studentFlow.shortcutPassportTitle'),
      short: t('studentFlow.shortcutPassportShort'),
      detail: t('studentFlow.shortcutPassportDetail'),
      icon: 'book',
    },
    bestepRegister: {
      to: '/register/english-test',
      title: t('studentFlow.shortcutBestepRegisterTitle'),
      short: t('studentFlow.shortcutBestepRegisterShort'),
      detail: t('studentFlow.shortcutBestepRegisterDetail'),
      icon: 'edit',
    },
    bestepEdit: {
      to: '/register/english-test',
      title: t('studentFlow.shortcutBestepEditTitle'),
      short: t('studentFlow.shortcutBestepEditShort'),
      detail: t('studentFlow.shortcutBestepEditDetail'),
      icon: 'edit',
    },
  };
}

export default function StudentAccountPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useStudentSession();
  const { t } = useLanguage();
  const student = session?.student;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const campusSso = useCampusSso();
  const [editingEmail, setEditingEmail] = useState(false);
  const [mailbox, setMailbox] = useState(student?.email || '');
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailNotice, setEmailNotice] = useState('');
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [englishTestMode, setEnglishTestMode] = useState('hidden');
  const [surveyKind, setSurveyKind] = useState('lookup');
  const [surveyNames, setSurveyNames] = useState('');
  const [openPanel, setOpenPanel] = useState(null);
  const [feedbackAttention, setFeedbackAttention] = useState(0);
  const [rewardAccountShortcut, setRewardAccountShortcut] = useState(null);
  const [proficiencyVisible, setProficiencyVisible] = useState(false);

  const refreshFeedbackAttention = useCallback(() => {
    if (!student?.emailVerifiedAt) {
      setFeedbackAttention(0);
      return undefined;
    }
    let cancelled = false;
    fetchMyStudentFeedbackAttention()
      .then(({ ok, data }) => {
        if (!cancelled && ok) setFeedbackAttention(Number(data?.count) || 0);
      })
      .catch(() => {
        if (!cancelled) setFeedbackAttention(0);
      });
    return () => {
      cancelled = true;
    };
  }, [student?.emailVerifiedAt]);

  useEffect(() => {
    const cancel = refreshFeedbackAttention();
    const onSeen = () => { refreshFeedbackAttention(); };
    const timer = window.setInterval(onSeen, 30000);
    window.addEventListener('focus', onSeen);
    window.addEventListener(STUDENT_FEEDBACK_SEEN_EVENT, onSeen);
    return () => {
      if (typeof cancel === 'function') cancel();
      window.clearInterval(timer);
      window.removeEventListener('focus', onSeen);
      window.removeEventListener(STUDENT_FEEDBACK_SEEN_EVENT, onSeen);
    };
  }, [refreshFeedbackAttention]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchEnglishTestRegistrationEnabledPublic(),
      fetchEnglishTestRegistrationEditEnabledPublic(),
    ])
      .then(([registrationEnabled, editEnabled]) => {
        if (cancelled) return;
        if (registrationEnabled) setEnglishTestMode('register');
        else if (editEnabled) setEnglishTestMode('edit');
        else setEnglishTestMode('hidden');
      })
      .catch(() => {
        if (!cancelled) setEnglishTestMode('register');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!student?.emailVerifiedAt) return undefined;
    let cancelled = false;
    fetchMySemesterSurveys()
      .then((data) => {
        if (cancelled) return;
        const surveys = data.surveys || [];
        if (!surveys.length) {
          setSurveyKind('none');
          setSurveyNames('');
          return;
        }
        const pending = surveys.filter((item) => item.bookingSurveyRequired && !item.filled);
        if (!pending.length) {
          const stillOpen = surveys.some((item) => !item.filled);
          setSurveyKind(stillOpen ? 'notRequired' : 'filled');
          setSurveyNames('');
          return;
        }
        setSurveyKind('pending');
        setSurveyNames(pending.map((item) => item.surveyName).join('、'));
      })
      .catch(() => {
        if (!cancelled) {
          setSurveyKind('fallback');
          setSurveyNames('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [student?.emailVerifiedAt]);

  useEffect(() => {
    if (!session?.token || !student?.emailVerifiedAt) {
      setProficiencyVisible(false);
      return undefined;
    }
    let cancelled = false;
    getStudentProficiencySurvey(session.token)
      .then((data) => {
        if (!cancelled) setProficiencyVisible(Boolean(data?.member));
      })
      .catch(() => {
        if (!cancelled) setProficiencyVisible(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.token, student?.emailVerifiedAt, student?.studentId]);

  useEffect(() => {
    if (!student?.emailVerifiedAt) {
      setRewardAccountShortcut(null);
      return undefined;
    }
    let cancelled = false;
    fetchMyRewardAccounts()
      .then((list) => {
        if (cancelled) return;
        const actionable = (list || []).filter((item) => item.status === 'pending' || item.status === 'submitted');
        if (!actionable.length) {
          setRewardAccountShortcut(null);
          return;
        }
        const pendingCount = actionable.filter((item) => item.status === 'pending').length;
        const first = actionable[0];
        setRewardAccountShortcut({
          to: actionable.length === 1
            ? `/student/learning-partner/reward-account?id=${first.id}`
            : '/student/learning-partner/reward-account',
          pendingCount,
        });
      })
      .catch(() => {
        if (!cancelled) setRewardAccountShortcut(null);
      });
    return () => {
      cancelled = true;
    };
  }, [student?.emailVerifiedAt]);

  const links = accountShortcuts(t);
  const surveyDetail = surveyKind === 'none'
    ? t('studentFlow.surveyNone')
    : surveyKind === 'notRequired'
      ? t('studentFlow.surveyNotRequiredYet')
      : surveyKind === 'filled'
        ? t('studentFlow.surveyAllFilled')
        : surveyKind === 'pending'
          ? t('studentFlow.surveyPending', { names: surveyNames })
          : surveyKind === 'fallback'
            ? t('studentFlow.surveyFallback')
            : t('studentFlow.surveyLookup');
  const rewardShortcut = rewardAccountShortcut ? {
    to: rewardAccountShortcut.to,
    title: t('studentFlow.shortcutRewardTitle'),
    short: t('studentFlow.shortcutRewardShort'),
    detail: rewardAccountShortcut.pendingCount > 0
      ? t('studentFlow.shortcutRewardPending', { count: rewardAccountShortcut.pendingCount })
      : t('studentFlow.shortcutRewardSubmitted'),
    icon: 'award',
    showDot: rewardAccountShortcut.pendingCount > 0,
  } : null;
  const shortcuts = [
    links.booking,
    {
      to: '/survey/choice',
      title: t('studentFlow.shortcutSurveyTitle'),
      short: t('studentFlow.shortcutSurveyShort'),
      detail: surveyDetail,
      icon: 'survey',
    },
    links.reservations,
    links.record,
    ...(proficiencyVisible ? [links.proficiency] : []),
    links.speaking,
    links.credit,
    ...(englishTestMode === 'hidden' ? [] : [englishTestMode === 'edit' ? links.bestepEdit : links.bestepRegister]),
    ...(rewardShortcut ? [rewardShortcut] : []),
    links.passport,
  ];

  const togglePanel = (panel) => {
    setOpenPanel((current) => (current === panel ? null : panel));
  };

  const handleEmailSubmit = async (event) => {
    event.preventDefault();
    setEmailSubmitting(true);
    setEmailError('');
    setEmailNotice('');
    try {
      const { ok, data } = await changeStudentNotificationEmail({
        email: mailbox,
        emailVerificationToken,
      });
      if (!ok || !data?.token || !data?.student) {
        setEmailError(data?.message || t('studentFlow.emailUpdateFailed'));
        return;
      }
      saveStudentSession({ token: data.token, student: data.student });
      setMailbox(data.student.email);
      setEmailVerificationToken('');
      setVerifiedEmail('');
      setEditingEmail(false);
      const wasActivation = !student.emailVerifiedAt;
      setEmailNotice(wasActivation
        ? t('studentFlow.emailActivated')
        : t('studentFlow.emailUpdated'));
      if (wasActivation) {
        const next = safeStudentNext(params.get('next') || '');
        if (next && next !== '/student/account') navigate(next);
      }
    } catch {
      setEmailError(t('studentFlow.connectionError'));
    } finally {
      setEmailSubmitting(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { ok, data } = await changeStudentPassword({
        currentPassword,
        newPassword,
        newPasswordConfirm,
      });
      if (!ok) {
        setError(data?.message || t('studentFlow.passwordUpdateFailed'));
        return;
      }
      navigate('/student/login?notice=password-updated&next=%2Fstudent%2Faccount', { replace: true });
    } catch {
      setError(t('studentFlow.connectionError'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!student) return null;
  const needsActivation = !student.emailVerifiedAt;

  return (
    <div className="student-account">
      <header className="student-account__hero">
        <div>
          <h1 className="student-account__name">{student.name}</h1>
          <p className="student-account__id">{student.studentId}</p>
        </div>
        <p className="student-account__mailbox">{student.email}</p>
      </header>

      {needsActivation ? (
        <p className="student-account__section text-muted small mb-3" role="status">
          {t('studentFlow.activationLead')}
        </p>
      ) : null}

      <nav className="student-account__launcher" aria-label={t('studentFlow.launcherAria')}>
        {needsActivation ? null : shortcuts.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={`student-account__app${item.primary ? ' student-account__app--primary' : ''}`}
            aria-label={`${item.title}。${item.detail}`}
          >
            <span className="student-account__app-icon">
              <AppIcon name={item.icon} />
              {(item.showDot || (item.to === '/survey/choice' && surveyKind === 'pending')) ? (
                <span className="student-account__app-dot" aria-hidden="true" />
              ) : null}
            </span>
            <span className="student-account__app-label">{item.short}</span>
          </Link>
        ))}
        <button
          type="button"
          className={`student-account__app${openPanel === 'email' ? ' is-open' : ''}`}
          aria-expanded={openPanel === 'email'}
          onClick={() => togglePanel('email')}
        >
          <span className="student-account__app-icon">
            <AppIcon name="mail" />
          </span>
          <span className="student-account__app-label">{t('studentFlow.notifyEmail')}</span>
        </button>
        <button
          type="button"
          className={`student-account__app${openPanel === 'login' ? ' is-open' : ''}`}
          aria-expanded={openPanel === 'login'}
          onClick={() => togglePanel('login')}
        >
          <span className="student-account__app-icon">
            <AppIcon name="key" />
          </span>
          <span className="student-account__app-label">{t('studentFlow.loginMethod')}</span>
        </button>
        <button
          type="button"
          className={`student-account__app${openPanel === 'feedback' ? ' is-open' : ''}`}
          aria-expanded={openPanel === 'feedback'}
          onClick={() => togglePanel('feedback')}
        >
          <span className="student-account__app-icon">
            <AppIcon name="feedback" />
            {feedbackAttention > 0 ? <span className="student-account__app-dot" aria-hidden="true" /> : null}
          </span>
          <span className="student-account__app-label">{t('studentFlow.feedback')}</span>
          {feedbackAttention > 0 ? <span className="visually-hidden">{t('studentFlow.newReply')}</span> : null}
        </button>
      </nav>

      {needsActivation || openPanel === 'email' ? (
      <section className="student-account__section" id="student-account-email">
        <h2 className="h6">{needsActivation ? t('studentFlow.emailSectionActivate') : t('studentFlow.notifyEmail')}</h2>
        <p className="text-muted small mb-2">
          {needsActivation
            ? t('studentFlow.emailLeadActivate')
            : campusSso
              ? t('studentFlow.emailLeadSso')
              : t('studentFlow.emailLeadLocal')}
        </p>
        {emailNotice ? <p className="text-success small">{emailNotice}</p> : null}
        {needsActivation || editingEmail ? (
          <form onSubmit={handleEmailSubmit}>
            <label className="form-label" htmlFor="student-mailbox">
              {needsActivation ? t('studentFlow.mailboxLabelActivate') : t('studentFlow.mailboxLabelNew')}
            </label>
            <input
              id="student-mailbox"
              className="form-control mb-3"
              type="email"
              value={mailbox}
              onChange={(e) => setMailbox(e.target.value)}
              autoComplete="email"
              required
            />
            <StudentAccountEmailVerification
              email={mailbox}
              studentId={student.studentId}
              emailVerificationToken={emailVerificationToken}
              verifiedEmail={verifiedEmail}
              hint={needsActivation
                ? t('studentFlow.emailHintActivate')
                : t('studentFlow.emailHintUpdate')}
              verifiedMessage={needsActivation ? t('studentFlow.emailVerifiedActivate') : t('studentFlow.emailVerifiedUpdate')}
              onVerified={({ token, verifiedEmail: nextEmail }) => {
                setEmailVerificationToken(token || '');
                setVerifiedEmail(nextEmail || '');
              }}
            />
            <div className="d-flex gap-2 mt-3">
              <button
                className="btn btn-primary"
                type="submit"
                disabled={emailSubmitting || !emailVerificationToken || verifiedEmail !== mailbox.trim().toLowerCase()}
              >
                {emailSubmitting ? t('studentFlow.confirming') : (needsActivation ? t('studentFlow.activateAccount') : t('studentFlow.updateMailbox'))}
              </button>
              {needsActivation ? null : (
                <button
                  className="btn btn-outline-secondary"
                  type="button"
                  onClick={() => {
                    setEditingEmail(false);
                    setMailbox(student.email);
                    setEmailError('');
                  }}
                >
                  {t('studentFlow.cancel')}
                </button>
              )}
            </div>
            {emailError ? <p className="text-danger mt-3 mb-0">{emailError}</p> : null}
          </form>
        ) : (
          <button className="btn btn-outline-primary" type="button" onClick={() => setEditingEmail(true)}>
            {t('studentFlow.changeMailbox')}
          </button>
        )}
      </section>
      ) : null}

      {openPanel === 'login' ? (
      <section className="student-account__section" id="student-account-login">
        <h2 className="h6">{t('studentFlow.loginMethod')}</h2>
        {campusSso ? (
          <>
            <p className="text-muted small">{t('studentFlow.loginMethodLeadSso')}</p>
            <a className="btn btn-outline-primary" href="https://sso.nsysu.edu.tw">{t('studentFlow.goSsoPassword')}</a>
          </>
        ) : (
          <>
            <p className="text-muted small">{t('studentFlow.loginMethodLeadLocal')}</p>
            <form onSubmit={handleSubmit}>
              <div className="mb-3">
                <label className="form-label" htmlFor="student-current-password">{t('studentFlow.currentPassword')}</label>
                <input id="student-current-password" className="form-control" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="student-new-password">{t('studentFlow.newPassword')}</label>
                <input id="student-new-password" className="form-control" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="student-new-password-2">{t('studentFlow.passwordAgain')}</label>
                <input id="student-new-password-2" className="form-control" type="password" value={newPasswordConfirm} onChange={(e) => setNewPasswordConfirm(e.target.value)} autoComplete="new-password" required />
              </div>
              <button className="btn btn-primary" type="submit" disabled={submitting}>
                {submitting ? t('studentFlow.updating') : t('studentFlow.updatePassword')}
              </button>
            </form>
            {error ? <p className="text-danger mt-3 mb-0">{error}</p> : null}
          </>
        )}
      </section>
      ) : null}

      {openPanel === 'feedback' ? (
        <StudentFeedbackPanel student={student} activated={!needsActivation} />
      ) : null}
    </div>
  );
}
