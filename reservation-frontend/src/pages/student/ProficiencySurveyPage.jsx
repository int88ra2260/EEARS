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

const SKILL_LABEL = {
  listening: '聽力',
  reading: '閱讀',
  speaking: '口說',
  writing: '寫作',
};

function emptyExam(type) {
  return { examType: type?.code || '', examDate: '', skills: {}, totalScore: '', overallCefr: '' };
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
      setExams([emptyExam(data?.examTypes?.[0])]);
      setDeclared(false);
      return;
    }
    setHasScore(!!submission.hasScore);
    setExams(submission.exams?.length ? submission.exams : [emptyExam(data?.examTypes?.[0])]);
    setDeclared(!!submission.declared);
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

  const locked = ['pending_review', 'confirmed_score', 'confirmed_none', 'ingest_failed'].includes(task?.member?.status);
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

  const payload = (submit) => ({
    hasScore,
    exams: hasScore ? exams : [],
    declared,
    submit,
  });

  const save = async (submit) => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const data = await saveStudentProficiencySurvey(token, payload(submit));
      applyTask(data);
      setMessage(submit ? '已送出，等待系所審核。' : '已儲存。');
    } catch (err) {
      setError(err.message);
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
      const data = await uploadStudentProficiencyFile(token, file);
      applyTask(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const onDeleteFile = async (fileId) => {
    setError('');
    try {
      const data = await deleteStudentProficiencyFile(token, fileId);
      applyTask(data);
    } catch (err) {
      setError(err.message);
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
    <div className="container py-4" style={{ maxWidth: 860 }}>
      <p className="text-muted mb-1">我的學習 / 英語能力調查</p>
      <h1 className="h3">{task?.survey?.name || '英語能力調查'}</h1>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {message ? <Alert variant="success">{message}</Alert> : null}
      {!task?.survey ? <Alert variant="secondary">目前沒有進行中的調查。</Alert> : null}
      {task?.survey && !task.member ? (
        <Alert variant="secondary">這期調查名單沒有你。若你認為應列入，請聯絡英語中心。</Alert>
      ) : null}
      {task?.member ? (
        <>
          <p>
            填報截止日：{task.survey.studentEnd}
            {' '}
            <span className="badge text-bg-light">{statusLabel(task.member.status)}</span>
          </p>
          {task.submission?.returnReason ? (
            <Alert variant="warning">退回原因：{task.submission.returnReason}</Alert>
          ) : null}
          <p className="text-muted">即使尚未取得成績，也可以完成回報。沒考的技能請留空，不要填 0。</p>
          <Form.Check
            type="radio"
            name="hasScore"
            label="有，我已取得英檢成績"
            checked={hasScore === true}
            disabled={locked}
            onChange={() => setHasScore(true)}
          />
          <Form.Check
            type="radio"
            name="hasScore"
            className="mb-3"
            label="沒有，我目前尚未取得英檢成績"
            checked={hasScore === false}
            disabled={locked}
            onChange={() => setHasScore(false)}
          />
          {hasScore ? exams.map((exam, index) => {
            const spec = examTypes.find((item) => item.code === exam.examType) || examTypes[0];
            const skills = spec?.skills || [];
            return (
              <div key={index} className="border rounded p-3 mb-3">
                <Form.Group className="mb-2">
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
                  {spec?.note ? <Form.Text>{spec.note}</Form.Text> : null}
                </Form.Group>
                <Form.Group className="mb-2">
                  <Form.Label>測驗日期</Form.Label>
                  <Form.Control
                    type="date"
                    value={exam.examDate || ''}
                    disabled={locked}
                    onChange={(event) => updateExam(index, { examDate: event.target.value })}
                  />
                </Form.Group>
                {skills.map((skill) => (
                  <div key={skill} className="row g-2 mb-2">
                    <div className="col-4 align-self-center">{SKILL_LABEL[skill]}</div>
                    <div className="col">
                      <Form.Control
                        placeholder="原始分數"
                        value={exam.skills?.[skill]?.rawScore ?? ''}
                        disabled={locked}
                        onChange={(event) => updateSkill(index, skill, { rawScore: event.target.value })}
                      />
                    </div>
                    <div className="col">
                      <Form.Select
                        value={exam.skills?.[skill]?.cefr || ''}
                        disabled={locked}
                        onChange={(event) => updateSkill(index, skill, { cefr: event.target.value })}
                      >
                        <option value="">CEFR（照成績單）</option>
                        {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((level) => (
                          <option key={level} value={level}>{level}</option>
                        ))}
                      </Form.Select>
                    </div>
                  </div>
                ))}
              </div>
            );
          }) : null}
          {hasScore && !locked ? (
            <Button
              variant="outline-secondary"
              size="sm"
              className="mb-3"
              onClick={() => setExams((current) => [...current, emptyExam(examTypes[0])])}
            >
              新增另一筆成績
            </Button>
          ) : null}
          {hasScore ? (
            <div className="mb-3">
              <Form.Label>英檢證明（PDF、JPG、PNG，1 到 3 個，單檔 10 MB）</Form.Label>
              <ul>
                {(task.files || []).map((file) => (
                  <li key={file.id}>
                    {file.originalName}
                    {!locked ? (
                      <Button variant="link" size="sm" onClick={() => onDeleteFile(file.id)}>移除</Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {!locked ? <Form.Control type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={onUpload} /> : null}
            </div>
          ) : null}
          <Form.Check
            className="mb-3"
            label="我確認填報內容與證明文件相符"
            checked={declared}
            disabled={locked}
            onChange={(event) => setDeclared(event.target.checked)}
          />
          {!locked ? (
            <div className="d-flex gap-2">
              <Button variant="outline-secondary" disabled={saving || hasScore == null} onClick={() => save(false)}>儲存</Button>
              <Button variant="primary" disabled={saving || hasScore == null} onClick={() => save(true)}>
                {saving ? '送出中…' : '確認送出'}
              </Button>
            </div>
          ) : (
            <Alert variant="info">這筆已送出。系所審核完成前不能修改。</Alert>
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
    confirmed_score: '已確認有效成績',
    confirmed_none: '已確認尚未取得',
    ingest_failed: '入庫失敗',
  };
  return labels[status] || status;
}
