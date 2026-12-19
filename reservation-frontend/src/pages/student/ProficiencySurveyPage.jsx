import React, { useEffect, useState } from 'react';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import useStudentSession from '../../hooks/useStudentSession';
import {
  deleteStudentProficiencyFile,
  getStudentProficiencySurvey,
  saveStudentProficiencySurvey,
  uploadStudentProficiencyFile,
} from '../../services/proficiencySurveyApi';
import './ProficiencySurveyPage.css';

const SKILL_LABEL = {
  listening: '聽力',
  reading: '閱讀',
  speaking: '口說',
  writing: '寫作',
};

function emptyExam() {
  return { examType: '', examDate: '', level: '', skills: {}, totalScore: '' };
}

function studentNote(note) {
  return String(note || '')
    .split('。')
    .map((part) => part.trim())
    .filter((part) => part && !/CEFR/i.test(part))
    .join('。');
}

export default function ProficiencySurveyPage() {
  const session = useStudentSession();
  const token = session?.token || '';
  const [task, setTask] = useState(null);
  const [hasScore, setHasScore] = useState(null);
  const [exams, setExams] = useState([emptyExam()]);
  const [declared, setDeclared] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const applyTask = (data) => {
    setTask(data);
    const submission = data?.submission;
    if (!submission) {
      setHasScore(null);
      setExams([emptyExam()]);
      setDeclared(false);
      return;
    }
    setHasScore(!!submission.hasScore);
    setExams(submission.exams?.length ? submission.exams : [emptyExam()]);
    setDeclared(!!submission.hasScore && !!submission.declared);
  };

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return undefined;
    }
    let cancel = false;
    getStudentProficiencySurvey(token)
      .then((data) => {
        if (!cancel) applyTask(data);
      })
      .catch((err) => {
        if (!cancel) setError(err.message);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [token]);

  const today = task?.today || '';
  const status = task?.member?.status;
  const pastStudentDeadline = Boolean(today && task?.survey?.studentEnd && today > task.survey.studentEnd);
  const pastReviewDeadline = Boolean(today && task?.survey?.reviewEnd && today > task.survey.reviewEnd);
  const locked = ['dept_confirmed', 'confirmed_score', 'confirmed_none', 'ingest_failed'].includes(status)
    || (status === 'not_submitted' && pastStudentDeadline)
    || (status === 'returned' && pastReviewDeadline)
    || (status === 'pending_review' && pastReviewDeadline);
  const examTypes = task?.examTypes || [];

  const updateExam = (index, patch) => {
    setExams((current) => current.map((exam, i) => (i === index ? { ...exam, ...patch } : exam)));
  };

  const updateSkill = (index, skill, patch) => {
    setExams((current) => current.map((exam, i) => {
      if (i !== index) return exam;
      return {
        ...exam,
        skills: { ...exam.skills, [skill]: { ...(exam.skills?.[skill] || {}), ...patch } },
      };
    }));
  };

  const removeExam = (index) => {
    setExams((current) => (current.length < 2 ? current : current.filter((_, i) => i !== index)));
  };

  const chooseScore = (value) => {
    setHasScore(value);
    if (!value) setDeclared(false);
  };

  const payload = (submit) => ({
    hasScore,
    exams: hasScore ? exams : [],
    declared: hasScore ? declared : false,
    submit,
    expectedRevision: task?.member?.revision,
  });

  const reloadAfterConflict = async (err) => {
    setError(err.message);
    if (!['STALE', 'LOCKED', 'DEADLINE'].includes(err.code)) return;
    try {
      const data = await getStudentProficiencySurvey(token);
      applyTask(data);
    } catch (reloadError) {
      setError(reloadError.message);
    }
  };

  const save = async (submit) => {
    setSaving(true);
    setError('');
    setMessage('');
    if (submit && hasScore && !declared) {
      setError('送出前請確認填報內容與證明文件相符');
      setSaving(false);
      return;
    }
    try {
      const data = await saveStudentProficiencySurvey(token, payload(submit));
      applyTask(data);
      setMessage(submit ? '已送出。系所確認前仍可修改。' : '已儲存。');
    } catch (err) {
      await reloadAfterConflict(err);
    } finally {
      setSaving(false);
    }
  };

  const onUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    try {
      const data = await uploadStudentProficiencyFile(token, file, task?.member?.revision);
      applyTask(data);
    } catch (err) {
      await reloadAfterConflict(err);
    }
  };

  const onDeleteFile = async (fileId) => {
    setError('');
    try {
      const data = await deleteStudentProficiencyFile(token, fileId, task?.member?.revision);
      applyTask(data);
    } catch (err) {
      await reloadAfterConflict(err);
    }
  };

  if (!token) {
    return (
      <div className="container py-4">
        <Alert variant="secondary">請先登入學生帳號。<Link to="/student/login">前往登入</Link></Alert>
      </div>
    );
  }
  if (loading) return <div className="container py-5 text-center"><Spinner animation="border" /></div>;

  return (
    <div className="container py-4 proficiency-survey">
      <p className="proficiency-survey__kicker">我的學習 / 英語能力調查</p>
      <h1 className="h3 proficiency-survey__title">{task?.survey?.name || '英語能力調查'}</h1>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {message ? <Alert variant="success">{message}</Alert> : null}
      {!task?.survey ? <Alert variant="secondary">目前沒有進行中的調查。</Alert> : null}
      {task?.survey && !task.member ? (
        <Alert variant="secondary">這期調查名單沒有你。若你認為應列入，請聯絡英語中心。</Alert>
      ) : null}
      {task?.member ? (
        <>
          <p className="proficiency-survey__meta">
            <span>填報截止日 {task.survey.studentEnd}</span>
            <span className="proficiency-survey__status">{statusLabel(task.member.status)}</span>
          </p>
          {task.submission?.returnReason ? (
            <Alert variant="warning">退回原因：{task.submission.returnReason}</Alert>
          ) : null}
          {status === 'pending_review' && !locked ? (
            <Alert variant="info">已送出。系所確認前仍可修改。</Alert>
          ) : null}
          <p className="proficiency-survey__lead">即使尚未取得成績，也可以完成回報。</p>
          <div className="proficiency-survey__choices">
            <label className={`proficiency-choice${hasScore === true ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="hasScore"
                className="form-check-input"
                checked={hasScore === true}
                disabled={locked}
                onChange={() => chooseScore(true)}
              />
              <span>
                <strong>有，我已取得英檢成績</strong>
                <small>填寫分數並上傳證明</small>
              </span>
            </label>
            <label className={`proficiency-choice${hasScore === false ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="hasScore"
                className="form-check-input"
                checked={hasScore === false}
                disabled={locked}
                onChange={() => chooseScore(false)}
              />
              <span>
                <strong>沒有，我目前尚未取得英檢成績</strong>
                <small>不需要上傳證明</small>
              </span>
            </label>
          </div>
          {hasScore ? (
            <>
              <p className="proficiency-survey__lead">沒考的技能請留空，不要填 0。</p>
              {exams.map((exam, index) => {
                const spec = examTypes.find((item) => item.code === exam.examType) || null;
                const skills = spec?.skills || [];
                const note = studentNote(spec?.note);
                return (
                  <section key={index} className="proficiency-exam">
                    <div className="proficiency-exam__head">
                      <h2>第 {index + 1} 筆成績</h2>
                      {!locked && exams.length > 1 ? (
                        <Button variant="outline-danger" size="sm" type="button" onClick={() => removeExam(index)}>
                          移除此筆
                        </Button>
                      ) : null}
                    </div>
                    <Form.Group className="mb-2" controlId={`exam-type-${index}`}>
                      <Form.Label>英檢種類</Form.Label>
                      <Form.Select
                        value={exam.examType}
                        disabled={locked}
                        onChange={(event) => updateExam(index, { examType: event.target.value, skills: {} })}
                      >
                        <option value="">請選擇</option>
                        {examTypes.map((item) => (
                          <option key={item.code} value={item.code}>{item.label}</option>
                        ))}
                      </Form.Select>
                      {note ? <Form.Text>{note}</Form.Text> : null}
                    </Form.Group>
                    {spec ? (
                      <>
                        <Form.Group className="mb-2" controlId={`exam-date-${index}`}>
                          <Form.Label>測驗日期</Form.Label>
                          <Form.Control
                            type="date"
                            value={exam.examDate || ''}
                            disabled={locked}
                            onChange={(event) => updateExam(index, { examDate: event.target.value })}
                          />
                        </Form.Group>
                        {spec.levelBased ? (
                          <Form.Group className="mb-2" controlId={`exam-level-${index}`}>
                            <Form.Label>{spec.code === 'GEPT' ? '報考級別' : '測驗級別'}</Form.Label>
                            <Form.Control
                              value={exam.level || ''}
                              disabled={locked}
                              placeholder={spec.code === 'GEPT' ? '例如中級、中高級' : '例如 FCE、B2 First'}
                              onChange={(event) => updateExam(index, { level: event.target.value })}
                            />
                          </Form.Group>
                        ) : null}
                        {skills.map((skill) => (
                          <div
                            key={skill}
                            className={`proficiency-skill${spec.levelBased ? ' proficiency-skill--level' : ''}`}
                          >
                            <div className="proficiency-skill__name">{SKILL_LABEL[skill]}</div>
                            {spec.levelBased ? (
                              <Form.Check
                                label="有考"
                                checked={Boolean(exam.skills?.[skill]?.taken)}
                                disabled={locked}
                                onChange={(event) => updateSkill(index, skill, { taken: event.target.checked })}
                              />
                            ) : null}
                            <Form.Control
                              aria-label={`${SKILL_LABEL[skill]}原始分數`}
                              placeholder="原始分數"
                              value={exam.skills?.[skill]?.rawScore ?? ''}
                              disabled={locked}
                              onChange={(event) => updateSkill(index, skill, { rawScore: event.target.value })}
                            />
                          </div>
                        ))}
                      </>
                    ) : null}
                  </section>
                );
              })}
              {!locked ? (
                <Button
                  variant="outline-primary"
                  size="sm"
                  type="button"
                  className="mb-3"
                  onClick={() => setExams((current) => [...current, emptyExam()])}
                >
                  新增另一筆成績
                </Button>
              ) : null}
              <Form.Group className="mb-3" controlId="proficiency-proof">
                <Form.Label>英檢證明（PDF、JPG、PNG，1 到 3 個，單檔 10 MB）</Form.Label>
                {(task.files || []).length ? (
                  <ul className="proficiency-files">
                    {(task.files || []).map((file) => (
                      <li key={file.id}>
                        <span>{file.originalName}</span>
                        {!locked ? (
                          <Button variant="outline-secondary" size="sm" type="button" onClick={() => onDeleteFile(file.id)}>
                            移除
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="proficiency-survey__lead mb-2">尚未上傳證明。</p>
                )}
                {!locked ? <Form.Control type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={onUpload} /> : null}
              </Form.Group>
              <Form.Check
                id="proficiency-declared"
                className="proficiency-declare"
                label="我確認填報內容與證明文件相符"
                checked={declared}
                disabled={locked}
                onChange={(event) => setDeclared(event.target.checked)}
              />
            </>
          ) : null}
          {!locked ? (
            <div className="proficiency-survey__actions">
              <Button variant="outline-secondary" type="button" disabled={saving || hasScore == null} onClick={() => save(false)}>儲存</Button>
              <Button variant="primary" type="button" disabled={saving || hasScore == null} onClick={() => save(true)}>
                {saving ? '送出中…' : '確認送出'}
              </Button>
            </div>
          ) : (
            <Alert variant="info">
              {status === 'returned' && pastReviewDeadline
                ? '已過系所審核截止日，不能再送補正。'
                : status === 'pending_review' && pastReviewDeadline
                  ? '已過系所審核截止日，不能再修改。'
                : status === 'not_submitted' && pastStudentDeadline
                  ? '已過填報截止日，這筆維持未填報。'
                  : '系所已確認，不能再修改。'}
            </Alert>
          )}
        </>
      ) : null}
    </div>
  );
}

function statusLabel(status) {
  const labels = {
    not_submitted: '尚未填報',
    pending_review: '待審核',
    returned: '待補正',
    dept_confirmed: '系所已確認',
    confirmed_score: '已確認有效成績',
    confirmed_none: '已確認尚未取得',
    ingest_failed: '入庫失敗',
  };
  return labels[status] || status;
}
