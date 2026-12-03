jest.mock('../utils/emailQueue', () => ({
  enqueue: jest.fn(async () => 'job-1'),
}));

const mockRankingFindAll = jest.fn();
const mockAccountFindOrCreate = jest.fn();
const mockAccountFindAll = jest.fn();
const mockAccountFindOne = jest.fn();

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

const emailQueue = require('../utils/emailQueue');
const {
  parseDeadlineEndOfDay,
  formatDeadlineDisplay,
  isPastDeadline,
  fillStatusOf,
  notifyRankAwardWinners,
  submitMyRewardAccount,
  ACCOUNT_TYPES,
} = require('../services/learningPartnerRewardAccountService');

describe('learningPartnerRewardAccountService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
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

  test('notifyRankAwardWinners creates records and enqueues mail', async () => {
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

    const rowA = {
      id: 1,
      email: 'a@example.com',
      studentName: '甲',
      studentId: 'S001',
      teamId: 7,
      teamName: 'A隊',
      rank: 2,
      rewardAmount: 4000,
      deadlineAt: null,
      update: jest.fn(async function update(patch) {
        Object.assign(this, patch);
      }),
      toJSON() { return { ...this }; },
    };
    const rowB = {
      id: 2,
      email: null,
      studentName: '乙',
      studentId: 'S002',
      teamId: 7,
      teamName: 'A隊',
      rank: 2,
      rewardAmount: 4000,
      deadlineAt: null,
      update: jest.fn(async function update(patch) {
        Object.assign(this, patch);
      }),
      toJSON() { return { ...this }; },
    };

    mockAccountFindOrCreate
      .mockResolvedValueOnce([rowA, true])
      .mockResolvedValueOnce([rowB, true]);

    const result = await notifyRankAwardWinners({
      semester: '114-2',
      deadlineDate: '2026-04-15',
      requestId: 'req-1',
    });

    expect(result.recipientCount).toBe(2);
    expect(result.queued).toBe(1);
    expect(result.skippedNoEmail).toBe(1);
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(emailQueue.enqueue.mock.calls[0][0]).toBe('learningPartnerRewardAccountNotice');
    expect(emailQueue.enqueue.mock.calls[0][1].rank).toBe(2);
    expect(emailQueue.enqueue.mock.calls[0][1].deadlineDisplay).toBe('4月15日');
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
    const row = {
      id: 9,
      studentId: 'S001',
      semester: '114-2',
      studentName: '甲',
      teamId: 7,
      teamName: 'A隊',
      rank: 1,
      rewardAmount: 5000,
      deadlineAt: parseDeadlineEndOfDay('2099-12-31'),
      notifiedAt: new Date(),
      submittedAt: null,
      update: jest.fn(async function update(patch) {
        Object.assign(this, patch);
      }),
      toJSON() { return { ...this }; },
    };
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
});
