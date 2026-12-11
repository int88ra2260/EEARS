const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const { Op } = require('sequelize');
const { Event } = require('../models');
const { runEventAutoCheck } = require('../services/eventAutoCheckService');
const opsAlerts = require('../services/opsAlertService');
const { TAIPEI_TIME_ZONE } = require('../utils/time');

const ALERT_KEY = 'job:event-auto-check';
const ALERT_LABEL = '活動自動檢查';

dayjs.extend(utc);
dayjs.extend(timezone);

const TZ = process.env.TZ || 'Asia/Taipei';

function msUntilNextRun() {
  const now = dayjs().tz(TZ);
  let next = now.hour(23).minute(59).second(59).millisecond(0);
  if (!next.isAfter(now)) {
    next = next.add(1, 'day');
  }
  return Math.max(1000, next.diff(now));
}

async function runScheduledEventAutoCheck(logger) {
  const today = dayjs().tz(TZ).format('YYYY-MM-DD');
  const events = await Event.findAll({
    where: {
      date: {
        [Op.eq]: today,
      },
      autoCheckCompleted: false,
    },
    attributes: ['id', 'name'],
  });

  if (!events.length) {
    logger.info(`[event-auto-check] ${today} 無待處理活動`);
    return;
  }

  logger.info(`[event-auto-check] ${today} 啟動自動檢查，待處理 ${events.length} 場`);
  const failedIds = [];
  for (const event of events) {
    try {
      const result = await runEventAutoCheck({
        eventId: event.id,
        triggeredBy: 'scheduler_235959',
        recordedBy: 'system:scheduler',
      });
      if (result.ok) {
        logger.info(`[event-auto-check] 活動 ${event.id} (${event.name}) 完成`);
      } else if (result.alreadyCompleted) {
        logger.info(`[event-auto-check] 活動 ${event.id} (${event.name}) 已完成，略過`);
      } else {
        logger.warn(`[event-auto-check] 活動 ${event.id} (${event.name}) 未處理: ${result.error || 'unknown'}`);
        failedIds.push(event.id);
      }
    } catch (error) {
      logger.error(`[event-auto-check] 活動 ${event.id} (${event.name}) 處理失敗`, error);
      failedIds.push(event.id);
    }
  }

  if (failedIds.length) {
    opsAlerts.raise(
      ALERT_KEY,
      ALERT_LABEL,
      `${today} 有 ${failedIds.length}／${events.length} 場活動自動檢查沒有完成（活動 ID：${failedIds.join('、')}），出缺席與違規可能沒有記錄，請到後台確認。`,
    );
  } else {
    opsAlerts.resolve(ALERT_KEY, `${today} 的 ${events.length} 場活動已全部完成自動檢查。`);
  }
}

function startEventAutoCheckScheduler(logger) {
  const scheduleNext = () => {
    const delay = msUntilNextRun();
    setTimeout(async () => {
      try {
        await runScheduledEventAutoCheck(logger);
      } catch (error) {
        logger.error('[event-auto-check] 排程執行失敗', error);
        opsAlerts.raise(ALERT_KEY, ALERT_LABEL, `今晚的活動自動檢查整批沒有執行（${error.name || 'Error'}），出缺席與違規都沒有記錄，請到後台確認。`);
      } finally {
        scheduleNext();
      }
    }, delay);
  };

  logger.info(`[event-auto-check] 每日 23:59:59 (${TAIPEI_TIME_ZONE}) 自動檢查排程已啟動`);
  scheduleNext();
}

module.exports = {
  startEventAutoCheckScheduler,
  runScheduledEventAutoCheck,
};
