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
  downloadLearningPartnerExport,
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
  const [summary, setSummary] = useState({ total: 0, submitted: 0, pending: 0, locked: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [notifying, setNotifying] = useState(false);
  const [exporting, setExporting] = useState(false);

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
      setSummary(data.summary || { total: 0, submitted: 0, pending: 0, locked: 0 });
    } catch (err) {
      setRows([]);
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
        `已排入 ${result.queued || 0} 封獲獎通知（對象 ${result.recipientCount || 0} 人`
        + `${result.skippedNoEmail ? `，缺信箱略過 ${result.skippedNoEmail} 人` : ''}）。截止：${result.deadlineDisplay}前。`
      );
      await loadList();
    } catch (err) {
      setError(err.message || '寄送失敗');
    } finally {
      setNotifying(false);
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
          <li>先在「團體名次」完成名次計算，確認前 20 名積分獎勵正確。</li>
          <li>在此輸入填寫截止日後「一鍵寄送獲獎通知」；學生須登入 EEARS 填寫帳戶。</li>
          <li>逾期未填會上鎖；可由此查看填寫狀態並匯出核銷用 CSV。</li>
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
              <Button variant="outline-secondary" onClick={loadList} disabled={loading || notifying}>
                {loading ? <><Spinner size="sm" className="me-2" />載入中</> : '重新載入'}
              </Button>
              <Button variant="primary" onClick={() => setShowNotifyModal(true)} disabled={notifying || loading}>
                一鍵寄送獲獎通知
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

      <div className="card">
        <div className="card-header fw-semibold">帳戶填寫狀態列表</div>
        <div className="card-body p-0">
          {loading && rows.length === 0 ? (
            <div className="text-center py-5">
              <Spinner animation="border" />
              <p className="text-muted mt-3 mb-0">載入中…</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="text-center text-muted py-5 px-3">
              尚無資料。請先寄送獲獎通知，系統會依名次獎名單建立填寫紀錄。
            </div>
          ) : (
            <div className="table-responsive">
              <Table hover className="mb-0 align-middle">
                <thead className="table-light">
                  <tr>
                    <th>名次</th>
                    <th>學號</th>
                    <th>姓名</th>
                    <th>隊伍</th>
                    <th className="text-end">獎勵</th>
                    <th>狀態</th>
                    <th>截止</th>
                    <th>帳戶類型</th>
                    <th>提交時間</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>第 {row.rank} 名</td>
                      <td>{row.studentId}</td>
                      <td>{row.studentName}</td>
                      <td>
                        <div>{row.teamName || `團體 #${row.teamId}`}</div>
                        <div className="small text-muted">ID {row.teamId}</div>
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
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </div>
      </div>

      <Modal show={showNotifyModal} onHide={() => !notifying && setShowNotifyModal(false)} centered>
        <Modal.Header closeButton={!notifying}>
          <Modal.Title>一鍵寄送獲獎通知</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-3">
            將寄給本學期<strong>名次獎（積分獎勵金額 &gt; 0）</strong>隊伍的所有已同意成員。
            學生須登入後填寫帳戶；逾期未填會上鎖。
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
