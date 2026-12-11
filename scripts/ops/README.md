# EEARS 維運腳本（Windows IIS + Node）

本目錄是**正式上線入口**，取代手動在 CMD 逐條輸入 build / 複製 / 重啟。

## 先決條件（伺服器只做一次）

1. 已安裝 Node.js 20+、npm
2. `reservation-backend/.env` 已就緒（見 `.env.example`）
3. 註冊 PM2：

```bat
scripts\ops\setup-pm2.bat
```

或：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\ops\setup-pm2.ps1
```

開機自啟（建議以系統管理員執行一次）：

```bat
npm install -g pm2-windows-startup
pm2-startup install
pm2 save
```

4. （建議）安裝 GitHub self-hosted runner，讓 `main` CI 通過後自動部署：見 [SELF_HOSTED_RUNNER.md](./SELF_HOSTED_RUNNER.md)
5. 監控告警：在 `reservation-backend/.env` 設定 LINE（`OPS_ALERT_LINE_CHANNEL_TOKEN`、`OPS_ALERT_LINE_TO`）或 Email（`OPS_ALERT_EMAIL_TO`），送測試通知確認收得到，再以系統管理員註冊排程：

```powershell
cd reservation-backend; node scripts\ops-watchdog.js --test; cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\ops\setup-watchdog.ps1
```

每 5 分鐘檢查一次：`/api/health` 沒回應或資料庫異常（連續兩次才發）、兩次檢查間 PM2 重啟 3 次以上、最近備份超過 `BACKUP_HEALTH_MAX_AGE_HOURS`、後端或備份所在磁碟剩不到 `OPS_WATCHDOG_DISK_MIN_FREE_GB`（預設 10 GB）。異常開始與恢復各通知一次，未排除時每 6 小時再提醒。兩個管道都設定時各送一份，任一送出即算成功。執行紀錄在 `%LOCALAPPDATA%\EEARS\ops-watchdog.log`。

同一組通知設定也用在：

| 來源 | 何時通知 |
|------|----------|
| 後端（`services/opsAlertService.js`） | Gmail 暫時拒絕登入，或連續 5 封信寄送失敗；恢復寄送時再通知 |
| 後端 | 活動自動檢查有活動沒完成，或整批沒執行；學習有伴每日同步失敗或有錯誤筆數 |
| 後端 | 新學生回報（只含案件編號與類型）。`OPS_ALERT_STUDENT_FEEDBACK=false` 可關閉 |
| `.github/workflows/deploy-prod.yml` | 自動部署失敗；`main` 的 CI 失敗導致沒有部署 |

後端內部告警只記在記憶體，重啟後重新計算；後端整個掛掉由上面的外部監控負責。手動送一則通知：`node scripts\ops-notify.js "<標題>" "<內容>"`。

LINE 設定（LINE Notify 已於 2025 年停止服務，改用官方帳號）：

1. 在 [LINE Official Account Manager](https://manager.line.biz/) 建立官方帳號，設定裡啟用 Messaging API。
2. 到 [LINE Developers Console](https://developers.line.biz/console/) 該 channel 的「Messaging API」分頁發行 Channel access token（long-lived），填入 `OPS_ALERT_LINE_CHANNEL_TOKEN`。
3. 「Basic settings」分頁的「Your user ID」填入 `OPS_ALERT_LINE_TO`，並用手機加這個官方帳號為好友。

免費的輕用量方案每月 200 則推播，按收件人數計。超過額度 LINE 會拒送，所以建議同時設定 Email 當備援。

## 執行帳號與寫入權限

PM2 以一般權限執行。`D:\EEARS` 繼承的權限只讓 `Users` 讀取，後端要寫入的目錄必須另外給 `Users` 修改權限，目前是 `reservation-backend\uploads`、`data`、`private`。新增的上傳根目錄要比照設定（系統管理員執行）：

```powershell
icacls D:\EEARS\reservation-backend\<目錄> /grant "BUILTIN\Users:(OI)(CI)(M)"
```

用系統管理員身分手動建立的子目錄，若不在上述目錄底下，PM2 會寫不進去。

## GitHub 自動部署

| 項目 | 說明 |
|------|------|
| 觸發 | `.github/workflows/deploy-prod.yml`：`main` 上 **CI** 成功完成後 |
| 行為 | 於 `D:\EEARS`：備份 `siteStats.json` → `git fetch` → `reset --hard origin/main` → 還原統計檔 → `deploy.ps1` |
| Runner | label `eears-prod`（僅這台生產機） |
| 不自動做 | migration、改寫 `.env`、對 PR／fork 部署 |
| 執行時資料 | `reservation-backend/data/siteStats.json`（瀏覽人次）不進版控；deploy workflow 會保留 |

手機 Cursor：合併 PR 到 `main` → 等 Actions 綠燈即可；無需遠端登入本機。

Runner 離線或失敗時的手動 fallback：

```bat
cd /d D:\EEARS
copy /Y reservation-backend\data\siteStats.json %TEMP%\eears-siteStats-backup.json
git fetch origin
git checkout main
git reset --hard origin/main
if exist %TEMP%\eears-siteStats-backup.json copy /Y %TEMP%\eears-siteStats-backup.json reservation-backend\data\siteStats.json
scripts\ops\deploy.bat
```

## 日常指令

| 情境 | 指令 |
|------|------|
| 完整上線（前端 build → 同步到後端 `build/` → 重啟 → 健康檢查） | `scripts\ops\deploy.bat` |
| 只更新前端 SPA（不重啟 Node） | `powershell -File scripts\ops\deploy.ps1 -FrontendOnly` |
| 桌面捷徑啟動／重啟後端（有 PM2 用 PM2，否則 foreground `node server.js`） | `scripts\ops\start-backend.bat` |
| 只重啟後端 | `scripts\ops\restart-backend.bat` |
| 首次 / 重建 PM2 | `scripts\ops\setup-pm2.bat` |

進階參數（PowerShell）：

```powershell
# 略過 npm ci（依賴未變時較快）
.\scripts\ops\deploy.ps1 -SkipInstall

# 沿用已存在的 frontend/build，只同步 + 重啟
.\scripts\ops\deploy.ps1 -SkipBuild -SkipInstall

# 後端也跑 npm ci --omit=dev
.\scripts\ops\deploy.ps1 -InstallBackendDeps

# 重啟但不跑 post-deploy-check
.\scripts\ops\restart-backend.ps1 -SkipHealthCheck
```

## 架構對應

```
reservation-frontend  npm run build
        │
        ▼ robocopy /MIR
reservation-backend/build/   ← Express 靜態 + SPA fallback
        │
        ▼
PM2: eears-backend (ecosystem.config.cjs)  →  :3000
        │
        ▼
IIS reverse proxy (public/web.config)
```

## 檔案一覽

| 檔案 | 用途 |
|------|------|
| `_common.ps1` | 共用函式（路徑、同步、PM2、就緒檢查） |
| `deploy.ps1` / `deploy.bat` | 正式部署 |
| `restart-backend.ps1` / `.bat` | 只重啟後端 |
| `setup-pm2.ps1` / `.bat` | 一次性程序註冊 |
| `setup-watchdog.ps1` | 註冊監控告警排程（`reservation-backend/scripts/ops-watchdog.js`） |
| `SELF_HOSTED_RUNNER.md` | 生產機 GitHub runner 一次性設定 |
| `../reservation-backend/ecosystem.config.cjs` | PM2 程序定義 |
| `../../.github/workflows/deploy-prod.yml` | CI 成功後自動拉碼部署 |

完整 runbook 見 `reservation-backend/docs/DEPLOYMENT_CHECKLIST.md`。
