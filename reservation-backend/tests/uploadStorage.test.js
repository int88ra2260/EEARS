'use strict';

const {
  ensureUploadDirSafely,
  isUploadStorageError,
  sendUploadStorageError,
} = require('../utils/uploadStorage');

function epermError() {
  const err = new Error("EPERM: operation not permitted, mkdir 'D:\\EEARS\\reservation-backend\\private\\x'");
  err.code = 'EPERM';
  err.path = 'D:\\EEARS\\reservation-backend\\private\\x';
  return err;
}

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

describe('uploadStorage', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not throw when the upload directory cannot be created', () => {
    const ensure = jest.fn(() => { throw epermError(); });
    expect(ensureUploadDirSafely(ensure, 'test')).toBe(false);
    expect(ensure).toHaveBeenCalledTimes(1);
  });

  it('reports success when the directory is ready', () => {
    expect(ensureUploadDirSafely(() => {}, 'test')).toBe(true);
  });

  it('treats file-system permission errors as storage errors, not user errors', () => {
    expect(isUploadStorageError(epermError())).toBe(true);
    expect(isUploadStorageError({ code: 'EACCES' })).toBe(true);
    expect(isUploadStorageError({ code: 'LIMIT_FILE_SIZE' })).toBe(false);
    expect(isUploadStorageError(new Error('請上傳 PDF、JPG 或 PNG'))).toBe(false);
    expect(isUploadStorageError(null)).toBe(false);
  });

  it('answers 503 without leaking the server path', () => {
    const res = fakeRes();
    sendUploadStorageError(res, 'test', epermError());
    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe('UPLOAD_STORAGE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toMatch(/EEARS|EPERM|private/);
  });
});

describe('upload routers load when the upload directory is not writable', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('proficiency survey router', () => {
    jest.doMock('../services/proficiencySurvey/surveyService', () => ({
      SurveyError: class SurveyError extends Error {},
      ensureUploadDir: jest.fn(() => { throw epermError(); }),
      storedFileName: jest.fn(() => null),
      ALLOWED_EXT: new Set(['.pdf']),
      ALLOWED_MIME: new Set(['application/pdf']),
      MAX_FILES: 3,
      UPLOAD_DIR: 'private/proficiency-surveys',
    }));
    expect(() => require('../routes/proficiencySurveyRouter')).not.toThrow();
  });

  it('english test reward router', () => {
    jest.doMock('../services/englishTestReward/rewardService', () => ({
      isStudentPortalVisible: jest.fn(() => false),
      ensureUploadDir: jest.fn(() => { throw epermError(); }),
      storedFileName: jest.fn(() => 'stored.pdf'),
      unlinkStored: jest.fn(),
      UPLOAD_DIR: 'private/english-test-rewards',
      ALLOWED_EXT: new Set(['.pdf']),
    }));
    expect(() => require('../routes/englishTestRewardRouter')).not.toThrow();
  });
});
