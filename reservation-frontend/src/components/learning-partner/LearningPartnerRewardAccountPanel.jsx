import React, { useCallback, useEffect, useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Spinner from 'react-bootstrap/Spinner';
import Table from 'react-bootstrap/Table';
import {
  exportLearningPartnerRewardAccountsCsv,
  fetchLearningPartnerRewardAccounts,
  notifyLearningPartnerRewardAccounts,
  notifyLearningPartnerRewardAccountsDemo,
  downloadLearningPartnerExport,
  fetchLearningPartnerRewardAccountPassbookBlob,
} from '../../services/learningPartnerAdminApi';
import { getDefaultLearningPartnerOpsSemester, SEMESTER_OPTIONS } from '../../utils/semesterUtils';

const REWARD_SEMESTER_OPTIONS = SEMESTER_OPTIONS.filter((opt) => opt.value !== '');

const STATUS_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待填寫' },
  { value: 'submitted', label: '已填寫' },
  { value: 'locked', label: '逾期未填' },
];

function statusBadge(status) {
  if (status === 'submitted') return <Badge bg="success">已填寫</Badge>;
  if (status === 'locked') return <Badge bg="danger">逾期未填</Badge>;
  return <Badge bg="warning" text="dark">待填寫</Badge>;
}

function formatMoney(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `NT$ ${n.toLocaleString('zh-TW')}`;
}

function awardLabel(row) {
  if (row.awardType === 'individual_special') return '個人特別獎';
  if (row.rank != null) return `第 ${row.rank} 名`;
  return row.awardTypeLabel || '名次獎';
}

export default function LearningPartnerRewardAccountPanel({
  token,
  semester: controlledSemester,
  onSemesterChange,
}) {
  const [internalSemester, setInternalSemester] = useState(
    controlledSemester || getDefaultLearningPartnerOpsSemester() || '114-2'
  );
  const semester = controlledSemester ?? internalSemester;
  const setSemester = (value) => {
    if (onSemesterChange) onSemesterChange(value);
    else setInternalSemester(value);
  };

  const [statusFilter, setStatusFilter] = useState('all');
  const [rows, setRows] = useState([]);
  const [testRows, setTestRows] = useState([]);
  const [summary, setSummary] = useState({ total: 0, submitted: 0, pending: 0, locked: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [notifying, setNotifying] = useState(false);
  const [demoNotifying, setDemoNotifying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [passbookLoadingId, setPassbookLoadingId] = useState(null);
  const [passbookView, setPassbookView] = useState(null);

  useEffect(() => () => {
    if (passbookView?.url) URL.revokeObjectURL(passbookView.url);
  }, [passbookView]);

  const handleViewPassbook = async (row) => {
    setPassbookLoadingId(row.id);
    setError('');
    try {
      const blob = await fetchLearningPartnerRewardAccountPassbookBlob(token, row.id);
      setPassbookView({
        url: URL.createObjectURL(blob),
        title: `${row.studentId} ${row.studentName}`,
      });
    } catch (err) {
      setError(err.message || '載入存摺照片失敗');
    } finally {
      setPassbookLoadingId(null);
    }
  };

  const renderPassbookCell = (row) => (
    row.hasPassbookImage ? (
      <Button
        variant="outline-primary"
        size="sm"
        onClick={() => handleViewPassbook(row)}
        disabled={passbookLoadingId === row.id}
      >
        {passbookLoadingId === row.id ? '載入中…' : '查看'}
      </Button>
    ) : '—'
  );

  const loadList = useCallback(async () => {
    if (!token || !semester) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchLearningPartnerRewardAccounts(token, {
        semester,
        status: statusFilter,
      });
      setRows(data.data || []);
      setTestRows(data.testData || []);
      setSummary(data.summary || { total: 0, submitted: 0, pending: 0, locked: 0 });
    } catch (err) {
      setRows([]);
      setTestRows([]);
      setError(err.message || '載入失敗');
    } finally {
      setLoading(false);
    }
  }, [token, semester, statusFilter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleNotify = async () => {
    if (!deadlineDate) {
      setError('請選擇填寫截止日期');
      return;
    }
    setNotifying(true);
    setError('');
    setSuccessMessage('');
    try {
      const result = await notifyLearningPartnerRewardAccounts(token, {
        semester,
        deadlineDate,
      });
      setShowNotifyModal(false);
      setSuccessMessage(
        `已排入 ${result.queued || 0} 封獲獎通知（對象 ${result.recipientCount || 0} 筆`
        + `：名次獎 ${result.rankRecipientCount || 0}、個人特別獎 ${result.individualRecipientCount || 0}`
        + `${result.skippedNoEmail ? `，缺信箱略過 ${result.skippedNoEmail}` : ''}）。截止：${result.deadlineDisplay}前。`
      );
      await loadList();
    } catch (err) {
      setError(err.message || '寄送失敗');
    } finally {
      setNotifying(false);
    }
  };

  const handleDemoNotify = async () => {
    setDemoNotifying(true);
    setError('');
    setSuccessMessage('');
    try {
      const result = await notifyLearningPartnerRewardAccountsDemo(token, {
        semester,
        deadlineDate: deadlineDate || undefined,
      });
      setSuccessMessage(
        `已寄出中心 DEMO 雙獎通知 ${result.queued || 0} 封至 ${result.demoEmail || 'emicenter@mail.nsysu.edu.tw'}`
        + `（名次獎 + 個人特別獎；測試資料不列入正式核銷）。截止：${result.deadlineDisplay}前。`
      );
      await loadList();
    } catch (err) {
      setError(err.message || '中心 DEMO 寄送失敗');
    } finally {
      setDemoNotifying(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      const blob = await exportLearningPartnerRewardAccountsCsv(token, semester);
      downloadLearningPartnerExport(
        blob,
        `learning-partner-reward-accounts-${semester}.csv`
      );
    } catch (err) {
      setError(err.message || '匯出失敗');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <Alert variant="light" className="border mb-4">
        <div className="fw-semibold mb-1">獲獎通知與帳戶填寫</div>
        <ol className="mb-0 ps-3 small">
          <li>先在「團體名次」完成名次計算，確認前 20 名積分獎勵與個人特別獎正確。</li>
          <li>在此輸入填寫截止日後「一鍵寄送」；會同時寄出名次獎與個人特別獎通知（同一人獲雙獎會收到兩封信、兩筆填寫）。</li>
          <li>逾期未填會上鎖；可由此查看填寫狀態並匯出核銷用 CSV（不含測試 DEMO）。</li>
          <li>中心帳 EMICENTER 僅供測試，顯示於下方「測試 DEMO」區，不會混入正式名單。</li>
        </ol>
      </Alert>

      <div className="card mb-4">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-md-3">
              <Form.Label>學期</Form.Label>
              <Form.Select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                disabled={loading || notifying}
              >
                {REWARD_SEMESTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </Form.Select>
            </div>
            <div className="col-md-3">
              <Form.Label>填寫狀態</Form.Label>
              <Form.Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                disabled={loading}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </Form.Select>
            </div>
            <div className="col-md-6 d-flex flex-wrap gap-2">
              <Button variant="outline-secondary" onClick={loadList} disabled={loading || notifying || demoNotifying}>
                {loading ? <><Spinner size="sm" className="me-2" />載入中</> : '重新載入'}
              </Button>
              <Button variant="primary" onClick={() => setShowNotifyModal(true)} disabled={notifying || demoNotifying || loading}>
                一鍵寄送獲獎通知
              </Button>
              <Button
                variant="outline-warning"
                onClick={handleDemoNotify}
                disabled={notifying || demoNotifying || loading}
              >
                {demoNotifying ? 'DEMO 寄送中…' : '寄送中心雙獎 DEMO'}
              </Button>
              <Button variant="outline-success" onClick={handleExport} disabled={exporting || !summary.total}>
                {exporting ? '匯出中…' : '匯出 CSV'}
              </Button>
            </div>
          </div>

          {error ? <Alert variant="danger" className="mt-3 mb-0">{error}</Alert> : null}
          {successMessage ? <Alert variant="success" className="mt-3 mb-0">{successMessage}</Alert> : null}
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted small">通知／填寫對象</div>
              <div className="fs-3 fw-bold">{summary.total}</div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted small">已填寫</div>
              <div className="fs-3 fw-bold text-success">{summary.submitted}</div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted small">待填寫</div>
              <div className="fs-3 fw-bold text-warning">{summary.pending}</div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted small">逾期未填</div>
              <div className="fs-3 fw-bold text-danger">{summary.locked}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="card mb-4">
        <div className="card-header fw-semibold">正式名單（帳戶填寫狀態）</div>
        <div className="card-body p-0">
          {loading && rows.length === 0 ? (
            <div className="text-center py-5">
              <Spinner animation="border" />
              <p className="text-muted mt-3 mb-0">載入中…</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="text-center text-muted py-5 px-3">
              尚無正式資料。請先寄送獲獎通知；中心測試帳不會出現在此。
            </div>
          ) : (
            <div className="table-responsive">
              <Table hover className="mb-0 align-middle">
                <thead className="table-light">
                  <tr>
                    <th>獎項</th>
                    <th>學號</th>
                    <th>姓名</th>
                    <th>隊伍</th>
                    <th className="text-end">獎勵</th>
                    <th>狀態</th>
                    <th>截止</th>
                    <th>帳戶類型</th>
                    <th>提交時間</th>
                    <th>存摺照片</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{awardLabel(row)}</td>
                      <td>{row.studentId}</td>
                      <td>{row.studentName}</td>
                      <td>
                        <div>{row.teamName || (row.teamId ? `團體 #${row.teamId}` : '—')}</div>
                        {row.teamId ? <div className="small text-muted">ID {row.teamId}</div> : null}
                      </td>
                      <td className="text-end">{formatMoney(row.rewardAmount)}</td>
                      <td>{statusBadge(row.status)}</td>
                      <td>{row.deadlineDisplay || '—'}</td>
                      <td>
                        {row.accountType === 'post_office' ? '郵局'
                          : row.accountType === 'bank' ? '銀行' : '—'}
                      </td>
                      <td className="small">
                        {row.submittedAt
                          ? new Date(row.submittedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
                          : '—'}
                      </td>
                      <td>{renderPassbookCell(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </div>
      </div>

      <div className="card border-warning">
        <div className="card-header fw-semibold bg-warning-subtle">
          測試 DEMO（EMICENTER｜不納入正式核銷／匯出）
        </div>
        <div className="card-body p-0">
          {testRows.length === 0 ? (
            <div className="text-center text-muted py-4 px-3">
              尚無測試資料。可按「寄送中心雙獎 DEMO」建立名次獎＋個人特別獎兩筆並寄信。
            </div>
          ) : (
            <div className="table-responsive">
              <Table hover className="mb-0 align-middle">
                <thead className="table-light">
                  <tr>
                    <th>獎項</th>
                    <th>學號</th>
                    <th>姓名</th>
                    <th>隊伍</th>
                    <th className="text-end">獎勵</th>
                    <th>狀態</th>
                    <th>截止</th>
                    <th>帳戶類型</th>
                    <th>提交時間</th>
                    <th>存摺照片</th>
                  </tr>
                </thead>
                <tbody>
                  {testRows.map((row) => (
                    <tr key={row.id}>
                      <td>{awardLabel(row)}</td>
                      <td>{row.studentId}</td>
                      <td>{row.studentName}</td>
                      <td>
                        <div>{row.teamName || (row.teamId ? `團體 #${row.teamId}` : '—')}</div>
                        {row.teamId ? <div className="small text-muted">ID {row.teamId}</div> : null}
                      </td>
                      <td className="text-end">{formatMoney(row.rewardAmount)}</td>
                      <td>{statusBadge(row.status)}</td>
                      <td>{row.deadlineDisplay || '—'}</td>
                      <td>
                        {row.accountType === 'post_office' ? '郵局'
                          : row.accountType === 'bank' ? '銀行' : '—'}
                      </td>
                      <td className="small">
                        {row.submittedAt
                          ? new Date(row.submittedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
                          : '—'}
                      </td>
                      <td>{renderPassbookCell(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </div>
      </div>

      <Modal show={Boolean(passbookView)} onHide={() => setPassbookView(null)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title>存摺照片：{passbookView?.title}</Modal.Title>
        </Modal.Header>
        <Modal.Body className="text-center">
          {passbookView ? (
            <img
              src={passbookView.url}
              alt={`${passbookView.title} 的存摺照片`}
              className="img-fluid"
            />
          ) : null}
        </Modal.Body>
      </Modal>

      <Modal show={showNotifyModal} onHide={() => !notifying && setShowNotifyModal(false)} centered>
        <Modal.Header closeButton={!notifying}>
          <Modal.Title>一鍵寄送獲獎通知</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-3">
            將寄給本學期<strong>名次獎</strong>（積分獎勵金額 &gt; 0）隊伍成員，以及<strong>個人特別獎</strong>得主。
            同一人獲兩獎會收到兩封信、建立兩筆填寫紀錄。學生須登入後分別填寫；逾期未填會上鎖。
          </p>
          <Form.Group>
            <Form.Label>帳戶資料填寫截止日</Form.Label>
            <Form.Control
              type="date"
              value={deadlineDate}
              onChange={(e) => setDeadlineDate(e.target.value)}
              disabled={notifying}
              required
            />
            <Form.Text>以台北時間當日 23:59:59 為截止；信中會顯示為「X月X日前」。</Form.Text>
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setShowNotifyModal(false)} disabled={notifying}>
            取消
          </Button>
          <Button variant="primary" onClick={handleNotify} disabled={notifying || !deadlineDate}>
            {notifying ? '寄送中…' : '確認寄送'}
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}
