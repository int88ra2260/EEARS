/**
 * 預約查詢結果列表：依學期分組，尚未結束的場次在前，已結束的場次可收合
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import ReservationResultCard from './ReservationResultCard';
import SkeletonCard from '../ui/SkeletonCard';
import EmptyState from '../ui/EmptyState';
import { buildReservationSemesterViews } from '../../utils/reservationRecordGroups';
import './ReservationResultList.css';

export default function ReservationResultList({
  records,
  cancelingReservationId,
  cancelLoading,
  cancelError,
  searchError,
  onConfirmCancel,
  hasSearched,
  loading,
  signedIn = false,
  onRetry,
}) {
  const { t } = useLanguage();
  const [semesterId, setSemesterId] = useState(null);
  const [endedPreference, setEndedPreference] = useState(null);
  const views = useMemo(() => buildReservationSemesterViews(records), [records]);
  const active = views.find((view) => view.id === semesterId)
    || views.find((view) => view.isCurrent)
    || views[0]
    || null;
  const endedOpen = active
    && endedPreference?.id === active.id
    ? endedPreference.open
    : Boolean(active && active.upcoming.length === 0 && active.ended.length > 0);

  if (loading && hasSearched) {
    return (
      <section
        className="reservation-result-list reservation-result-list--loading"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="reservation-result-list-cards">
          {Array.from({ length: 4 }).map((_, idx) => (
            <SkeletonCard key={idx} lines={3} titleHeight={14} />
          ))}
        </div>
      </section>
    );
  }

  if (!hasSearched) {
    return (
      <section className="reservation-result-list reservation-result-list--empty" aria-live="polite">
        <EmptyState
          icon="search"
          description={t('page.reservationSearchHint')}
        />
      </section>
    );
  }

  if (!records || records.length === 0) {
    const signedInEmpty = signedIn && !searchError;
    return (
      <section className="reservation-result-list reservation-result-list--empty" aria-live="polite">
        <EmptyState
          icon={searchError ? 'warning' : 'inbox'}
          title={searchError ? t('studentFlow.loadFailed') : (signedInEmpty ? t('studentFlow.noneYet') : t('page.reservationNoRecords'))}
          description={
            searchError ? (
              signedIn
                ? t('studentFlow.loadFailedSignedIn')
                : t('studentFlow.loadFailedGuest')
            ) : signedInEmpty ? (
              t('studentFlow.noneSignedIn')
            ) : (
              <div>
                <div className="mb-2">{t('studentFlow.noneGuestLead')}</div>
                <ul className="text-start mb-0" style={{ paddingLeft: '1.25rem' }}>
                  <li>{t('studentFlow.checkStudentId')}</li>
                  <li>{t('studentFlow.checkName')}</li>
                  <li>{t('studentFlow.checkEmail')}</li>
                </ul>
                <div className="mt-3">{t('studentFlow.stillMissing')}</div>
              </div>
            )
          }
          actions={
            <>
              {searchError && onRetry ? (
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm"
                  onClick={onRetry}
                >
                  {t('studentFlow.retry')}
                </button>
              ) : null}
              {!signedIn ? (
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                >
                  {t('studentFlow.searchAgain')}
                </button>
              ) : null}
              <Link className="btn btn-primary btn-sm" to="/events">
                {t('studentFlow.browseWeek')}
              </Link>
              {!searchError && !signedIn ? (
                <>
                  <a className="btn btn-outline-secondary btn-sm" href="/about#contact">
                    {t('studentFlow.contactUs')}
                  </a>
                  <a className="btn btn-outline-secondary btn-sm" href="mailto:emicenter@mail.nsysu.edu.tw">
                    {t('studentFlow.emailUs')}
                  </a>
                </>
              ) : null}
            </>
          }
        />
      </section>
    );
  }

  if (!active) return null;

  const semesterLabel = active.isCurrent
    ? t('studentFlow.semesterCurrent', { label: active.label })
    : active.label;
  const endedNote = active.ended.length
    ? t('studentFlow.resultMetaEnded', { count: active.ended.length })
    : '';

  return (
    <section className="reservation-result-list" aria-labelledby="reservation-result-title">
      <div className="reservation-result-list-header">
        <h2 id="reservation-result-title" className="reservation-result-list-title">
          {t('page.reservationResultTitle')}
        </h2>
        <p className="reservation-result-list-meta text-muted small mb-0">
          {t('studentFlow.resultMeta', {
            total: records.length,
            semester: semesterLabel,
            upcoming: active.upcoming.length,
            endedNote,
          })}
        </p>
      </div>
      <div className="reservation-semester-tabs" role="tablist" aria-label={t('studentFlow.semesterTabsAria')}>
        {views.map((view) => {
          const selected = view.id === active.id;
          return (
            <button
              key={view.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`reservation-semester-tab${selected ? ' is-active' : ''}`}
              onClick={() => setSemesterId(view.id)}
            >
              <span>{view.label}</span>
              {view.isCurrent ? <span className="reservation-semester-tab__current">{t('studentFlow.thisSemester')}</span> : null}
              <span className="reservation-semester-tab__count">{view.records.length}</span>
            </button>
          );
        })}
      </div>
      {active.records.length === 0 ? (
        <EmptyState
          icon="inbox"
          title={t('studentFlow.semesterEmptyTitle', { semester: active.label })}
          description={t('studentFlow.semesterEmptyDesc')}
        />
      ) : (
        <>
          {active.upcoming.length > 0 ? (
            <div className="reservation-result-list-cards">
              {active.upcoming.map((record) => (
                <ReservationResultCard
                  key={record.id}
                  record={record}
                  cancelingReservationId={cancelingReservationId}
                  cancelLoading={cancelLoading}
                  cancelError={cancelError}
                  onConfirmCancel={onConfirmCancel}
                />
              ))}
            </div>
          ) : null}
          {active.ended.length > 0 ? (
            <section className="reservation-ended-section" aria-label={t('studentFlow.endedAria')}>
              <button
                type="button"
                className="reservation-ended-toggle"
                aria-expanded={endedOpen}
                onClick={() => setEndedPreference({ id: active.id, open: !endedOpen })}
              >
                <span className="reservation-ended-toggle__label">{t('studentFlow.ended')}</span>
                <span className="reservation-ended-toggle__count">{t('studentFlow.endedCount', { count: active.ended.length })}</span>
                <span className="reservation-ended-toggle__action">{endedOpen ? t('studentFlow.collapse') : t('studentFlow.expand')}</span>
              </button>
              {endedOpen ? (
                <div className="reservation-result-list-cards reservation-result-list-cards--ended">
                  {active.ended.map((record) => (
                    <ReservationResultCard
                      key={record.id}
                      record={record}
                      cancelingReservationId={cancelingReservationId}
                      cancelLoading={cancelLoading}
                      cancelError={cancelError}
                      onConfirmCancel={onConfirmCancel}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      )}
      <p className="reservation-result-list-next mt-3 mb-2">{t('page.reservationResultNextHint')}</p>
      <div className="d-flex flex-wrap gap-2">
        <Link className="btn btn-primary btn-sm" to="/events">
          {t('page.reservationResultBookAnother')}
        </Link>
        <Link className="btn btn-outline-secondary btn-sm" to="/student/progress">
          {t('page.reservationResultProgress')}
        </Link>
      </div>
    </section>
  );
}
