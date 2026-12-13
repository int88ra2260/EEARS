'use strict';

const { ingestMember, SurveyError } = require('../services/proficiencySurvey/surveyService');

describe('proficiency survey ingest access', () => {
  it('rejects a department reviewer before any score is written', async () => {
    await expect(ingestMember(
      { manage: false, review: true, user: { username: 'surveytest' } },
      2,
      1,
    )).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    await expect(ingestMember(
      { manage: false, review: true, user: { username: 'surveytest' } },
      2,
      1,
    )).rejects.toBeInstanceOf(SurveyError);
  });
});
