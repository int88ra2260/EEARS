import React from 'react';
import { Button } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-tw';
import { useLanguage } from '../../context/LanguageContext';
import { getEventLocationDisplay } from '../../utils/eventLocation';
import { calculateReservationTime } from '../../utils/reservationTime';
import { formatBookingCode } from '../../utils/bookingCode';
import { eventTypeFilterToQueryParam } from '../../utils/eventTypeQuery';
import EnglishTableTopicPanel from '../events/EnglishTableTopicPanel';
import EnglishTablePracticeGuide from '../events/EnglishTablePracticeGuide';
import { isEnglishTableEventType } from '../../utils/eventCapacityFields';
import CheckinQrCanvas from '../reservations/CheckinQrCanvas';

export default function BookingSuccessView({
  event,
  studentEmail,
  reservationId,
  bookingCode,
  successAt,
  onClose,
}) {
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const dateLocale = lang === 'en' ? 'en' : 'zh-tw';

  const safeEvent = event || {};
  const eventName = safeEvent.name || t('studentFlow.eventNameMissing');
  const eventDate = safeEvent.date || t('studentFlow.dateMissing');
  const eventStart = safeEvent.startTime || '--:--';
  const eventEnd = safeEvent.endTime || '--:--';
  const typeSlug = eventTypeFilterToQueryParam(safeEvent.eventType || 'all');
  const phrasebookPath = typeSlug && typeSlug !== 'all'
    ? `/guides/activity-phrasebook/${typeSlug}`
    : '/guides/activity-phrasebook';

  let openStartLabel = '';
  let openEndLabel = '';
  try {
    const { openStart, openEnd } = calculateReservationTime(safeEvent);
    openStartLabel = openStart.locale(dateLocale).format('YYYY/MM/DD dddd HH:mm');
    openEndLabel = openEnd.locale(dateLocale).format('YYYY/MM/DD dddd HH:mm');
  } catch {
    // ignore
  }

  const locationLabel = getEventLocationDisplay(safeEvent) || t('studentFlow.locationMissing');
  const emailLabel = studentEmail || t('studentFlow.emailFallback');
  const bookingIdLabel = formatBookingCode(bookingCode, reservationId);
  const timeLocale = lang === 'en' ? 'en-US' : 'zh-TW';
  const successAtLabel = new Date(successAt || Date.now()).toLocaleString(timeLocale);

  const handleMyReservations = () => {
    if (typeof onClose === 'function') onClose();
    navigate('/my-reservations');
  };

  const handleBookAnother = () => {
    if (typeof onClose === 'function') onClose();
    navigate('/events');
  };

  const handleProgress = () => {
    if (typeof onClose === 'function') onClose();
    navigate('/student/progress');
  };

  const handlePhrasebook = () => {
    if (typeof onClose === 'function') onClose();
    navigate(phrasebookPath);
  };

  return (
    <div className="booking-success">
      <div className="d-flex align-items-center gap-2">
        <div
          className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
          style={{ width: 36, height: 36, backgroundColor: '#198754', color: 'white' }}
        >
          <i className="fas fa-check" />
        </div>
        <div>
          <h4 className="mb-0">{t('studentFlow.successTitle')}</h4>
          <p className="text-muted mb-0 small">{t('studentFlow.successLead')}</p>
        </div>
      </div>

      <div className="alert alert-warning py-2 mt-2 mb-2">
        <strong>{t('studentFlow.bringIdTitle')}</strong>
        {' '}
        {t('studentFlow.bringIdBody')}
      </div>

      <div className="booking-success__columns">
        <div className="alert alert-info py-2 mb-2 mb-md-0">
          <strong>{t('studentFlow.eventInfo')}</strong>
          <div className="mt-1">
            <div><strong>{t('studentFlow.eventName')}</strong> {eventName}</div>
            <div><strong>{t('studentFlow.date')}</strong> {eventDate}</div>
            <div><strong>{t('studentFlow.time')}</strong> {eventStart} - {eventEnd}</div>
            <div><strong>{t('studentFlow.locationLabel')}</strong> {locationLabel}</div>
            {openStartLabel && openEndLabel ? (
              <>
                <div><strong>{t('studentFlow.openTime')}</strong> {openStartLabel}</div>
                <div><strong>{t('studentFlow.deadline')}</strong> {openEndLabel}</div>
              </>
            ) : null}
          </div>
        </div>

        <div className="alert alert-secondary py-2 mb-2 mb-md-0 text-center">
          <div><strong>{t('studentFlow.bookingCodeTitle')}</strong></div>
          <div className="mt-1">{bookingIdLabel === '（未提供）' ? t('studentFlow.notProvided') : bookingIdLabel}</div>
          <CheckinQrCanvas value={bookingIdLabel} size={180} className="booking-success__qr mt-2" />
          <div className="small text-muted mt-1">{t('studentFlow.showQrHint')}</div>
          <div className="small text-muted mt-1">{t('studentFlow.createdAtLabel')}{successAtLabel}</div>
        </div>
      </div>

      {isEnglishTableEventType(safeEvent.eventType) ? (
        <EnglishTablePracticeGuide variant="after-booking" />
      ) : null}
      <EnglishTableTopicPanel
        date={safeEvent.date}
        eventType={safeEvent.eventType}
        defaultOpen
        showPracticeLinks
      />

      <p className="small text-muted mb-0 mt-2">
        {t('studentFlow.emailNotice', { email: emailLabel })}
      </p>

      <div className="mt-2 d-flex flex-column flex-sm-row flex-wrap gap-2">
        <Button variant="primary" onClick={handleMyReservations}>
          {t('studentFlow.myReservations')}
        </Button>
        <Button variant="outline-primary" onClick={handlePhrasebook}>
          {t('studentFlow.phrasebook')}
        </Button>
        <Button variant="outline-primary" onClick={handleBookAnother}>
          {t('studentFlow.bookAnother')}
        </Button>
        <Button variant="outline-secondary" onClick={handleProgress}>
          {t('studentFlow.myProgress')}
        </Button>
      </div>
    </div>
  );
}
