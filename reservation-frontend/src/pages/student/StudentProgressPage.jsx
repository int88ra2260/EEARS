/**
 * 我的英語進度：統一讀取 API（活動 / 修課 / 考試 / 護照）
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentRecordShell from '../../components/student/StudentRecordShell';
import { fetchStudentProgress } from '../../services/studentProgressApi';
import { getEnglishTableTopic, listEnglishTableReviewLinks, listEnglishTableWarmupLinks } from '../../data/englishTableTopics1151';
import { setVoluntaryStudentId } from '../../utils/learningStudentLink';
import { saveReservationIdentity } from '../../utils/studentIdentityStorage';
import useStudentSession from '../../hooks/useStudentSession';
import { useLanguage } from '../../context/LanguageContext';
import '../../styles/public-ui.css';
import './StudentProgressPage.css';

const ENGLISH_TEST_STATUS_KEYS = {
  pending: 'studentFlow.examPending',
  approved: 'studentFlow.examApproved',
  revision: 'studentFlow.examRevision',
  success: 'studentFlow.examSuccess',
  failed: 'studentFlow.examFailed',
};

const BESTEP_EXAM_TYPE_KEYS = {
  L: 'studentFlow.bestepL',
  R: 'studentFlow.bestepR',
  S: 'studentFlow.bestepS',
  W: 'studentFlow.bestepW',
  LR: 'studentFlow.bestepLR',
  SW: 'studentFlow.bestepSW',
};

function formatBestepExamType(examType, t) {
  const key = BESTEP_EXAM_TYPE_KEYS[examType];
  return key ? t(key) : (examType || '—');
}

function formatEventWhen(record) {
  if (!record?.date) return '—';
  const time = record.startTime ? ` ${record.startTime}` : '';
  return `${record.date}${time}`;
}

const PRACTICE_PHASE_KEYS = {
  pre_activity: 'studentFlow.practicePhasePre',
  post_activity: 'studentFlow.practicePhasePost',
};

function practiceReplayHref(item) {
  const links = item.activityPhase === 'post_activity'
    ? listEnglishTableReviewLinks(item.activityDate)
    : listEnglishTableWarmupLinks(item.activityDate);
  const index = Number(item.questionNumber) - 1;
  return links[index]?.href || '/activities/english-table/topics';
}

function practiceQuestionText(item, t) {
  const session = getEnglishTableTopic(item.activityDate);
  const index = Number(item.questionNumber) - 1;
  return session?.questions?.[index] || t('studentFlow.practiceQuestion', { n: item.questionNumber });
}

function SpeakingPracticeSection({ practice, t }) {
  const items = practice?.items || [];
  return (
    <section className="student-progress-card public-card student-progress-card--wide mt-3">
      <h2 className="h5">{t('studentFlow.practiceTitle')}</h2>
      <p className="text-muted small">{t('studentFlow.practiceDisclaimer')}</p>
      {items.length ? (
        <ul className="student-progress-practice-list list-unstyled mb-0">
          {items.map((item) => (
            <li key={item.attemptUid || `${item.activityDate}-${item.questionNumber}-${item.activityPhase}`} className="student-progress-practice">
              <div className="student-progress-practice__meta">
                <span>{item.activityDate}</span>
                <span>{t(PRACTICE_PHASE_KEYS[item.activityPhase] || 'studentFlow.practicePhaseGeneric')}</span>
                <span>{t('studentFlow.practiceQuestion', { n: item.questionNumber })}</span>
              </div>
              <p className="student-progress-practice__question">{practiceQuestionText(item, t)}</p>
              {item.heard ? (
                <div className="student-progress-practice__line">
                  <span>{t('studentFlow.practiceHeard')}</span>
                  <p>{item.heard}</p>
                </div>
              ) : null}
              {item.say ? (
                <div className="student-progress-practice__line">
                  <span>{t('studentFlow.practiceSay')}</span>
                  <p>{item.say}</p>
                </div>
              ) : null}
              <div className="d-flex flex-wrap gap-2 mt-2">
                {item.phraseId ? (
                  <Link className="btn btn-outline-primary btn-sm" to={`/guides/activity-phrasebook/english-table#${item.phraseId}`}>
                    {t('studentFlow.phraseCard')}
                  </Link>
                ) : null}
                <Link className="btn btn-outline-primary btn-sm" to={practiceReplayHref(item)}>
                  {t('studentFlow.practiceAgain')}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted small mb-0">{t('studentFlow.practiceEmpty')}</p>
      )}
    </section>
  );
}

function ActivityStatusBadge({ status, t }) {
  if (status === 'attended') {
    return <span className="student-progress-badge student-progress-badge--success">{t('page.studentProgressAttendedBadge')}</span>;
  }
  if (status === 'no_show') {
    return <span className="student-progress-badge student-progress-badge--danger">{t('page.studentProgressNoShowBadge')}</span>;
  }
  if (status === 'upcoming') {
    return <span className="student-progress-badge student-progress-badge--info">{t('page.studentProgressUpcomingBadge')}</span>;
  }
  return <span className="student-progress-badge student-progress-badge--muted">{t('page.studentProgressPendingBadge')}</span>;
}

function ActivityRecordList({ title, records, emptyText, t }) {
  if (!records?.length) {
    return (
      <div className="student-progress-activity-block">
        <h3 className="h6 mb-2">{title}</h3>
        <p className="text-muted small mb-0">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="student-progress-activity-block">
      <h3 className="h6 mb-2">{title}</h3>
      <ul className="student-progress-activity-list list-unstyled mb-0">
        {records.map((record) => (
          <li key={record.id} className="student-progress-activity-item">
            <div className="student-progress-activity-item__main">
              <div className="fw-semibold">{record.eventName || t('studentFlow.eventNamePending')}</div>
              <div className="text-muted small">{formatEventWhen(record)}</div>
            </div>
            <ActivityStatusBadge status={record.attendanceStatus} t={t} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function StudentProgressPage() {
  const { t } = useLanguage();
  const session = useStudentSession();
  const student = session?.student;
  const [loading, setLoading] = useState(Boolean(student));
  const [searchError, setSearchError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [progress, setProgress] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!student?.studentId || !student?.name || !student?.email) return undefined;
    const identity = {
      studentId: student.studentId.trim(),
      studentName: student.name.trim(),
      studentEmail: student.email.trim(),
    };
    let cancelled = false;
    setLoading(true);
    setSearchError('');
    setNotFound(false);
    setProgress(null);
    setVoluntaryStudentId(identity.studentId);
    saveReservationIdentity(identity);

    (async () => {
      try {
        const result = await fetchStudentProgress(identity);
        if (cancelled) return;
        if (!result.data) {
          setNotFound(true);
          return;
        }
        setProgress(result.data);
      } catch (err) {
        if (cancelled) return;
        setSearchError(err.message || t('page.studentProgressLoadError'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadKey, student?.email, student?.name, student?.studentId, t]);

  const activities = progress?.activities;
  const courses = progress?.courses?.items || [];
  const passport = progress?.passport;
  const englishTests = progress?.exams?.englishTestRegistrations || [];
  const bestepScores = progress?.exams?.bestep?.scores || [];
  const bestepAttendance = progress?.exams?.bestep?.attendance || [];
  const speakingPractice = progress?.speakingPractice;
  const hasExamData = englishTests.length > 0 || bestepScores.length > 0 || bestepAttendance.length > 0;

  return (
    <div className="student-progress-page public-reservation-page">
      <StudentRecordShell lead={t('page.studentProgressLead')}>

      {loading ? (
        <div className="public-card">
          <p className="text-muted mb-0">{t('home.loading') || '載入中...'}</p>
        </div>
      ) : null}

      {!loading && searchError ? (
        <div className="public-card">
          <p className="mb-3">{searchError}</p>
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setReloadKey((n) => n + 1)}>
            {t('studentFlow.retry')}
          </button>
        </div>
      ) : null}

      {!loading && !searchError && notFound ? (
        <div className="public-card">
          <h2 className="h5">{t('page.studentProgressEmptyTitle')}</h2>
          <p className="text-muted mb-0">{t('page.studentProgressNotFound')}</p>
        </div>
      ) : null}

      {!loading && progress ? (
        <>
          <div className="student-progress-grid">
            <section className="student-progress-card public-card student-progress-card--wide">
              <h2 className="h5">{t('page.studentProgressReservations')}</h2>
              {activities?.summary ? (
                <ul className="attendance-summary">
                  <li>{t('page.studentProgressAttended')}{activities.summary.attended}</li>
                  <li>{t('page.studentProgressNoShow')}{activities.summary.noShow}</li>
                  <li>{t('page.studentProgressUpcoming')}{activities.summary.upcoming}</li>
                  <li>{t('page.studentProgressTotal')}{activities.summary.total}</li>
                </ul>
              ) : null}

              <div className="student-progress-activity-grid mt-3">
                <ActivityRecordList
                  title={t('page.studentProgressNextUpcoming')}
                  records={Array.isArray(activities?.upcoming)
                    ? activities.upcoming
                    : (activities?.nextUpcoming ? [activities.nextUpcoming] : [])}
                  emptyText={t('page.studentProgressNoUpcoming')}
                  t={t}
                />
                <ActivityRecordList
                  title={t('page.studentProgressRecentActivities')}
                  records={activities?.recent || []}
                  emptyText={t('page.studentProgressNoRecent')}
                  t={t}
                />
              </div>

              <div className="d-flex flex-wrap gap-2 mt-3">
                <Link to="/events" className="btn btn-outline-primary btn-sm">
                  {t('nav.eventsBooking')}
                </Link>
              </div>
            </section>

            {speakingPractice ? <SpeakingPracticeSection practice={speakingPractice} t={t} /> : null}

            {passport?.hasRecord ? (
              <section className="student-progress-card public-card">
                <h2 className="h5">{t('page.studentProgressElpPoints')}</h2>
                <p className="student-progress-card__stat">
                  {passport.totalApprovedPoints} / {passport.threshold ?? 100}
                </p>
                <div className="progress-bar-wrapper mt-2">
                  <div
                    className="progress-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.max(0, Number(passport.totalApprovedPoints) || 0))}%`,
                    }}
                    role="progressbar"
                    aria-valuenow={passport.totalApprovedPoints}
                    aria-valuemin={0}
                    aria-valuemax={passport.threshold ?? 100}
                  />
                </div>
                <Link to="/student/english-learning-passport" className="btn btn-outline-primary btn-sm mt-3">
                  {t('page.studentProgressElpApply')}
                </Link>
              </section>
            ) : null}
          </div>

          {courses.length > 0 ? (
            <section className="student-progress-card public-card student-progress-card--wide mt-3">
              <h2 className="h5">{t('page.studentProgressCourses')}</h2>
              <ul className="student-progress-meta-list list-unstyled mb-2">
                {courses.map((row) => (
                  <li key={`${row.semester}-${row.className}`} className="student-progress-meta-list__item">
                    <span className="fw-semibold">{row.semester}</span>
                    <span>{row.className || '—'}</span>
                    {row.department ? <span className="text-muted small">{row.department}</span> : null}
                  </li>
                ))}
              </ul>
              <p className="text-muted small mb-0">{t('studentFlow.coursesDisclaimer')}</p>
            </section>
          ) : null}

          {hasExamData ? (
            <section className="student-progress-card public-card student-progress-card--wide mt-3">
              <h2 className="h5">{t('page.studentProgressExams')}</h2>

              {englishTests.length > 0 ? (
                <div className="mb-3">
                  <h3 className="h6">{t('page.studentProgressEnglishTestRegs')}</h3>
                  <ul className="student-progress-meta-list list-unstyled mb-0">
                    {englishTests.map((row) => (
                      <li key={row.id} className="student-progress-meta-list__item">
                        <span className="fw-semibold">{row.semester || '—'}</span>
                        <span>{ENGLISH_TEST_STATUS_KEYS[row.status] ? t(ENGLISH_TEST_STATUS_KEYS[row.status]) : row.status}</span>
                        {row.examType ? <span className="text-muted small">{row.examType}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {bestepScores.length > 0 ? (
                <div className="mb-3">
                  <h3 className="h6">{t('page.studentProgressBestepScores')}</h3>
                  <ul className="student-progress-meta-list list-unstyled mb-0">
                    {bestepScores.map((row) => (
                      <li key={`${row.semester}-${row.examDate}`} className="student-progress-meta-list__item">
                        <span className="fw-semibold">{row.semester}</span>
                        <span>{row.overallLevel || '—'}</span>
                        {row.totalScore != null ? (
                          <span className="text-muted small">{t('page.studentProgressTotalScore')} {row.totalScore}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {bestepAttendance.length > 0 ? (
                <div className="mb-2">
                  <h3 className="h6">{t('page.studentProgressBestepAttendance')}</h3>
                  <ul className="student-progress-meta-list list-unstyled mb-0">
                    {bestepAttendance.map((row) => (
                      <li key={`${row.semester}-${row.examType}-${row.examDate}`} className="student-progress-meta-list__item">
                        <span className="fw-semibold">{row.semester}</span>
                        <span>{formatBestepExamType(row.examType, t)}</span>
                        <span className="text-muted small">
                          {row.attended ? t('page.studentProgressBestepAttended') : t('page.studentProgressBestepAbsent')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <p className="text-muted small mb-0">{t('studentFlow.examsDisclaimer')}</p>
            </section>
          ) : null}

          <section className="student-progress-card public-card student-progress-card--wide mt-3">
            <h2 className="h6 mb-2">{t('page.studentProgressCertPath')}</h2>
            <p className="text-muted small mb-2">{t('page.studentProgressCertHint')}</p>
            <div className="d-flex flex-wrap gap-2 align-items-center">
              <Link to="/course-guide" className="btn btn-outline-secondary btn-sm">
                {t('page.studentProgressCertCta')}
              </Link>
              {!passport?.hasRecord ? (
                <Link to="/student/english-learning-passport" className="btn btn-link btn-sm px-0">
                  {t('page.studentProgressElpOptionalLink')}
                </Link>
              ) : null}
            </div>
          </section>
        </>
      ) : null}
      </StudentRecordShell>
    </div>
  );
}
