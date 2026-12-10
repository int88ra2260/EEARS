import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Col, Form, Row, Spinner, Table } from 'react-bootstrap';
import { Link, useOutletContext } from 'react-router-dom';
import { buildAccessProfile, hasPermission } from '../../utils/accessControl';
import { P } from '../../constants/permissions';
import {
  addProficiencyMember,
  approveProficiencyMember,
  closeProficiencySurvey,
  createProficiencySurvey,
  generateProficiencyRoster,
  getProficiencyMember,
  getProficiencySurvey,
  listProficiencyDepartments,
  listProficiencyMembers,
  listProficiencySurveys,
  notifyProficiencyDepartments,
  openProficiencyFile,
  publishProficiencySurvey,
  remindProficiencyStudents,
  returnProficiencyMember,
  updateProficiencyDepartment,
} from '../../services/proficiencySurveyApi';

const STATUS_LABEL = {
  not_submitted: '尚未填報',
  pending_review: '待審核',
  returned: '待補正',
  confirmed_score: '已確認有效成績',
  confirmed_none: '已確認尚未取得',
  ingest_failed: '入庫失敗',
};

function emptyForm(semester) {
  return {
    semesterId: semester || '',
    name: semester ? `${semester} 英語能力調查` : '',
    studentStart: '',
    studentEnd: '',
    reviewEnd: '',
    notifyDepartments: true,
  };
}

export default function ProficiencySurveyAdminPage() {
  const { token } = useOutletContext() || {};
  const profile = buildAccessProfile(token);
  const canManage = hasPermission(profile, P.CAN_MANAGE_PROFICIENCY_SURVEY);
  const [surveys, setSurveys] = useState([]);
  const [suggested, setSuggested] = useState('');
  const [rule, setRule] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [members, setMembers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [review, setReview] = useState(null);
  const [checks, setChecks] = useState({ identity: false, examMeta: false, scores: false, none: false });
  const [reason, setReason] = useState('');
  const [form, setForm] = useState(emptyForm(''));
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    const data = await listProficiencySurveys(token);
    setSurveys(data.items || []);
    setSuggested(data.suggestedSemester || '');
    setRule(data.rosterRule || '');
    setForm((current) => current.semesterId ? current : emptyForm(data.suggestedSemester));
  }, [token]);

  const loadDetail = useCallback(async (id) => {
    const [survey, roster] = await Promise.all([
      getProficiencySurvey(token, id),
      listProficiencyMembers(token, id, { status: statusFilter }),
    ]);
    setDetail(survey);
    setMembers(roster.items || []);
  }, [token, statusFilter]);

  useEffect(() => {
    if (!token) return undefined;
    let cancel = false;
    setLoading(true);
    loadList()
      .catch((err) => {
        if (!cancel) setError(err.message);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [token, loadList]);

  useEffect(() => {
    if (!token || !selectedId) return undefined;
    let cancel = false;
    loadDetail(selectedId).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => {
      cancel = true;
    };
  }, [token, selectedId, loadDetail]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onCreate = () => run(async () => {
    const created = await createProficiencySurvey(token, form);
    await loadList();
    setSelectedId(created.id);
    setMessage('已建立草稿。請產生名單後再發布。');
  });

  const openReview = async (member) => {
    setError('');
    const data = await getProficiencyMember(token, selectedId, member.id);
    setReview(data);
    setChecks({ identity: false, examMeta: false, scores: false, none: false });
    setReason(data.submission?.returnReason || '');
  };

  if (loading) return <div className="text-center py-5"><Spinner animation="border" /></div>;

  const summary = detail?.summary;

  return (
    <div className="container-fluid py-3">
      <h1 className="h3">英語能力調查</h1>
      <p className="text-muted">
        名單來自該學期在學名冊。大一到大四裡，聽讀都已有有效成績，或說寫都已有有效成績的人不會自動列入。
        審核通過的成績寫入既有英檢紀錄。群體與技能比較要等下次分析快照重建才會看到新成績。
      </p>
      {rule ? <p className="small text-muted">{rule}</p> : null}
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {message ? <Alert variant="success">{message}</Alert> : null}

      <div className="d-flex flex-wrap gap-2 mb-3">
        {surveys.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={selectedId === item.id ? 'primary' : 'outline-secondary'}
            onClick={() => setSelectedId(item.id)}
          >
            {item.name}（{item.status === 'draft' ? '草稿' : item.status === 'published' ? '進行中' : '已結案'}）
          </Button>
        ))}
      </div>

      {canManage ? (
        <div className="border rounded p-3 mb-4">
          <h2 className="h5">建立新一期調查</h2>
          <Row className="g-2">
            <Col md={3}>
              <Form.Label>調查學期</Form.Label>
              <Form.Control value={form.semesterId} onChange={(event) => setForm({ ...form, semesterId: event.target.value })} placeholder={suggested} />
            </Col>
            <Col md={5}>
              <Form.Label>調查名稱</Form.Label>
              <Form.Control value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </Col>
            <Col md={4}>
              <Form.Label>學生開始日</Form.Label>
              <Form.Control type="date" value={form.studentStart} onChange={(event) => setForm({ ...form, studentStart: event.target.value })} />
            </Col>
            <Col md={4}>
              <Form.Label>學生截止日</Form.Label>
              <Form.Control type="date" value={form.studentEnd} onChange={(event) => setForm({ ...form, studentEnd: event.target.value })} />
            </Col>
            <Col md={4}>
              <Form.Label>系所審核截止日</Form.Label>
              <Form.Control type="date" value={form.reviewEnd} onChange={(event) => setForm({ ...form, reviewEnd: event.target.value })} />
            </Col>
          </Row>
          <Form.Check
            className="my-2"
            label="發布時寄通知給系所承辦人"
            checked={form.notifyDepartments}
            onChange={(event) => setForm({ ...form, notifyDepartments: event.target.checked })}
          />
          <Button disabled={busy} onClick={onCreate}>建立草稿</Button>
        </div>
      ) : null}

      {detail ? (
        <>
          <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
            <h2 className="h5 mb-0">{detail.survey.name}</h2>
            <span className="text-muted">學生 {detail.survey.studentStart}–{detail.survey.studentEnd}，系所審核至 {detail.survey.reviewEnd}</span>
            {canManage && detail.survey.status === 'draft' ? (
              <>
                <Button size="sm" variant="outline-primary" disabled={busy} onClick={() => run(async () => {
                  const roster = await generateProficiencyRoster(token, selectedId);
                  setMessage(`已產生 ${roster.total} 人，分布 ${roster.departments.length} 個系所。`);
                  await loadDetail(selectedId);
                })}
                >
                  產生調查名單
                </Button>
                <Button size="sm" disabled={busy} onClick={() => run(async () => {
                  await publishProficiencySurvey(token, selectedId);
                  setMessage('已發布。名單已凍結。');
                  await loadList();
                  await loadDetail(selectedId);
                })}
                >
                  發布調查
                </Button>
              </>
            ) : null}
            {canManage && detail.survey.status === 'published' ? (
              <>
                <Button size="sm" variant="outline-primary" disabled={busy} onClick={() => run(async () => {
                  const result = await notifyProficiencyDepartments(token, selectedId, {});
                  const sent = (result.results || []).filter((row) => row.ok).length;
                  setMessage(`已處理系所通知，成功 ${sent} 封。郵件服務未設定時不會寄出。`);
                })}
                >
                  通知系所
                </Button>
                <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => run(async () => {
                  await closeProficiencySurvey(token, selectedId);
                  setMessage('已結案。');
                  await loadList();
                  await loadDetail(selectedId);
                })}
                >
                  結案
                </Button>
              </>
            ) : null}
            <Link to="/admin/learning-analytics/cohorts">查看群體與技能比較</Link>
          </div>

          {summary ? (
            <Row className="g-2 mb-3">
              {[
                ['應調查', summary.total],
                ['已填報', `${summary.submitted}（${summary.fillRate}%）`],
                ['系所已確認', `${summary.confirmed}（${summary.processRate}%）`],
                ['已入庫', summary.ingested],
                ['尚未填報', summary.notSubmitted],
                ['待審核', summary.pendingReview],
                ['待補正', summary.returned],
                ['入庫失敗', summary.ingestFailed],
              ].map(([label, value]) => (
                <Col key={label} xs={6} md={3}>
                  <div className="border rounded p-2">
                    <div className="small text-muted">{label}</div>
                    <strong>{value}</strong>
                  </div>
                </Col>
              ))}
            </Row>
          ) : null}

          <Table size="sm" responsive>
            <thead>
              <tr>
                <th>系所</th>
                <th>應填</th>
                <th>已確認</th>
                <th>填報率</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(summary?.departments || []).map((row) => (
                <tr key={row.key}>
                  <td>{row.name}</td>
                  <td>{row.total}</td>
                  <td>{row.confirmed}</td>
                  <td>{row.fillRate}%</td>
                  <td>
                    <Button size="sm" variant="link" onClick={() => run(async () => {
                      const roster = await listProficiencyMembers(token, selectedId, { department: row.key });
                      setStatusFilter('');
                      setMembers(roster.items || []);
                    })}
                    >
                      查看
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>

          <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
            <Form.Select
              size="sm"
              style={{ width: 180 }}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">全部狀態</option>
              {Object.entries(STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Form.Select>
            <Button size="sm" variant="outline-secondary" onClick={() => run(async () => {
              const result = await remindProficiencyStudents(token, selectedId, []);
              setMessage(`已嘗試提醒 ${result.targeted} 人，寄出 ${result.sent}，未寄出 ${result.failed}。`);
            })}
            >
              提醒未填報學生
            </Button>
            {canManage && detail.survey.status !== 'closed' ? (
              <Form
                className="d-flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const studentId = event.target.studentId.value;
                  run(async () => {
                    await addProficiencyMember(token, selectedId, studentId);
                    event.target.reset();
                    setMessage('已加入名單。');
                    await loadDetail(selectedId);
                  });
                }}
              >
                <Form.Control size="sm" name="studentId" placeholder="手動加入學號" />
                <Button size="sm" type="submit">加入</Button>
              </Form>
            ) : null}
          </div>

          <Table size="sm" responsive hover>
            <thead>
              <tr>
                <th>學號</th>
                <th>姓名</th>
                <th>年級</th>
                <th>系所</th>
                <th>狀態</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {members.map((row) => (
                <tr key={row.id}>
                  <td>{row.studentId}</td>
                  <td>{row.studentName}</td>
                  <td>{row.grade ? `大${['', '一', '二', '三', '四', '五', '六', '七'][row.grade] || row.grade}` : ''}</td>
                  <td>{row.departmentName}</td>
                  <td>{STATUS_LABEL[row.status] || row.status}</td>
                  <td>
                    <Button size="sm" variant="outline-secondary" onClick={() => openReview(row).catch((err) => setError(err.message))}>
                      {row.status === 'pending_review' || row.status === 'ingest_failed' ? '審核' : '查看'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      ) : null}

      {review ? (
        <div className="border rounded p-3 mb-4">
          <h2 className="h5">{review.member.studentName} {review.member.studentId}</h2>
          {!review.submission ? <p>尚未填報。</p> : (
            <>
              <p>{review.submission.hasScore ? '學生回報有成績' : '學生回報尚未取得成績'}</p>
              {(review.submission.exams || []).map((exam, index) => (
                <div key={index} className="mb-2">
                  <strong>{exam.examType}</strong> {exam.examDate}
                  <ul className="mb-0">
                    {Object.entries(exam.skills || {}).map(([skill, value]) => (
                      <li key={skill}>{skill}：{value.rawScore ?? '—'} / {value.cefr || '未填 CEFR'}</li>
                    ))}
                  </ul>
                </div>
              ))}
              <div className="mb-2">
                {(review.files || []).map((file) => (
                  <Button
                    key={file.id}
                    size="sm"
                    variant="link"
                    onClick={() => openProficiencyFile(token, selectedId, file.id, file.originalName)}
                  >
                    {file.originalName}
                  </Button>
                ))}
              </div>
              {['pending_review', 'ingest_failed'].includes(review.member.status) ? (
                <>
                  <Form.Check label="學生身分與成績單相符" checked={checks.identity} onChange={(event) => setChecks({ ...checks, identity: event.target.checked })} />
                  {review.submission.hasScore ? (
                    <>
                      <Form.Check label="英檢種類及測驗日期正確" checked={checks.examMeta} onChange={(event) => setChecks({ ...checks, examMeta: event.target.checked })} />
                      <Form.Check label="原始成績及 CEFR 紀錄正確" checked={checks.scores} onChange={(event) => setChecks({ ...checks, scores: event.target.checked })} />
                    </>
                  ) : (
                    <Form.Check label="確認尚未取得可填報的英檢成績" checked={checks.none} onChange={(event) => setChecks({ ...checks, none: event.target.checked })} />
                  )}
                  <Form.Control className="my-2" placeholder="退回原因（退回時必填）" value={reason} onChange={(event) => setReason(event.target.value)} />
                  <div className="d-flex gap-2">
                    <Button variant="success" disabled={busy} onClick={() => run(async () => {
                      const data = await approveProficiencyMember(token, selectedId, review.member.id, { checks });
                      setReview(data);
                      setMessage(data.member.status === 'ingest_failed'
                        ? '沒有入庫。同一天同一種類的英檢已存在且內容不同。'
                        : '已確認。有成績者已寫入英檢紀錄，分析頁要等快照重建。');
                      await loadDetail(selectedId);
                    })}
                    >
                      確認通過{review.submission.hasScore ? '並入庫' : ''}
                    </Button>
                    <Button variant="outline-danger" disabled={busy} onClick={() => run(async () => {
                      const data = await returnProficiencyMember(token, selectedId, review.member.id, { reason });
                      setReview(data);
                      setMessage('已退回。');
                      await loadDetail(selectedId);
                    })}
                    >
                      退回補正
                    </Button>
                  </div>
                </>
              ) : null}
              {review.submission.ingestError ? <Alert className="mt-2" variant="warning">{review.submission.ingestError}</Alert> : null}
            </>
          )}
          <Button className="mt-2" size="sm" variant="link" onClick={() => setReview(null)}>關閉</Button>
        </div>
      ) : null}

      {canManage ? (
        <DepartmentEditor token={token} rows={departments} setRows={setDepartments} onError={setError} />
      ) : null}
    </div>
  );
}

function DepartmentEditor({ token, rows, setRows, onError }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    listProficiencyDepartments(token).then((data) => setRows(data.items || [])).catch((err) => onError(err.message));
    return undefined;
  }, [open, token, setRows, onError]);

  return (
    <div className="mt-4">
      <Button size="sm" variant="outline-secondary" onClick={() => setOpen((value) => !value)}>
        {open ? '收合系所承辦人' : '系所承辦人'}
      </Button>
      {open ? (
        <Table size="sm" className="mt-2">
          <thead>
            <tr>
              <th>代碼</th>
              <th>系所</th>
              <th>承辦人</th>
              <th>信箱</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <DepartmentRow key={row.code} token={token} row={row} onError={onError} onSaved={(next) => {
                setRows((current) => current.map((item) => (item.code === next.code ? next : item)));
              }}
              />
            ))}
          </tbody>
        </Table>
      ) : null}
    </div>
  );
}

function DepartmentRow({ token, row, onSaved, onError }) {
  const [email, setEmail] = useState(row.email || '');
  const [contactName, setContactName] = useState(row.contactName || '');
  return (
    <tr>
      <td>{row.codePending ? `${row.code}（待確認）` : row.code}</td>
      <td>{row.name}</td>
      <td><Form.Control size="sm" value={contactName} onChange={(event) => setContactName(event.target.value)} /></td>
      <td><Form.Control size="sm" value={email} onChange={(event) => setEmail(event.target.value)} /></td>
      <td>
        <Button size="sm" variant="outline-primary" onClick={() => {
          updateProficiencyDepartment(token, row.code, { email, contactName })
            .then(onSaved)
            .catch((err) => onError(err.message));
        }}
        >
          儲存
        </Button>
      </td>
    </tr>
  );
}
