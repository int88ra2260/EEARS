export const REWARD_TYPE_LABEL = {
  bestep: '培力英檢獎勵',
  general: '一般英語文測驗獎勵',
  department_subsidy: '系所或系院補助',
};

export const STATUS_LABEL = {
  submitted: '已送出線上申請',
  received: '已收件',
  approved: '審查合格',
  rejected: '審查不合格',
  sent_to_cashier: '已送出納',
};

export const SKILL_LABEL = {
  listening_reading: '聽讀',
  speaking_writing: '說寫',
  all_four: '聽說讀寫',
};

export const IDENTITY_LABEL = {
  regular: '一般生',
  overseas: '僑生',
  foreign: '外籍生',
};

export const STATUS_OPTIONS = [
  { id: 'received', label: STATUS_LABEL.received },
  { id: 'approved', label: STATUS_LABEL.approved },
  { id: 'rejected', label: STATUS_LABEL.rejected },
  { id: 'sent_to_cashier', label: STATUS_LABEL.sent_to_cashier },
];
