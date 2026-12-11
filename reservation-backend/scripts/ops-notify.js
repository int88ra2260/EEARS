#!/usr/bin/env node
/**
 * 從命令列送一則維運通知（給部署流程等外部腳本用）。
 *   node scripts/ops-notify.js "<標題>" "<內容>"
 * 沒有設定通知管道時只印警告，不讓呼叫端失敗。
 */
const os = require('os');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { notify, configuredChannels } = require('../utils/opsNotify');

async function main() {
  const [subject, text = ''] = process.argv.slice(2);
  if (!subject) {
    console.error('用法：node scripts/ops-notify.js "<標題>" "<內容>"');
    return 1;
  }
  if (!configuredChannels().length) {
    console.warn('沒有設定通知管道，略過');
    return 0;
  }
  const time = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
  const report = await notify({ subject, text: `主機：${os.hostname()}\n時間：${time}\n\n${text}` });
  console.log(report);
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`通知送出失敗：${err.message}`);
    process.exit(1);
  });
