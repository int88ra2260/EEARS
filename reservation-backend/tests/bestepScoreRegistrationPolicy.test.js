'use strict';

const {
  scoreStandsInForRegistration,
  inferExamTypeFromScoreRow,
  applyHistoricalScoreRegistration,
} = require('../utils/bestepScoreRegistrationPolicy');

describe('bestep score registration policy', () => {
  test('115-1 is the first semester that still requires a registration', () => {
    expect(scoreStandsInForRegistration('114-2')).toBe(true);
    expect(scoreStandsInForRegistration('115-1')).toBe(false);
    expect(scoreStandsInForRegistration('115-2')).toBe(false);
    expect(scoreStandsInForRegistration('all')).toBe(false);
  });

  test('infers the exam type from the skill sides that have a score', () => {
    expect(inferExamTypeFromScoreRow({
      listeningScore: 1, readingScore: null, speakingScore: null, writingScore: null,
    })).toBe('LR');
    expect(inferExamTypeFromScoreRow({
      listeningScore: null, readingScore: null, speakingScore: 0, writingLevel: 'B1',
    })).toBe('SW');
    expect(inferExamTypeFromScoreRow({
      listeningLevel: 'B1', speakingScore: 10,
    })).toBe('LRSW');
    expect(inferExamTypeFromScoreRow({})).toBeNull();
  });

  test('does not replace an existing success registration or cross the 115-1 line', () => {
    const rows = applyHistoricalScoreRegistration(
      [
        { studentId: 'keep', semester: '114-2', status: 'success', examType: 'SW' },
        { studentId: 'wait', semester: '114-2', status: 'pending', examType: 'NON' },
        { studentId: 'now', semester: '115-1', status: 'pending', examType: 'LR' },
      ],
      [
        { studentId: 'keep', semester: '114-2', listeningScore: 10, listeningLevel: 'B1' },
        { studentId: 'wait', semester: '114-2', readingScore: 8, readingLevel: 'A2' },
        { studentId: 'new', semester: '114-1', writingScore: 12, writingLevel: 'B1' },
        { studentId: 'ghost', semester: '115-1', listeningScore: 20, listeningLevel: 'B2' },
      ],
    );

    expect(rows).toEqual(expect.arrayContaining([
      { studentId: 'keep', semester: '114-2', status: 'success', examType: 'SW' },
      { studentId: 'WAIT', semester: '114-2', status: 'success', examType: 'LR', scoreBackedRegistration: true },
      { studentId: 'NEW', semester: '114-1', status: 'success', examType: 'SW', scoreBackedRegistration: true },
      { studentId: 'now', semester: '115-1', status: 'pending', examType: 'LR' },
    ]));
    expect(rows.some((row) => row.studentId === 'wait' || row.studentId === 'ghost')).toBe(false);
  });
});
