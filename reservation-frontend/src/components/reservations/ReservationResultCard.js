/**
 * 單筆預約結果：活動名稱、日期時間、登入後取消
 */
import React, { useState } from 'react';
import dayjs from 'dayjs';
import { Button, Modal } from 'react-bootstrap';
import { useLanguage } from '../../context/LanguageContext';
import { canCancelReservation } from '../../hooks/useReservationLookup';
import { RESERVATION_CUTOFF_HOURS } from '../../constants/reservationRules';
import StatusBadge from '../ui/StatusBadge';
import { formatBookingCode } from '../../utils/bookingCode';
import { reservationTiming } from '../../utils/reservationRecordGroups';
import EnglishTableTopicPanel from '../events/EnglishTableTopicPanel';
import EnglishTablePracticeGuide from '../events/EnglishTablePracticeGuide';
import { isEnglishTableEventType } from '../../utils/eventCapacityFields';
import CheckinQrCanvas from './CheckinQrCanvas';
import './ReservationResultCard.css';

export default function ReservationResultCard({
  record,
  cancelingReservationId,
  cancelLoading = false,
  cancelError = '',
  onConfirmCancel,
}) {
  const { t } = useLanguage();
  const [qrOpen, setQrOpen] = useState(false);
  const canCancel = canCancelReservation(record);
  const eventStart = dayjs(`${record.date}T${record.startTime}`);
  const twoHoursBefore = eventStart.subtract(RESERVATION_CUTOFF_HOURS, 'hour');
  const isThisCanceling = cancelingReservationId === record.id;
  const bookingIdRaw = formatBookingCode(record.bookingCode, record.reservationId || record.id);
  const bookingMissing = bookingIdRaw === '（未提供）';
  const bookingId = bookingMissing ? t('studentFlow.notProvided') : bookingIdRaw;
  const timing = reservationTiming(record);
  const ended = timing === 'ended';
  const canShowQr = !ended && !bookingMissing;
  const createdAtRaw = record.createdAt || record.timestamp || null;
  const createdAtLabel = createdAtRaw
    ? dayjs(createdAtRaw).format('YYYY/MM/DD HH:mm')
    : t('studentFlow.notProvided');
  const statusHelper = canCancel
    ? t('studentFlow.cancelHelper')
    : timing === 'in_progress'
      ? t('studentFlow.inProgressHelper')
      : t('studentFlow.upcomingHelper');

  if (ended) {
    return (
      <div className="reservation-result-card reservation-result-card--ended">
        <div className="reservation-result-card-main">
          <div className="reservation-result-card-badges">
            <StatusBadge variant="neutral" className="status-badge--ended">{t('studentFlow.ended')}</StatusBadge>
          </div>
          <div className="reservation-result-card-event">{record.eventName}</div>
          <div className="reservation-result-card-meta">
            <span>{record.date}</span>
            <span>{record.startTime} – {record.endTime}</span>
            <span>{t('studentFlow.bookingCode', { code: bookingId })}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="reservation-result-card">
      <div className="reservation-result-card-main">
        <div className="reservation-result-card-badges" aria-label={t('page.reservationCardStatusAria')}>
          {isThisCanceling ? (
            <StatusBadge variant="warning">{t('page.reservationBadgeCanceling')}</StatusBadge>
          ) : canCancel ? (
            <StatusBadge variant="success">{t('page.reservationBadgeCancelable')}</StatusBadge>
          ) : timing === 'in_progress' ? (
            <StatusBadge variant="info">{t('studentFlow.inProgress')}</StatusBadge>
          ) : (
            <StatusBadge variant="warning">{t('studentFlow.startingSoon')}</StatusBadge>
          )}
        </div>
        <div className="reservation-result-card-event">{record.eventName}</div>
        <div className="reservation-result-card-meta">
          <span>{t('studentFlow.bookingCode', { code: bookingId })}</span>
          <span>{t('studentFlow.createdAt', { time: createdAtLabel })}</span>
          <span>{record.date}</span>
          <span>{record.startTime} – {record.endTime}</span>
          <span>{t('studentFlow.location', { place: record.location || t('studentFlow.locationPending') })}</span>
        </div>
        <div className="text-muted small mt-1">{statusHelper}</div>
        {isEnglishTableEventType(record.eventType) ? (
          <EnglishTablePracticeGuide variant="reservation" />
        ) : null}
        <EnglishTableTopicPanel
          date={record.date}
          eventType={record.eventType}
          defaultOpen={false}
          showPracticeLinks
          showReviewLinks
          practiceByQuestion={record.practiceByQuestion}
        />
      </div>
      <div className="reservation-result-card-actions">
        {canShowQr ? (
          <Button
            type="button"
            variant="outline-primary"
            size="sm"
            onClick={() => setQrOpen(true)}
          >
            {t('studentFlow.showQr')}
          </Button>
        ) : null}
        {canCancel ? (
          <div>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => onConfirmCancel(record.id)}
              disabled={cancelLoading && isThisCanceling}
            >
              {cancelLoading && isThisCanceling ? t('studentFlow.processing') : t('page.reservationCancelBtn')}
            </button>
            {isThisCanceling && cancelError ? (
              <div className="alert alert-danger py-2 mt-2" role="alert">
                {cancelError}
              </div>
            ) : null}
          </div>
        ) : (
          <small className="text-muted">
            {t('page.reservationCancelDeadline')}: {twoHoursBefore.format('MM/DD HH:mm')}
          </small>
        )}
      </div>
      {canShowQr ? (
        <Modal
          show={qrOpen}
          onHide={() => setQrOpen(false)}
          centered
          contentClassName="reservation-checkin-qr-modal"
        >
          <Modal.Header closeButton>
            <Modal.Title>{t('studentFlow.qrTitle')}</Modal.Title>
          </Modal.Header>
          <Modal.Body className="text-center">
            <div className="fw-semibold">{record.eventName}</div>
            <div className="text-muted small mb-2">
              {record.date}　{record.startTime} – {record.endTime}
            </div>
            <div className="mb-2">
              {t('studentFlow.checkinCode')} <strong>{bookingId}</strong>
            </div>
            {qrOpen ? (
              <CheckinQrCanvas value={bookingId} size={260} className="reservation-checkin-qr" />
            ) : null}
            <div className="small text-muted mt-2">{t('studentFlow.qrHint')}</div>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setQrOpen(false)}>
              {t('studentFlow.close')}
            </Button>
          </Modal.Footer>
        </Modal>
      ) : null}
    </div>
  );
}
