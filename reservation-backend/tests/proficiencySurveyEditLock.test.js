'use strict';

const {
  isCenterConfirmed,
  isStudentLockedStatus,
  revisionMatches,
} = require('../services/proficiencySurvey/surveyService');

describe('proficiency survey student edit lock', () => {
  it('lets a submitted record stay editable until the department confirms', () => {
    expect(isStudentLockedStatus('not_submitted')).toBe(false);
    expect(isStudentLockedStatus('pending_review')).toBe(false);
    expect(isStudentLockedStatus('returned')).toBe(false);
  });

  it('locks the student after department confirmation', () => {
    expect(isStudentLockedStatus('dept_confirmed')).toBe(true);
    expect(isStudentLockedStatus('confirmed_score')).toBe(true);
    expect(isStudentLockedStatus('confirmed_none')).toBe(true);
    expect(isStudentLockedStatus('ingest_failed')).toBe(true);
  });

  it('rejects a write that does not match the revision the reader loaded', () => {
    expect(revisionMatches(3, 3)).toBe(true);
    expect(revisionMatches(3, '3')).toBe(true);
    expect(revisionMatches(4, 3)).toBe(false);
    expect(revisionMatches(3, undefined)).toBe(false);
    expect(revisionMatches(3, '')).toBe(false);
  });
});

describe('proficiency survey center confirm flag', () => {
  it('marks a confirmed record that the center approved first', () => {
    expect(isCenterConfirmed({ status: 'dept_confirmed', confirmedByCenter: true })).toBe(true);
    expect(isCenterConfirmed({ status: 'confirmed_none', confirmedByCenter: true })).toBe(true);
    expect(isCenterConfirmed({ status: 'confirmed_score', confirmedByCenter: true })).toBe(true);
  });

  it('does not mark a department confirmation or a returned record', () => {
    expect(isCenterConfirmed({ status: 'dept_confirmed', confirmedByCenter: false })).toBe(false);
    expect(isCenterConfirmed({ status: 'returned', confirmedByCenter: true })).toBe(false);
    expect(isCenterConfirmed({ status: 'pending_review', confirmedByCenter: true })).toBe(false);
  });
});
