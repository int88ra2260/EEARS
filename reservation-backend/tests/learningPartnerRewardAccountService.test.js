const os = require('os');
const fsNode = require('fs');
const pathNode = require('path');

const passbookTmpDir = fsNode.mkdtempSync(pathNode.join(os.tmpdir(), 'lp-passbook-'));
process.env.LP_REWARD_PASSBOOK_DIR = passbookTmpDir;

jest.mock('../utils/emailQueue', () => ({
  enqueue: jest.fn(async () => 'job-1'),
}));

const mockRankingFindAll = jest.fn();
const mockAccountFindOrCreate = jest.fn();
const mockAccountFindAll = jest.fn();
const mockAccountFindOne = jest.fn();
const mockGetTeamRanking = jest.fn();

jest.mock('../models', () => ({
  BestepTeamRanking: { findAll: (...args) => mockRankingFindAll(...args) },
  LearningPartnerTeam: {},
  LearningPartnerTeamMember: {},
  LearningPartnerRewardAccount: {
    findOrCreate: (...args) => mockAccountFindOrCreate(...args),
    findAll: (...args) => mockAccountFindAll(...args),
    findOne: (...args) => mockAccountFindOne(...args),
  },
}));

jest.mock('../services/bestepRankingService', () => ({
  getTeamRanking: (...args) => mockGetTeamRanking(...args),
  INDIVIDUAL_SPECIAL_REWARD: 5000,
}));

const emailQueue = require('../utils/emailQueue');
const {
  parseDeadlineEndOfDay,
  formatDeadlineDisplay,
  isPastDeadline,
  fillStatusOf,
  notifyRankAwardWinners,
  submitMyRewardAccount,
  uploadMyPassbookImage,
  deleteMyPassbookImage,
  getMyPassbookImage,
  detectImageMime,
  ACCOUNT_TYPES,
  AWARD_TYPES,
} = require('../services/learningPartnerRewardAccountService');

function makeRow(overrides = {}) {
  return {
    id: 1,
    email: 'a@example.com',
    studentName: '甲',
    studentId: 'S001',
    teamId: 7,
    teamName: 'A隊',
    awardType: AWARD_TYPES.RANK,
    rank: 2,
    rewardAmount: 4000,
    deadlineAt: null,
    update: jest.fn(async function update(patch) {
      Object.assign(this, patch);
    }),
    toJSON() { return { ...this }; },
    ...overrides,
  };
}

describe('learningPartnerRewardAccountService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetTeamRanking.mockResolvedValue({
      teams: [],
      individualAward: { winners: [], rewardAmount: 5000 },
    });
  });

  test('parseDeadlineEndOfDay rejects bad format', () => {
    expect(() => parseDeadlineEndOfDay('04/15')).toThrow(/YYYY-MM-DD/);
  });

  test('formatDeadlineDisplay and fillStatusOf', () => {
    const deadlineAt = parseDeadlineEndOfDay('2026-04-15');
    expect(formatDeadlineDisplay(deadlineAt)).toBe('4月15日');
    expect(fillStatusOf({ submittedAt: new Date(), deadlineAt })).toBe('submitted');
    expect(fillStatusOf({
      submittedAt: null,
      deadlineAt: parseDeadlineEndOfDay('2020-01-01'),
    })).toBe('locked');
    expect(isPastDeadline(parseDeadlineEndOfDay('2099-12-31'), new Date('2026-01-01'))).toBe(false);
  });

  test('notifyRankAwardWinners creates rank records and enqueues mail', async () => {
    mockRankingFindAll.mockResolvedValue([
      {
        teamId: 7,
        rank: 2,
        rewardAmount: 4000,
        team: {
          teamName: 'A隊',
          members: [
            { studentId: 'S001', name: '甲', email: 'a@example.com', activeFlag: 1, approvalStatus: 'approved' },
            { studentId: 'S002', name: '乙', email: '', activeFlag: 1, approvalStatus: 'approved' },
          ],
        },
      },
    ]);

    const rowA = makeRow({ id: 1 });
    const rowB = makeRow({
      id: 2,
      email: null,
      studentName: '乙',
      studentId: 'S002',
    });

    mockAccountFindOrCreate
      .mockResolvedValueOnce([rowA, true])
      .mockResolvedValueOnce([rowB, true]);

    const result = await notifyRankAwardWinners({
      semester: '114-2',
      deadlineDate: '2026-04-15',
      requestId: 'req-1',
    });

    expect(result.recipientCount).toBe(2);
    expect(result.rankRecipientCount).toBe(2);
    expect(result.individualRecipientCount).toBe(0);
    expect(result.queued).toBe(1);
    expect(result.skippedNoEmail).toBe(1);
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(emailQueue.enqueue.mock.calls[0][0]).toBe('learningPartnerRewardAccountNotice');
    expect(emailQueue.enqueue.mock.calls[0][1].rank).toBe(2);
    expect(emailQueue.enqueue.mock.calls[0][1].deadlineDisplay).toBe('4月15日');
    expect(emailQueue.enqueue.mock.calls[0][1].formLink).toContain('id=1');
    expect(mockAccountFindOrCreate.mock.calls[0][0].where).toEqual({
      semester: '114-2',
      studentId: 'S001',
      awardType: AWARD_TYPES.RANK,
    });
  });

  test('notify creates separate rows and emails when same student wins both awards', async () => {
    mockRankingFindAll.mockResolvedValue([
      {
        teamId: 7,
        rank: 1,
        rewardAmount: 5000,
        team: {
          teamName: 'A隊',
          members: [
            { studentId: 'S001', name: '甲', email: 'a@example.com', activeFlag: 1, approvalStatus: 'approved' },
          ],
        },
      },
    ]);
    mockGetTeamRanking.mockResolvedValue({
      teams: [{
        teamId: 7,
        teamName: 'A隊',
        members: [
          { studentId: 'S001', name: '甲', email: 'a@example.com' },
        ],
      }],
      individualAward: {
        winners: [{ studentId: 'S001', name: '甲', email: 'a@example.com' }],
        rewardAmount: 5000,
      },
    });

    const rankRow = makeRow({ id: 11, rank: 1, rewardAmount: 5000, awardType: AWARD_TYPES.RANK });
    const specialRow = makeRow({
      id: 12,
      rank: null,
      rewardAmount: 5000,
      awardType: AWARD_TYPES.INDIVIDUAL_SPECIAL,
    });

    mockAccountFindOrCreate
      .mockResolvedValueOnce([rankRow, true])
      .mockResolvedValueOnce([specialRow, true]);

    const result = await notifyRankAwardWinners({
      semester: '114-2',
      deadlineDate: '2026-04-15',
    });

    expect(result.recipientCount).toBe(2);
    expect(result.rankRecipientCount).toBe(1);
    expect(result.individualRecipientCount).toBe(1);
    expect(result.queued).toBe(2);
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(2);
    expect(emailQueue.enqueue.mock.calls.map((c) => c[0])).toEqual([
      'learningPartnerRewardAccountNotice',
      'learningPartnerIndividualRewardAccountNotice',
    ]);
    expect(mockAccountFindOrCreate.mock.calls[1][0].where).toEqual({
      semester: '114-2',
      studentId: 'S001',
      awardType: AWARD_TYPES.INDIVIDUAL_SPECIAL,
    });
    expect(emailQueue.enqueue.mock.calls[1][1].formLink).toContain('id=12');
  });

  test('submitMyRewardAccount locks after deadline', async () => {
    mockAccountFindOne.mockResolvedValue({
      id: 9,
      studentId: 'S001',
      deadlineAt: parseDeadlineEndOfDay('2020-01-01'),
      submittedAt: null,
      update: jest.fn(),
    });

    await expect(submitMyRewardAccount({
      studentId: 'S001',
      id: 9,
      payload: {
        householdAddress: '高雄市',
        accountType: ACCOUNT_TYPES.POST_OFFICE,
        postOfficeCode: '0001234',
        postAccountNumber: '123456789012',
      },
    })).rejects.toMatchObject({ code: 'LP_REWARD_LOCKED', status: 409 });
  });

  test('submitMyRewardAccount accepts post office payload', async () => {
    const row = makeRow({
      id: 9,
      semester: '114-2',
      rank: 1,
      rewardAmount: 5000,
      deadlineAt: parseDeadlineEndOfDay('2099-12-31'),
      notifiedAt: new Date(),
      submittedAt: null,
    });
    mockAccountFindOne.mockResolvedValue(row);

    const result = await submitMyRewardAccount({
      studentId: 'S001',
      id: 9,
      payload: {
        householdAddress: '高雄市鼓山區',
        accountType: ACCOUNT_TYPES.POST_OFFICE,
        postOfficeCode: '0001234',
        postAccountNumber: '123456789012',
      },
    });

    expect(row.update).toHaveBeenCalled();
    expect(result.accountType).toBe('post_office');
    expect(result.status).toBe('submitted');
    expect(result.postOfficeCode).toBe('0001234');
  });

  describe('passbook image', () => {
    const pngBuffer = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(32, 1),
    ]);

    afterAll(() => {
      fsNode.rmSync(passbookTmpDir, { recursive: true, force: true });
    });

    test('detectImageMime checks magic bytes, not client mimetype', () => {
      expect(detectImageMime(pngBuffer)).toBe('image/png');
      expect(detectImageMime(Buffer.from('<html>not an image at all</html>'))).toBeNull();
    });

    test('upload rejects content that is not an image', async () => {
      mockAccountFindOne.mockResolvedValue(makeRow({
        id: 9,
        deadlineAt: parseDeadlineEndOfDay('2099-12-31'),
      }));
      await expect(uploadMyPassbookImage({
        studentId: 'S001',
        id: 9,
        file: { buffer: Buffer.from('<script>alert(1)</script>'), mimetype: 'image/png' },
      })).rejects.toMatchObject({ code: 'LP_REWARD_PASSBOOK_INVALID', status: 400 });
    });

    test('upload is locked after deadline', async () => {
      mockAccountFindOne.mockResolvedValue(makeRow({
        id: 9,
        deadlineAt: parseDeadlineEndOfDay('2020-01-01'),
      }));
      await expect(uploadMyPassbookImage({
        studentId: 'S001',
        id: 9,
        file: { buffer: pngBuffer, mimetype: 'image/png' },
      })).rejects.toMatchObject({ code: 'LP_REWARD_LOCKED', status: 409 });
    });

    test('upload only queries the session student and never leaks the stored path', async () => {
      const row = makeRow({
        id: 9,
        deadlineAt: parseDeadlineEndOfDay('2099-12-31'),
      });
      mockAccountFindOne.mockResolvedValue(row);

      const result = await uploadMyPassbookImage({
        studentId: 'S001',
        id: 9,
        file: { buffer: pngBuffer, mimetype: 'image/png' },
      });

      expect(mockAccountFindOne.mock.calls[0][0].where).toEqual({ id: 9, studentId: 'S001' });
      expect(result.hasPassbookImage).toBe(true);
      expect(result.passbookImageFile).toBeUndefined();
      expect(row.passbookImageFile).toMatch(/^[a-f0-9-]{36}\.png$/);
      expect(fsNode.readdirSync(passbookTmpDir)).toEqual([row.passbookImageFile]);

      const image = await getMyPassbookImage({ studentId: 'S001', id: 9 });
      expect(image.mime).toBe('image/png');
      expect(pathNode.dirname(image.filePath)).toBe(passbookTmpDir);

      await deleteMyPassbookImage({ studentId: 'S001', id: 9 });
      expect(row.passbookImageFile).toBeNull();
      expect(fsNode.readdirSync(passbookTmpDir)).toEqual([]);
    });

    test('getMyPassbookImage returns 404 when none uploaded', async () => {
      mockAccountFindOne.mockResolvedValue(makeRow({ id: 9 }));
      await expect(getMyPassbookImage({ studentId: 'S001', id: 9 }))
        .rejects.toMatchObject({ code: 'LP_REWARD_PASSBOOK_NOT_FOUND', status: 404 });
    });
  });
});
