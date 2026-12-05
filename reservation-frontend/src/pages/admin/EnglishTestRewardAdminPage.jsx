import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Col, Form, Modal, Row, Spinner, Table } from 'react-bootstrap';
import { useOutletContext } from 'react-router-dom';
import EmptyState from '../../components/ui/EmptyState';
import {
  IDENTITY_LABEL,
  REWARD_TYPE_LABEL,
  SKILL_LABEL,
  STATUS_LABEL,
  STATUS_OPTIONS,
} from '../../constants/englishTestReward';
import {
  createAdminReward,
  deleteAdminReward,
  downloadRewardScore,
  downloadRewardTemplate,
  fetchAdminRewards,
  importAdminRewards,
  updateAdminReward,
} from '../../services/englishTestRewardApi';

const NEXT_STATUS = {
  submitted: ['submitted', 'received', 'rejected'],
  received: ['received', 'approved', 'rejected'],
  approved: ['approved', 'sent_to_cashier', 'rejected'],
  rejected: ['rejected'],
  sent_to_cashier: ['sent_to_cashier'],
};

const EMPTY_CREATE = {
  rewardType: 'bestep',
  studentId: '',
  studentName: '',
  academicYear: '',
  semester: '1',
  status: 'received',
  amount: '',
  foreignLanguageMajor: 'false',
  identityType: '',
  departmentGrade: '',
  testName: '',
  testScore: '',
  coveredSkills: 'listening_reading',
  listeningScore: '',
  readingScore: '',
  speakingScore: '',
  writingScore: '',
  decisionNote: '',
  adminNote: '',
};

function messageOf(data) {
  if (!data) return '處理失敗，請再試一次。';
  if (Array.isArray(data.reasons) && data.reasons.length) return data.reasons.join(' ');
  if (Array.isArray(data.errors) && data.errors.length) {
    return data.errors.map((item) => `第 ${item.row} 列：${item.message}`).join(' ');
  }
  return data.message || '處理失敗，請再試一次。';
}

function semesterText(row) {
  return `${row.academicYear}-${row.semester}`;
}

export default function EnglishTestRewardAdminPage() {
  const { token } = useOutletContext() || {};
  const [filters, setFilters] = useState({ rewardType: '', status: '', academicYear: '', q: '' });
  const [list, setList] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE);
  const [createFile, setCreateFile] = useState(null);
  const [importFile, setImportFile] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await fetchAdminRewards(token, filters);
    setLoading(false);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setList(res.data.data || { items: [], total: 0 });
  }, [token, filters]);

  useEffect(() => {
    load();
  }, [load]);

  function openRow(row) {
    setSelected(row);
    setDraft({
      status: row.status,
      amount: row.amount == null ? '' : String(row.amount),
      decisionNote: row.decisionNote || '',
      adminNote: row.adminNote || '',
    });
  }

  async function saveDraft() {
    if (!selected) return;
    setSaving(true);
    setError('');
    const res = await updateAdminReward(token, selected.id, {
      status: draft.status,
      amount: draft.amount,
      decisionNote: draft.decisionNote,
      adminNote: draft.adminNote,
    });
    setSaving(false);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setNotice('已更新進度。');
    setSelected(null);
    load();
  }

  async function removeSelected() {
    if (!selected) return;
    setSaving(true);
    const res = await deleteAdminReward(token, selected.id);
    setSaving(false);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setNotice('已刪除這筆紀錄。');
    setSelected(null);
    load();
  }

  async function submitCreate(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const body = new FormData();
    Object.entries(createForm).forEach(([key, value]) => body.append(key, value));
    if (createFile) body.append('scoreReport', createFile);
    const res = await createAdminReward(token, body);
    setSaving(false);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setNotice('已建立紀錄。');
    setCreateForm(EMPTY_CREATE);
    setCreateFile(null);
    load();
  }

  async function submitImport(event) {
    event.preventDefault();
    if (!importFile) {
      setError('請選擇 Excel。');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const res = await importAdminRewards(token, importFile);
    setSaving(false);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setNotice(`已匯入 ${res.data.data?.count || 0} 筆。同一份檔案若有任一列錯誤，整份都不會寫入。`);
    setImportFile(null);
    load();
  }

  return (
    <div className="py-3">
      <h1 className="h3 mb-2">英檢獎勵</h1>
      <p className="text-secondary">
        培力英檢獎勵和一般英語文測驗獎勵記在一起。紙本、戶籍地址和銀行帳號仍走行政流程，這裡只留身分、成績、成績單與進度。學生入口目前不開放。
      </p>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <Form className="mb-3" onSubmit={(event) => { event.preventDefault(); load(); }}>
        <Row className="g-2">
          <Col md={3}>
            <Form.Label htmlFor="reward-filter-type">類型</Form.Label>
            <Form.Select
              id="reward-filter-type"
              value={filters.rewardType}
              onChange={(event) => setFilters((prev) => ({ ...prev, rewardType: event.target.value }))}
            >
              <option value="">全部</option>
              <option value="bestep">培力英檢獎勵</option>
              <option value="general">一般英語文測驗獎勵</option>
              <option value="department_subsidy">系所或系院補助</option>
            </Form.Select>
          </Col>
          <Col md={3}>
            <Form.Label htmlFor="reward-filter-status">進度</Form.Label>
            <Form.Select
              id="reward-filter-status"
              value={filters.status}
              onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
            >
              <option value="">全部</option>
              <option value="submitted">已送出線上申請</option>
              {STATUS_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Form.Select>
          </Col>
          <Col md={2}>
            <Form.Label htmlFor="reward-filter-year">學年度</Form.Label>
            <Form.Control
              id="reward-filter-year"
              value={filters.academicYear}
              onChange={(event) => setFilters((prev) => ({ ...prev, academicYear: event.target.value }))}
            />
          </Col>
          <Col md={3}>
            <Form.Label htmlFor="reward-filter-q">學號或姓名</Form.Label>
            <Form.Control
              id="reward-filter-q"
              value={filters.q}
              onChange={(event) => setFilters((prev) => ({ ...prev, q: event.target.value }))}
            />
          </Col>
          <Col md={1} className="d-flex align-items-end">
            <Button type="submit" variant="primary">查詢</Button>
          </Col>
        </Row>
      </Form>

      {loading ? <Spinner animation="border" role="status" /> : null}
      {!loading && list.items.length === 0 ? (
        <EmptyState title="目前沒有獎勵紀錄" description="可以登錄紙本收件，或匯入以前的獲獎資料。" />
      ) : null}
      {list.items.length > 0 ? (
        <Table responsive hover>
          <caption className="visually-hidden">英檢獎勵紀錄，共 {list.total} 筆</caption>
          <thead>
            <tr>
              <th>學期</th>
              <th>類型</th>
              <th>學號</th>
              <th>姓名</th>
              <th>進度</th>
              <th>金額</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((row) => (
              <tr key={row.id}>
                <td>{semesterText(row)}</td>
                <td>{REWARD_TYPE_LABEL[row.rewardType] || row.rewardType}</td>
                <td>{row.studentId}</td>
                <td>
                  <Button variant="link" className="p-0" onClick={() => openRow(row)}>{row.studentName}</Button>
                </td>
                <td>{STATUS_LABEL[row.status] || row.status}</td>
                <td>{row.amount == null ? (row.suggestedAmount ? `建議 ${row.suggestedAmount}` : '—') : row.amount}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}

      <Row className="g-4 mt-2">
        <Col lg={7}>
          <h2 className="h5">登錄紙本收件</h2>
          <Form onSubmit={submitCreate}>
            <Row className="g-2">
              <Col md={6}>
                <Form.Label htmlFor="reward-create-type">類型</Form.Label>
                <Form.Select
                  id="reward-create-type"
                  value={createForm.rewardType}
                  onChange={(event) => setCreateForm((prev) => ({ ...prev, rewardType: event.target.value }))}
                >
                  <option value="bestep">培力英檢獎勵</option>
                  <option value="general">一般英語文測驗獎勵</option>
                  <option value="department_subsidy">系所或系院補助</option>
                </Form.Select>
              </Col>
              <Col md={3}>
                <Form.Label htmlFor="reward-create-year">學年度</Form.Label>
                <Form.Control id="reward-create-year" required value={createForm.academicYear} onChange={(event) => setCreateForm((prev) => ({ ...prev, academicYear: event.target.value }))} />
              </Col>
              <Col md={3}>
                <Form.Label htmlFor="reward-create-semester">學期</Form.Label>
                <Form.Select id="reward-create-semester" value={createForm.semester} onChange={(event) => setCreateForm((prev) => ({ ...prev, semester: event.target.value }))}>
                  <option value="1">1</option>
                  <option value="2">2</option>
                </Form.Select>
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="reward-create-sid">學號</Form.Label>
                <Form.Control id="reward-create-sid" required value={createForm.studentId} onChange={(event) => setCreateForm((prev) => ({ ...prev, studentId: event.target.value }))} />
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="reward-create-name">姓名</Form.Label>
                <Form.Control id="reward-create-name" required value={createForm.studentName} onChange={(event) => setCreateForm((prev) => ({ ...prev, studentName: event.target.value }))} />
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="reward-create-status">進度</Form.Label>
                <Form.Select id="reward-create-status" value={createForm.status} onChange={(event) => setCreateForm((prev) => ({ ...prev, status: event.target.value }))}>
                  {STATUS_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </Form.Select>
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="reward-create-major">主修</Form.Label>
                <Form.Select id="reward-create-major" value={createForm.foreignLanguageMajor} onChange={(event) => setCreateForm((prev) => ({ ...prev, foreignLanguageMajor: event.target.value }))}>
                  <option value="false">非外文系</option>
                  <option value="true">外文系</option>
                </Form.Select>
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="reward-create-amount">金額</Form.Label>
                <Form.Control id="reward-create-amount" value={createForm.amount} onChange={(event) => setCreateForm((prev) => ({ ...prev, amount: event.target.value }))} />
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="reward-create-dept">系所年級</Form.Label>
                <Form.Control id="reward-create-dept" value={createForm.departmentGrade} onChange={(event) => setCreateForm((prev) => ({ ...prev, departmentGrade: event.target.value }))} />
              </Col>
              {createForm.rewardType === 'general' ? (
                <>
                  <Col md={4}>
                    <Form.Label htmlFor="reward-create-test">測驗名稱</Form.Label>
                    <Form.Control id="reward-create-test" value={createForm.testName} onChange={(event) => setCreateForm((prev) => ({ ...prev, testName: event.target.value }))} />
                  </Col>
                  <Col md={4}>
                    <Form.Label htmlFor="reward-create-score">成績</Form.Label>
                    <Form.Control id="reward-create-score" value={createForm.testScore} onChange={(event) => setCreateForm((prev) => ({ ...prev, testScore: event.target.value }))} />
                  </Col>
                  <Col md={4}>
                    <Form.Label htmlFor="reward-create-covered">涵蓋項目</Form.Label>
                    <Form.Select id="reward-create-covered" value={createForm.coveredSkills} onChange={(event) => setCreateForm((prev) => ({ ...prev, coveredSkills: event.target.value }))}>
                      <option value="listening_reading">聽讀</option>
                      <option value="speaking_writing">說寫</option>
                      <option value="all_four">四項</option>
                    </Form.Select>
                  </Col>
                </>
              ) : null}
              {createForm.rewardType === 'bestep' ? (
                <>
                  {['listeningScore', 'readingScore', 'speakingScore', 'writingScore'].map((key) => (
                    <Col md={3} key={key}>
                      <Form.Label htmlFor={`reward-create-${key}`}>
                        {key === 'listeningScore' ? '聽力' : key === 'readingScore' ? '閱讀' : key === 'speakingScore' ? '口說' : '寫作'}
                      </Form.Label>
                      <Form.Control id={`reward-create-${key}`} value={createForm[key]} onChange={(event) => setCreateForm((prev) => ({ ...prev, [key]: event.target.value }))} />
                    </Col>
                  ))}
                </>
              ) : null}
              <Col md={12}>
                <Form.Label htmlFor="reward-create-note">給學生的說明</Form.Label>
                <Form.Control id="reward-create-note" as="textarea" rows={2} value={createForm.decisionNote} onChange={(event) => setCreateForm((prev) => ({ ...prev, decisionNote: event.target.value }))} />
              </Col>
              <Col md={12}>
                <Form.Label htmlFor="reward-create-file">成績單</Form.Label>
                <Form.Control id="reward-create-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(event) => setCreateFile(event.target.files?.[0] || null)} />
              </Col>
            </Row>
            <Button className="mt-3" type="submit" disabled={saving}>建立紀錄</Button>
          </Form>
        </Col>
        <Col lg={5}>
          <h2 className="h5">匯入以前的資料</h2>
          <p className="text-secondary">用來擋住已經領過的人。整份檔案有任一列錯誤就不會寫入。</p>
          <Button variant="outline-secondary" className="mb-3" onClick={() => downloadRewardTemplate(token)}>下載範本</Button>
          <Form onSubmit={submitImport}>
            <Form.Label htmlFor="reward-import-file">Excel</Form.Label>
            <Form.Control id="reward-import-file" type="file" accept=".xlsx" onChange={(event) => setImportFile(event.target.files?.[0] || null)} />
            <Button className="mt-3" type="submit" disabled={saving}>匯入</Button>
          </Form>
        </Col>
      </Row>

      <Modal show={Boolean(selected)} onHide={() => setSelected(null)} size="lg">
        <Modal.Header closeButton>
          <Modal.Title>獎勵進度</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {selected && draft ? (
            <>
              <p>{semesterText(selected)}　{REWARD_TYPE_LABEL[selected.rewardType]}　{selected.studentId} {selected.studentName}</p>
              <p className="mb-2">
                {selected.foreignLanguageMajor ? '外文系' : '非外文系'}
                {selected.identityType ? `　${IDENTITY_LABEL[selected.identityType] || ''}` : ''}
                {selected.departmentGrade ? `　${selected.departmentGrade}` : ''}
              </p>
              {selected.rewardType === 'bestep' ? (
                <p>聽 {selected.listeningScore ?? '—'}　讀 {selected.readingScore ?? '—'}　說 {selected.speakingScore ?? '—'}　寫 {selected.writingScore ?? '—'}</p>
              ) : null}
              {selected.rewardType === 'general' ? (
                <p>{selected.testName} {selected.testScore}　{SKILL_LABEL[selected.coveredSkills] || ''}</p>
              ) : null}
              {selected.suggestedAmount ? <p>建議金額 {selected.suggestedAmount} 元。一般英檢若沒有建議金額，請依要點自行登錄。</p> : null}
              {selected.hasScoreFile ? (
                <Button
                  variant="outline-primary"
                  className="mb-3"
                  onClick={() => downloadRewardScore(token, selected.id, selected.scoreFileOriginal)}
                >
                  下載成績單
                </Button>
              ) : null}
              <Form.Group className="mb-3">
                <Form.Label htmlFor="reward-draft-status">進度</Form.Label>
                <Form.Select id="reward-draft-status" value={draft.status} onChange={(event) => setDraft((prev) => ({ ...prev, status: event.target.value }))}>
                  {(NEXT_STATUS[selected.status] || [selected.status]).map((id) => (
                    <option key={id} value={id}>{STATUS_LABEL[id] || id}</option>
                  ))}
                </Form.Select>
              </Form.Group>
              <Form.Group className="mb-3">
                <Form.Label htmlFor="reward-draft-amount">金額</Form.Label>
                <Form.Control id="reward-draft-amount" value={draft.amount} onChange={(event) => setDraft((prev) => ({ ...prev, amount: event.target.value }))} />
              </Form.Group>
              <Form.Group className="mb-3">
                <Form.Label htmlFor="reward-draft-note">給學生的說明</Form.Label>
                <Form.Control id="reward-draft-note" as="textarea" rows={3} value={draft.decisionNote} onChange={(event) => setDraft((prev) => ({ ...prev, decisionNote: event.target.value }))} />
                <Form.Text>不合格時學生會看到這段原因。審查合格也可以寫折半說明。</Form.Text>
              </Form.Group>
              <Form.Group>
                <Form.Label htmlFor="reward-draft-admin">內部備註</Form.Label>
                <Form.Control id="reward-draft-admin" as="textarea" rows={2} value={draft.adminNote} onChange={(event) => setDraft((prev) => ({ ...prev, adminNote: event.target.value }))} />
              </Form.Group>
            </>
          ) : null}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-danger" onClick={removeSelected} disabled={saving || selected?.status === 'sent_to_cashier'}>刪除</Button>
          <Button variant="secondary" onClick={() => setSelected(null)}>關閉</Button>
          <Button onClick={saveDraft} disabled={saving}>儲存</Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}
