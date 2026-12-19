import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Col, Form, Modal, Row, Spinner, Table } from 'react-bootstrap';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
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
  ingestProficiencyMember,
  listProficiencyDepartments,
  listProficiencyMembers,
  listProficiencySurveys,
  notifyProficiencyDepartments,
  openProficiencyFile,
  publishProficiencySurvey,
  returnProficiencyMember,
  updateProficiencyDepartment,
} from '../../services/proficiencySurveyApi';

function taipeiToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const SKILL_ORDER = ['listening', 'reading', 'speaking', 'writing'];
const SKILL_LABEL = {
  listening: '聽力',
  reading: '閱讀',
  speaking: '口說',
  writing: '寫作',
};

function orderedSkillEntries(skills) {
  return Object.entries(skills || {}).sort(([left], [right]) => {
    const leftIndex = SKILL_ORDER.indexOf(left);
    const rightIndex = SKILL_ORDER.indexOf(right);
    return (leftIndex < 0 ? 99 : leftIndex) - (rightIndex < 0 ? 99 : rightIndex);
  });
}

function cefrText(value) {
  return value?.cefr ? `系統對照 ${value.cefr}` : '尚未對出 CEFR';
}

function unmappedSkillNames(exam) {
  return orderedSkillEntries(exam?.skills)
    .filter(([, value]) => !value?.cefr)
    .map(([skill]) => SKILL_LABEL[skill] || skill);
}

function ViewButton({ active, children, ...props }) {
  return (
    <Button size="sm" variant={active ? 'primary' : 'outline-secondary'} aria-pressed={active} {...props}>
      {children}
    </Button>
  );
}

const STATUS_LABEL = {
  not_submitted: '尚未填報',
  pending_review: '待審核',
  returned: '待補正',
  dept_confirmed: '系所已確認',
  confirmed_score: '已確認有效成績',
  confirmed_none: '已確認尚未取得',
  ingest_failed: '入庫失敗',
};

const CENTER_CONFIRMED_STATUSES = ['dept_confirmed', 'confirmed_score', 'confirmed_none', 'ingest_failed'];

function departmentSeesCenterConfirm(member, canManage) {
  return !canManage
    && Boolean(member?.confirmedByCenter)
    && CENTER_CONFIRMED_STATUSES.includes(member?.status);
}

function memberStatusLabel(member, canManage) {
  if (departmentSeesCenterConfirm(member, canManage)) {
    return member.status === 'confirmed_none' ? '中心已確認尚未取得' : '中心已確認';
  }
  return STATUS_LABEL[member?.status] || member?.status;
}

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
  const { surveyId: routeSurveyId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDepartmentPage = Boolean(routeSurveyId);
  const departmentKey = isDepartmentPage ? (searchParams.get('key') || '') : '';
  const profile = buildAccessProfile(token);
  const canManage = hasPermission(profile, P.CAN_MANAGE_PROFICIENCY_SURVEY);
  const [surveys, setSurveys] = useState([]);
  const [suggested, setSuggested] = useState('');
  const [rule, setRule] = useState('');
  const [selectedId, setSelectedId] = useState(routeSurveyId ? Number(routeSurveyId) : null);
  const [detail, setDetail] = useState(null);
  const [members, setMembers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [departmentsOpen, setDepartmentsOpen] = useState(false);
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
    if (canManage && !isDepartmentPage) {
      const survey = await getProficiencySurvey(token, id);
      setDetail(survey);
      setMembers([]);
      return;
    }
    const [survey, roster] = await Promise.all([
      getProficiencySurvey(token, id),
      listProficiencyMembers(token, id, { status: statusFilter, department: departmentKey }),
    ]);
    setDetail(survey);
    setMembers(roster.items || []);
  }, [token, statusFilter, departmentKey, canManage, isDepartmentPage]);

  useEffect(() => {
    if (isDepartmentPage) {
      setSelectedId(Number(routeSurveyId));
      return;
    }
    const fromQuery = searchParams.get('survey');
    if (fromQuery) setSelectedId(Number(fromQuery));
  }, [isDepartmentPage, routeSurveyId, searchParams]);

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
      if (review?.member?.id && ['STALE', 'NOT_REVIEWABLE', 'NOT_INGESTABLE', 'LOCKED'].includes(err.code)) {
        try {
          const data = await getProficiencyMember(token, selectedId, review.member.id);
          setReview(data);
          await loadDetail(selectedId);
        } catch (reloadError) {
          setError(reloadError.message);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const onCreate = () => run(async () => {
    const created = await createProficiencySurvey(token, form);
    await loadList();
    setReview(null);
    setSelectedId(created.id);
    setSearchParams({ survey: String(created.id) });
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
  const showStudentList = isDepartmentPage || !canManage;
  const reviewOpen = canManage || !detail?.survey?.reviewEnd || taipeiToday() <= detail.survey.reviewEnd;
  const activeDepartmentName = (summary?.departments || []).find((row) => row.key === departmentKey)?.name || '這個系所';
  const reviewHint = !review?.submission
    ? '這位學生還沒有填報。'
    : review.member.status === 'pending_review'
      ? '請核對下面的填報內容。學生在你確認前仍可修改；若內容已更新，請重新開啟後再確認。確認後只更新名單狀態，中心入庫才會寫入英檢成績。'
    : departmentSeesCenterConfirm(review.member, canManage)
      ? '中心負責人已先確認這筆。'
    : review.member.status === 'dept_confirmed'
      ? '系所已確認。中心入庫後才會寫入英檢成績。'
      : '這是已送出的填報內容。';
  const hasScore = Boolean(review?.submission?.hasScore);
  const approveReady = hasScore
    ? Boolean(checks.identity && checks.examMeta && checks.scores)
    : Boolean(checks.identity && checks.none);
  const returnReady = reason.trim().length > 0;
  const reviewIndex = members.findIndex((row) => row.id === review?.member?.id);
  const confirmLabel = '確認通過';
  const returnLabel = canManage ? '退回補正' : '退回請學生修正';
  const canIngest = canManage && hasScore && ['dept_confirmed', 'ingest_failed'].includes(review?.member?.status);
  const showReviewActions = reviewOpen && review?.member?.status === 'pending_review';
  const showReturn = reviewOpen && ['pending_review', 'dept_confirmed', 'ingest_failed'].includes(review?.member?.status);
  const openNeighbor = (offset) => {
    const next = members[reviewIndex + offset];
    if (!next) return;
    openReview(next).catch((err) => setError(err.message));
  };

  return (
    <div className="container-fluid py-3">
      <h1 className="h3">英語能力調查</h1>
      {canManage && !isDepartmentPage ? (
        <>
          <p className="text-muted">
            名單來自該學期在學名冊，只含 25 個系所裡沒有有效英檢成績的本國學生。
            系所確認後，中心入庫才會寫入正式英檢紀錄。CEFR 由系統對照，學生不能自填。
          </p>
          {rule ? <p className="small text-muted">{rule}</p> : null}
        </>
      ) : null}
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {message ? <Alert variant="success">{message}</Alert> : null}

      {isDepartmentPage ? (
        <p className="mb-3">
          <Link to={`/admin/proficiency-surveys?survey=${routeSurveyId}`}>回到調查總表</Link>
        </p>
      ) : null}

      {!isDepartmentPage ? (
      <div className="d-flex flex-wrap gap-2 mb-3">
        {surveys.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={selectedId === item.id ? 'primary' : 'outline-secondary'}
            onClick={() => {
              setStatusFilter('');
              setReview(null);
              setSelectedId(item.id);
              setSearchParams({ survey: String(item.id) });
            }}
          >
            {item.name}（{item.status === 'draft' ? '草稿' : item.status === 'published' ? '進行中' : '已結案'}）
          </Button>
        ))}
      </div>
      ) : null}

      {canManage && !isDepartmentPage ? (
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
            {canManage && !isDepartmentPage && detail.survey.status === 'draft' ? (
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
            {canManage && !isDepartmentPage && detail.survey.status === 'published' ? (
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
            {canManage && !isDepartmentPage ? (
              <Button size="sm" variant="outline-secondary" onClick={() => setDepartmentsOpen((value) => !value)}>
                {departmentsOpen ? '收合系所承辦人' : '系所承辦人'}
              </Button>
            ) : null}
          </div>
          {canManage && !isDepartmentPage && departmentsOpen ? (
            <DepartmentEditor token={token} rows={departments} setRows={setDepartments} onError={setError} open />
          ) : null}

          {isDepartmentPage ? (
            <h2 className="h5">{activeDepartmentName}</h2>
          ) : null}

          {!isDepartmentPage && summary ? (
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
              ].filter(([label]) => canManage || (label !== '已入庫' && label !== '入庫失敗')).map(([label, value]) => (
                <Col key={label} xs={6} md={3}>
                  <div className="border rounded p-2">
                    <div className="small text-muted">{label}</div>
                    <strong>{value}</strong>
                  </div>
                </Col>
              ))}
            </Row>
          ) : null}

          {!isDepartmentPage ? (
          <Table size="sm" responsive>
            <thead>
              <tr>
                <th>系所</th>
                <th>應填</th>
                <th>已確認</th>
                <th>填報率</th>
                {canManage ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {(summary?.departments || []).map((row) => (
                <tr key={row.key}>
                  <td>{row.name}</td>
                  <td>{row.total}</td>
                  <td>{row.confirmed}</td>
                  <td>{row.fillRate}%</td>
                  {canManage ? (
                    <td>
                      <Link
                        className="btn btn-sm btn-outline-secondary"
                        to={`/admin/proficiency-surveys/${selectedId}/department?key=${encodeURIComponent(row.key)}`}
                      >
                        查看
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
          ) : null}

          {canManage && !showStudentList && detail.survey.status !== 'closed' ? (
            <Form
              className="d-flex gap-2 mb-3"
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

          {showStudentList ? (
          <div className="mb-4">
          <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
            <h2 className="h5 mb-0" tabIndex={-1} data-scroll-focus>學生名單</h2>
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
              {members.length ? members.map((row) => {
                const needsReview = row.status === 'pending_review';
                const needsIngest = canManage && (row.status === 'dept_confirmed' || row.status === 'ingest_failed');
                const viewing = review?.member?.id === row.id;
                const actionLabel = viewing
                  ? (needsReview ? '審核中' : needsIngest ? '入庫中' : '查看中')
                  : (needsReview ? '審核' : needsIngest ? '入庫' : '查看');
                return (
                  <tr
                    key={row.id}
                    id={`proficiency-member-${row.id}`}
                    className={viewing ? 'table-primary' : undefined}
                    tabIndex={-1}
                    data-scroll-focus={viewing ? true : undefined}
                    style={{ scrollMarginTop: '5rem' }}
                  >
                    <td>{row.studentId}</td>
                    <td>{row.studentName}</td>
                    <td>{row.grade ? `大${['', '一', '二', '三', '四', '五', '六', '七'][row.grade] || row.grade}` : ''}</td>
                    <td>{row.departmentName}</td>
                    <td>{memberStatusLabel(row, canManage)}</td>
                    <td>
                      <ViewButton
                        active={viewing}
                        onClick={() => openReview(row).catch((err) => setError(err.message))}
                      >
                        {actionLabel}
                      </ViewButton>
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={6} className="text-muted">這個條件下沒有學生。</td>
                </tr>
              )}
            </tbody>
          </Table>
          </div>
          ) : null}
        </>
      ) : null}

      <Modal show={Boolean(review)} onHide={() => setReview(null)} size="lg" scrollable centered>
        <Modal.Header closeButton>
          <Modal.Title>{review ? `${review.member.studentName} ${review.member.studentId}` : '學生填報'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {review ? (
            <>
              <p className="small text-muted">{reviewHint}</p>
              {departmentSeesCenterConfirm(review.member, canManage) ? (
                <Alert variant="info">中心負責人已先確認這筆，系所端不必再確認。</Alert>
              ) : null}
              {!review.submission ? <p className="mb-0">尚未填報。</p> : (
                <>
                  <p>{review.submission.hasScore ? '學生回報有成績' : '學生回報尚未取得成績'}</p>
                  {(review.submission.exams || []).map((exam, index) => (
                    <div key={index} className="mb-2">
                      <strong>{exam.examType}</strong> {exam.examDate} {exam.level || ''}
                      <ul className="mb-0">
                        {orderedSkillEntries(exam.skills).map(([skill, value]) => (
                          <li key={skill}>{SKILL_LABEL[skill] || skill}：{value.rawScore ?? '—'} / {cefrText(value)}</li>
                        ))}
                      </ul>
                      {unmappedSkillNames(exam).length ? (
                        <p className="small text-muted mb-0">
                          {unmappedSkillNames(exam).join('、')}沒有對出 CEFR。原始分數會留下，這筆不能入庫。
                        </p>
                      ) : null}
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
                  {showReviewActions ? (
                    <>
                      <Form.Check id="proficiency-check-identity" label="學生身分與成績單相符" checked={checks.identity} onChange={(event) => setChecks({ ...checks, identity: event.target.checked })} />
                      {hasScore ? (
                        <>
                          <Form.Check id="proficiency-check-exam" label="英檢種類及測驗日期正確" checked={checks.examMeta} onChange={(event) => setChecks({ ...checks, examMeta: event.target.checked })} />
                          <Form.Check id="proficiency-check-scores" label="原始成績與系統對照的 CEFR 正確" checked={checks.scores} onChange={(event) => setChecks({ ...checks, scores: event.target.checked })} />
                        </>
                      ) : (
                        <Form.Check id="proficiency-check-none" label="確認尚未取得可填報的英檢成績" checked={checks.none} onChange={(event) => setChecks({ ...checks, none: event.target.checked })} />
                      )}
                      {!approveReady ? (
                        <p id="proficiency-approve-hint" className="small text-muted mt-2 mb-0">
                          {hasScore ? `三項都勾選後才能${confirmLabel}。` : '兩項都勾選後才能確認。'}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {showReturn ? (
                    <>
                      <Form.Control
                        id="proficiency-return-reason"
                        className="my-2"
                        aria-label="退回原因"
                        placeholder="退回原因（退回時必填）"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                      />
                      {!returnReady ? (
                        <p id="proficiency-return-hint" className="small text-muted mb-2">退回前要填寫原因。</p>
                      ) : null}
                    </>
                  ) : null}
                  {showReviewActions || showReturn || canIngest ? (
                    <div className="d-flex flex-wrap gap-2">
                      {showReviewActions ? (
                        <Button
                          variant="success"
                          disabled={busy || !approveReady}
                          aria-describedby={approveReady ? undefined : 'proficiency-approve-hint'}
                          onClick={() => run(async () => {
                            const data = await approveProficiencyMember(token, selectedId, review.member.id, {
                              checks,
                              expectedRevision: review.member.revision,
                            });
                            setReview(data);
                            setMessage(hasScore
                              ? '已確認。中心入庫後才會寫入英檢成績。'
                              : '已確認這位學生尚未取得成績。');
                            await loadDetail(selectedId);
                          })}
                        >
                          {confirmLabel}
                        </Button>
                      ) : null}
                      {canIngest ? (
                        <Button
                          variant="success"
                          disabled={busy}
                          onClick={() => run(async () => {
                            const data = await ingestProficiencyMember(token, selectedId, review.member.id, {
                              expectedRevision: review.member.revision,
                            });
                            setReview(data);
                            if (data.member.status === 'ingest_failed') {
                              setError(data.submission?.ingestError || '沒有寫入正式成績。');
                            } else {
                              setMessage('已寫入英檢成績。分析頁要等快照重建。');
                            }
                            await loadDetail(selectedId);
                          })}
                        >
                          入庫
                        </Button>
                      ) : null}
                      {showReturn ? (
                        <Button
                          variant="outline-danger"
                          disabled={busy || !returnReady}
                          aria-describedby={returnReady ? undefined : 'proficiency-return-hint'}
                          onClick={() => run(async () => {
                            const data = await returnProficiencyMember(token, selectedId, review.member.id, {
                              reason,
                              expectedRevision: review.member.revision,
                            });
                            setReview(data);
                            setMessage('已退回。');
                            await loadDetail(selectedId);
                          })}
                        >
                          {returnLabel}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  {review.submission.ingestError ? <Alert className="mt-2 mb-0" variant="warning">{review.submission.ingestError}</Alert> : null}
                </>
              )}
            </>
          ) : null}
        </Modal.Body>
        <Modal.Footer className="justify-content-between">
          <div className="d-flex gap-2">
            <Button size="sm" variant="outline-secondary" disabled={reviewIndex <= 0} onClick={() => openNeighbor(-1)}>上一位</Button>
            <Button size="sm" variant="outline-secondary" disabled={reviewIndex < 0 || reviewIndex >= members.length - 1} onClick={() => openNeighbor(1)}>下一位</Button>
          </div>
          <span className="small text-muted">{reviewIndex >= 0 ? `${reviewIndex + 1} / ${members.length}` : ''}</span>
          <Button size="sm" variant="outline-secondary" onClick={() => setReview(null)}>關閉</Button>
        </Modal.Footer>
      </Modal>

    </div>
  );
}

function DepartmentEditor({ token, rows, setRows, onError, open }) {
  useEffect(() => {
    if (!open) return undefined;
    listProficiencyDepartments(token).then((data) => setRows(data.items || [])).catch((err) => onError(err.message));
    return undefined;
  }, [open, token, setRows, onError]);

  if (!open) return null;
  return (
    <Table size="sm" className="mb-3">
          <thead>
            <tr>
              <th>代碼</th>
              <th>系所</th>
              <th>承辦人</th>
              <th>通知信箱</th>
              <th>登入帳號</th>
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
  );
}

function DepartmentRow({ token, row, onSaved, onError }) {
  const [email, setEmail] = useState(row.email || '');
  const [contactName, setContactName] = useState(row.contactName || '');
  const [reviewerUsername, setReviewerUsername] = useState(row.reviewerUsername || '');
  return (
    <tr>
      <td>{row.codePending ? `${row.code}（待確認）` : row.code}</td>
      <td>{row.name}</td>
      <td><Form.Control size="sm" value={contactName} onChange={(event) => setContactName(event.target.value)} /></td>
      <td><Form.Control size="sm" value={email} onChange={(event) => setEmail(event.target.value)} /></td>
      <td>
        <Form.Control
          size="sm"
          value={reviewerUsername}
          placeholder="員工編號或本地帳號"
          onChange={(event) => setReviewerUsername(event.target.value)}
        />
      </td>
      <td>
        <Button size="sm" variant="outline-primary" onClick={() => {
          updateProficiencyDepartment(token, row.code, { email, contactName, reviewerUsername })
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
