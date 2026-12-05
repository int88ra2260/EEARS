import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Alert from 'react-bootstrap/Alert';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import Spinner from 'react-bootstrap/Spinner';
import {
  fetchMyCurrentRewardAccount,
  fetchMyRewardAccounts,
  submitMyRewardAccount,
  uploadMyPassbookImage,
  deleteMyPassbookImage,
  fetchMyPassbookImageBlob,
} from '../../services/learningPartnerRewardAccountApi';
import '../../components/student/StudentRecordShell.css';

const PASSBOOK_MAX_BYTES = 5 * 1024 * 1024;
const PASSBOOK_ACCEPT = 'image/jpeg,image/png,image/webp';
const PASSBOOK_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function formatMoney(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '—';
  return `NT$ ${n.toLocaleString('zh-TW')}`;
}

function awardLabel(record) {
  if (record?.awardType === 'individual_special') return '個人特別獎';
  if (record?.rank != null) return `第 ${record.rank} 名`;
  return record?.awardTypeLabel || '名次獎';
}

function recordSwitchLabel(item) {
  const award = item.awardType === 'individual_special'
    ? '個人特別獎'
    : (item.rank != null ? `第 ${item.rank} 名` : '名次獎');
  return `${item.semester}・${award}`;
}

export default function LearningPartnerRewardAccountPage() {
  const [params] = useSearchParams();
  const semesterQuery = params.get('semester') || '';
  const idQuery = params.get('id') || '';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [record, setRecord] = useState(null);
  const [allRecords, setAllRecords] = useState([]);

  const [householdAddress, setHouseholdAddress] = useState('');
  const [accountType, setAccountType] = useState('');
  const [postOfficeCode, setPostOfficeCode] = useState('');
  const [postAccountNumber, setPostAccountNumber] = useState('');
  const [bankNameAndCode, setBankNameAndCode] = useState('');
  const [bankBranchNameAndCode, setBankBranchNameAndCode] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');

  const applyRecord = (data) => {
    setRecord(data);
    setHouseholdAddress(data.householdAddress || '');
    setAccountType(data.accountType || '');
    setPostOfficeCode(data.postOfficeCode || '');
    setPostAccountNumber(data.postAccountNumber || '');
    setBankNameAndCode(data.bankNameAndCode || '');
    setBankBranchNameAndCode(data.bankBranchNameAndCode || '');
    setBankAccountNumber(data.bankAccountNumber || '');
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      fetchMyRewardAccounts().catch(() => []),
      fetchMyCurrentRewardAccount({
        semester: semesterQuery || undefined,
        id: idQuery || undefined,
      }).catch((err) => {
        if (err.status === 404) return null;
        throw err;
      }),
    ])
      .then(([list, current]) => {
        if (cancelled) return;
        setAllRecords(list);
        if (current) applyRecord(current);
        else if (list.length === 1) applyRecord(list[0]);
        else setRecord(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || '載入失敗');
          setRecord(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [semesterQuery, idQuery]);

  const readOnly = useMemo(() => !record?.editable, [record]);

  const [passbookFile, setPassbookFile] = useState(null);
  const [passbookError, setPassbookError] = useState('');
  const [passbookBusy, setPassbookBusy] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [savedPreviewUrl, setSavedPreviewUrl] = useState('');
  const passbookInputRef = useRef(null);

  useEffect(() => {
    if (!passbookFile) {
      setLocalPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(passbookFile);
    setLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [passbookFile]);

  const recordId = record?.id;
  const hasPassbookImage = Boolean(record?.hasPassbookImage);
  const passbookUploadedAt = record?.passbookImageUploadedAt || '';
  useEffect(() => {
    setPassbookFile(null);
    setPassbookError('');
  }, [recordId]);

  useEffect(() => {
    if (!recordId || !hasPassbookImage) {
      setSavedPreviewUrl('');
      return undefined;
    }
    let cancelled = false;
    let objectUrl = '';
    fetchMyPassbookImageBlob(recordId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSavedPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setSavedPreviewUrl('');
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [recordId, hasPassbookImage, passbookUploadedAt]);

  const handlePassbookSelect = (event) => {
    const file = event.target.files?.[0] || null;
    setPassbookError('');
    if (!file) {
      setPassbookFile(null);
      return;
    }
    if (!PASSBOOK_TYPES.has(file.type)) {
      setPassbookFile(null);
      setPassbookError('僅支援 JPG / PNG / WebP 圖片');
      event.target.value = '';
      return;
    }
    if (file.size > PASSBOOK_MAX_BYTES) {
      setPassbookFile(null);
      setPassbookError('檔案大小不可超過 5MB');
      event.target.value = '';
      return;
    }
    setPassbookFile(file);
  };

  const resetPassbookInput = () => {
    setPassbookFile(null);
    if (passbookInputRef.current) passbookInputRef.current.value = '';
  };

  const handlePassbookUpload = async () => {
    if (!record?.id || !passbookFile || readOnly) return;
    setPassbookBusy(true);
    setPassbookError('');
    setNotice('');
    try {
      const updated = await uploadMyPassbookImage(record.id, passbookFile);
      setRecord((prev) => (prev ? {
        ...prev,
        hasPassbookImage: updated.hasPassbookImage,
        passbookImageUploadedAt: updated.passbookImageUploadedAt,
      } : prev));
      resetPassbookInput();
      setNotice('存摺照片已上傳。截止前可重新上傳覆蓋。');
    } catch (err) {
      setPassbookError(err.message || '存摺照片上傳失敗');
    } finally {
      setPassbookBusy(false);
    }
  };

  const handlePassbookDelete = async () => {
    if (!record?.id || readOnly) return;
    setPassbookBusy(true);
    setPassbookError('');
    setNotice('');
    try {
      const updated = await deleteMyPassbookImage(record.id);
      setRecord((prev) => (prev ? {
        ...prev,
        hasPassbookImage: updated.hasPassbookImage,
        passbookImageUploadedAt: updated.passbookImageUploadedAt,
      } : prev));
      setNotice('已刪除存摺照片。');
    } catch (err) {
      setPassbookError(err.message || '存摺照片刪除失敗');
    } finally {
      setPassbookBusy(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!record?.id || readOnly) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await submitMyRewardAccount(record.id, {
        householdAddress,
        accountType,
        postOfficeCode,
        postAccountNumber,
        bankNameAndCode,
        bankBranchNameAndCode,
        bankAccountNumber,
      });
      applyRecord(updated);
      setNotice('帳戶資料已送出。截止前仍可再修正。');
      const list = await fetchMyRewardAccounts().catch(() => []);
      setAllRecords(list);
    } catch (err) {
      setError(err.message || '提交失敗');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <Spinner animation="border" />
        <p className="text-muted mt-3 mb-0">載入獲獎帳戶填寫資料…</p>
      </div>
    );
  }

  return (
    <div className="container py-4" style={{ maxWidth: 720 }}>
      <div className="mb-3">
        <Link to="/student/account" className="btn btn-outline-secondary btn-sm">回到我的帳號</Link>
      </div>

      <h1 className="h3 mb-2">學習有伴獲獎帳戶資料填寫</h1>
      <p className="text-muted mb-4">
        請擇一填寫郵局或銀行帳戶。非郵局或台銀者，須扣除匯款手續費。
      </p>

      {error ? <Alert variant="danger">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {!record ? (
        <Alert variant="warning" className="mb-0">
          目前沒有需要填寫的獲獎帳戶資料。若剛收到通知信，請確認已用獲獎學號登入，或稍後再試。
        </Alert>
      ) : (
        <>
          {allRecords.length > 1 ? (
            <Alert variant="light" className="border mb-3">
              <div className="fw-semibold mb-2">您有多筆獲獎填寫紀錄</div>
              <div className="d-flex flex-wrap gap-2">
                {allRecords.map((item) => (
                  <Link
                    key={item.id}
                    className={`btn btn-sm ${item.id === record.id ? 'btn-primary' : 'btn-outline-primary'}`}
                    to={`/student/learning-partner/reward-account?id=${item.id}`}
                  >
                    {recordSwitchLabel(item)}
                  </Link>
                ))}
              </div>
            </Alert>
          ) : null}

          <div className="card mb-3">
            <div className="card-body">
              <div className="row g-2 small">
                <div className="col-md-4"><span className="text-muted">學期</span><div className="fw-semibold">{record.semester}</div></div>
                <div className="col-md-4"><span className="text-muted">獎項</span><div className="fw-semibold">{awardLabel(record)}</div></div>
                <div className="col-md-4"><span className="text-muted">獎勵金額</span><div className="fw-semibold">{formatMoney(record.rewardAmount)}</div></div>
                <div className="col-md-6">
                  <span className="text-muted">隊伍</span>
                  <div className="fw-semibold">{record.teamName || (record.teamId ? `團體 #${record.teamId}` : '—')}</div>
                </div>
                <div className="col-md-6">
                  <span className="text-muted">填寫截止</span>
                  <div className="fw-semibold">{record.deadlineDisplay}前（當日 23:59）</div>
                </div>
              </div>
            </div>
          </div>

          {record.status === 'locked' ? (
            <Alert variant="danger">已超過填寫期限，表單已上鎖，無法再提交或修改。</Alert>
          ) : null}
          {record.status === 'submitted' && record.editable ? (
            <Alert variant="info">您已送出資料；截止前仍可修正後再次送出。</Alert>
          ) : null}

          <Form onSubmit={handleSubmit}>
            <Form.Group className="mb-3">
              <Form.Label>戶籍地址</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={householdAddress}
                onChange={(e) => setHouseholdAddress(e.target.value)}
                disabled={readOnly || saving}
                required
              />
            </Form.Group>

            <fieldset className="mb-3">
              <legend className="fs-6 fw-semibold">帳戶類型（請擇一）</legend>
              <Form.Check
                type="radio"
                id="account-post"
                name="accountType"
                label="郵局"
                value="post_office"
                checked={accountType === 'post_office'}
                onChange={() => setAccountType('post_office')}
                disabled={readOnly || saving}
                className="mb-2"
              />
              <Form.Check
                type="radio"
                id="account-bank"
                name="accountType"
                label="銀行（非郵局或台銀者，須扣除匯款手續費）"
                value="bank"
                checked={accountType === 'bank'}
                onChange={() => setAccountType('bank')}
                disabled={readOnly || saving}
              />
            </fieldset>

            {accountType === 'post_office' ? (
              <div className="border rounded p-3 mb-3">
                <Form.Group className="mb-3">
                  <Form.Label>郵局局號</Form.Label>
                  <Form.Control
                    value={postOfficeCode}
                    onChange={(e) => setPostOfficeCode(e.target.value)}
                    disabled={readOnly || saving}
                    required
                  />
                </Form.Group>
                <Form.Group>
                  <Form.Label>帳號</Form.Label>
                  <Form.Control
                    value={postAccountNumber}
                    onChange={(e) => setPostAccountNumber(e.target.value)}
                    disabled={readOnly || saving}
                    required
                  />
                </Form.Group>
              </div>
            ) : null}

            {accountType === 'bank' ? (
              <div className="border rounded p-3 mb-3">
                <Form.Group className="mb-3">
                  <Form.Label>全名銀行名稱與代碼</Form.Label>
                  <Form.Control
                    value={bankNameAndCode}
                    onChange={(e) => setBankNameAndCode(e.target.value)}
                    disabled={readOnly || saving}
                    required
                    placeholder="例：臺灣銀行 / 004"
                  />
                </Form.Group>
                <Form.Group className="mb-3">
                  <Form.Label>分行名稱與代碼</Form.Label>
                  <Form.Control
                    value={bankBranchNameAndCode}
                    onChange={(e) => setBankBranchNameAndCode(e.target.value)}
                    disabled={readOnly || saving}
                    required
                  />
                </Form.Group>
                <Form.Group>
                  <Form.Label>帳號</Form.Label>
                  <Form.Control
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value)}
                    disabled={readOnly || saving}
                    required
                  />
                </Form.Group>
              </div>
            ) : null}

            <div className="border rounded p-3 mb-3">
              <div className="fw-semibold mb-1">存摺封面照片（選填）</div>
              <p className="small text-muted mb-3">
                請上傳清楚的存摺封面照片（需看得見戶名與帳號），格式 JPG / PNG / WebP，大小 5MB 內。
                照片僅供中心核對匯款資料，不會公開顯示。
              </p>

              {passbookError ? <Alert variant="danger" className="py-2">{passbookError}</Alert> : null}

              {localPreviewUrl || savedPreviewUrl ? (
                <div className="mb-3">
                  <div className="small text-muted mb-1">
                    {localPreviewUrl ? '待上傳預覽' : '已上傳的存摺照片'}
                  </div>
                  <img
                    src={localPreviewUrl || savedPreviewUrl}
                    alt={localPreviewUrl ? '待上傳的存摺照片預覽' : '已上傳的存摺照片'}
                    className="img-fluid border rounded"
                    style={{ maxHeight: 280 }}
                  />
                </div>
              ) : hasPassbookImage ? (
                <div className="small text-muted mb-3">已上傳存摺照片（預覽載入中或暫時無法顯示）</div>
              ) : null}

              {!readOnly ? (
                <>
                  <Form.Group className="mb-2" controlId="passbook-image">
                    <Form.Label className="visually-hidden">選擇存摺照片</Form.Label>
                    <Form.Control
                      ref={passbookInputRef}
                      type="file"
                      accept={PASSBOOK_ACCEPT}
                      onChange={handlePassbookSelect}
                      disabled={saving || passbookBusy}
                    />
                  </Form.Group>
                  <div className="d-flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline-primary"
                      size="sm"
                      onClick={handlePassbookUpload}
                      disabled={!passbookFile || saving || passbookBusy}
                    >
                      {passbookBusy ? '處理中…' : (hasPassbookImage ? '上傳並覆蓋存摺照片' : '上傳存摺照片')}
                    </Button>
                    {passbookFile ? (
                      <Button
                        type="button"
                        variant="outline-secondary"
                        size="sm"
                        onClick={resetPassbookInput}
                        disabled={passbookBusy}
                      >
                        取消選擇
                      </Button>
                    ) : null}
                    {hasPassbookImage ? (
                      <Button
                        type="button"
                        variant="outline-danger"
                        size="sm"
                        onClick={handlePassbookDelete}
                        disabled={saving || passbookBusy}
                      >
                        刪除已上傳照片
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="small text-muted">
                  {hasPassbookImage ? '表單已上鎖，無法變更存摺照片。' : '表單已上鎖，無法上傳存摺照片。'}
                </div>
              )}
            </div>

            <div className="d-flex gap-2">
              <Button type="submit" variant="primary" disabled={readOnly || saving || !accountType}>
                {saving ? '送出中…' : (record.submittedAt ? '更新帳戶資料' : '送出帳戶資料')}
              </Button>
            </div>
          </Form>
        </>
      )}
    </div>
  );
}
