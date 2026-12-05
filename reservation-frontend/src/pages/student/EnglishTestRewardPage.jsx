import React, { useEffect, useState } from 'react';
import { Alert, Button, Col, Form, Row, Spinner, Table } from 'react-bootstrap';
import { Navigate } from 'react-router-dom';
import RequireStudentAuth from '../../components/student/RequireStudentAuth';
import {
  REWARD_TYPE_LABEL,
  SKILL_LABEL,
  STATUS_LABEL,
} from '../../constants/englishTestReward';
import {
  fetchMyRewards,
  fetchRewardPortal,
  previewMyReward,
  submitMyReward,
} from '../../services/englishTestRewardApi';

const EMPTY = {
  rewardType: 'bestep',
  foreignLanguageMajor: 'false',
  identityType: 'regular',
  departmentGrade: '',
  declareDepartmentSubsidy: 'false',
  testName: '',
  testScore: '',
  coveredSkills: 'listening_reading',
  listeningScore: '',
  readingScore: '',
  speakingScore: '',
  writingScore: '',
};

function messageOf(data) {
  if (!data) return '送出失敗，請再試一次。';
  if (Array.isArray(data.reasons) && data.reasons.length) return data.reasons.join(' ');
  if (Array.isArray(data.data?.reasons) && data.data.reasons.length) return data.data.reasons.join(' ');
  return data.message || data.data?.message || '送出失敗，請再試一次。';
}

function EnglishTestRewardStudentPage() {
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    const res = await fetchMyRewards();
    setLoading(false);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setItems(res.data.data?.items || []);
  }

  useEffect(() => {
    load();
  }, []);

  function payload() {
    return { ...form, declareDepartmentSubsidy: form.declareDepartmentSubsidy === 'true' };
  }

  async function onPreview(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    const res = await previewMyReward(payload());
    if (!res.ok) {
      setPreview(null);
      setError(messageOf(res.data));
      return;
    }
    setPreview(res.data.data);
    if (!res.data.data?.allowed) setError(messageOf(res.data.data));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!file) {
      setError('請上傳英檢成績單。');
      return;
    }
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, value));
    body.append('scoreReport', file);
    const res = await submitMyReward(body);
    if (!res.ok) {
      setError(messageOf(res.data));
      return;
    }
    setNotice('已留下申請紀錄。紙本仍要送到中心，進度會顯示在這頁。');
    setForm(EMPTY);
    setFile(null);
    setPreview(null);
    load();
  }

  return (
    <div className="container py-4">
      <h1 className="h3">英語文測驗獎勵</h1>
      <p className="text-secondary">線上先留下成績與成績單。戶籍地址和銀行帳號請寫在紙本申請表，這頁不會收集。</p>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {preview?.allowed ? (
        <Alert variant="info">
          {(preview.notes || []).join(' ')}
          {preview.suggestedAmount ? ` 建議獎勵金額 ${preview.suggestedAmount} 元，實際金額以審查為準。` : ' 金額由承辦人審查後登錄。'}
        </Alert>
      ) : null}

      <h2 className="h5 mt-4">我的進度</h2>
      {loading ? <Spinner animation="border" role="status" /> : null}
      {!loading && items.length === 0 ? <p>還沒有申請紀錄。</p> : null}
      {items.length > 0 ? (
        <Table responsive>
          <thead>
            <tr>
              <th>學期</th>
              <th>類型</th>
              <th>進度</th>
              <th>金額</th>
              <th>說明</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id}>
                <td>{row.academicYear}-{row.semester}</td>
                <td>{REWARD_TYPE_LABEL[row.rewardType] || row.rewardType}</td>
                <td>{STATUS_LABEL[row.status] || row.status}</td>
                <td>{row.amount == null ? '—' : row.amount}</td>
                <td>{row.decisionNote || SKILL_LABEL[row.rewardedSkills] || ''}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}

      <h2 className="h5 mt-4">提出申請</h2>
      <Form onSubmit={onSubmit}>
        <Row className="g-3">
          <Col md={6}>
            <Form.Label htmlFor="student-reward-type">獎勵類型</Form.Label>
            <Form.Select id="student-reward-type" value={form.rewardType} onChange={(event) => setForm((prev) => ({ ...prev, rewardType: event.target.value }))}>
              <option value="bestep">培力英檢獎勵</option>
              <option value="general">一般英語文測驗獎勵</option>
            </Form.Select>
          </Col>
          <Col md={6}>
            <Form.Label htmlFor="student-reward-major">主修</Form.Label>
            <Form.Select id="student-reward-major" value={form.foreignLanguageMajor} onChange={(event) => setForm((prev) => ({ ...prev, foreignLanguageMajor: event.target.value }))}>
              <option value="false">非外文系</option>
              <option value="true">外文系</option>
            </Form.Select>
          </Col>
          <Col md={6}>
            <Form.Label htmlFor="student-reward-identity">身份別</Form.Label>
            <Form.Select id="student-reward-identity" value={form.identityType} onChange={(event) => setForm((prev) => ({ ...prev, identityType: event.target.value }))}>
              <option value="regular">一般生</option>
              <option value="overseas">僑生</option>
              <option value="foreign">外籍生</option>
            </Form.Select>
          </Col>
          <Col md={6}>
            <Form.Label htmlFor="student-reward-dept">系所年級</Form.Label>
            <Form.Control id="student-reward-dept" value={form.departmentGrade} onChange={(event) => setForm((prev) => ({ ...prev, departmentGrade: event.target.value }))} />
          </Col>
          <Col md={12}>
            <Form.Check
              id="student-reward-dept-subsidy"
              type="checkbox"
              label="我已經拿過系所或其他系院的語文測驗補助"
              checked={form.declareDepartmentSubsidy === 'true'}
              onChange={(event) => setForm((prev) => ({ ...prev, declareDepartmentSubsidy: event.target.checked ? 'true' : 'false' }))}
            />
          </Col>
          {form.rewardType === 'general' ? (
            <>
              <Col md={4}>
                <Form.Label htmlFor="student-reward-test">測驗名稱</Form.Label>
                <Form.Control id="student-reward-test" value={form.testName} onChange={(event) => setForm((prev) => ({ ...prev, testName: event.target.value }))} />
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="student-reward-score">成績</Form.Label>
                <Form.Control id="student-reward-score" value={form.testScore} onChange={(event) => setForm((prev) => ({ ...prev, testScore: event.target.value }))} />
              </Col>
              <Col md={4}>
                <Form.Label htmlFor="student-reward-covered">涵蓋項目</Form.Label>
                <Form.Select id="student-reward-covered" value={form.coveredSkills} onChange={(event) => setForm((prev) => ({ ...prev, coveredSkills: event.target.value }))}>
                  <option value="listening_reading">聽讀</option>
                  <option value="speaking_writing">說寫</option>
                  <option value="all_four">四項</option>
                </Form.Select>
              </Col>
            </>
          ) : (
            ['listeningScore', 'readingScore', 'speakingScore', 'writingScore'].map((key) => (
              <Col md={3} key={key}>
                <Form.Label htmlFor={`student-reward-${key}`}>
                  {key === 'listeningScore' ? '聽力' : key === 'readingScore' ? '閱讀' : key === 'speakingScore' ? '口說' : '寫作'}
                </Form.Label>
                <Form.Control id={`student-reward-${key}`} inputMode="numeric" value={form[key]} onChange={(event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))} />
              </Col>
            ))
          )}
          <Col md={12}>
            <Form.Label htmlFor="student-reward-file">成績單</Form.Label>
            <Form.Control id="student-reward-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(event) => setFile(event.target.files?.[0] || null)} />
          </Col>
        </Row>
        <div className="d-flex gap-2 mt-3">
          <Button type="button" variant="outline-primary" onClick={onPreview}>檢查是否可申請</Button>
          <Button type="submit">送出申請</Button>
        </div>
      </Form>
    </div>
  );
}

export default function EnglishTestRewardStudentGate() {
  const [visible, setVisible] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchRewardPortal()
      .then((res) => {
        if (!alive) return;
        setVisible(Boolean(res.ok && res.data?.data?.visible));
      })
      .catch(() => {
        if (alive) setVisible(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (visible == null) return null;
  if (!visible) return <Navigate to="/" replace />;
  return (
    <RequireStudentAuth>
      <EnglishTestRewardStudentPage />
    </RequireStudentAuth>
  );
}
