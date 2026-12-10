'use strict';

/** 規格書系所對照。代碼仍標待確認的系所用 TBD- 前綴，中心可再改。 */
const DEPARTMENT_SEED = [
  { code: 'B101', name: '中國文學系', contactName: '張力臻', email: 'chnzaa@mail.nsysu.edu.tw', codePending: false },
  { code: 'B102', name: '外國語文學系', contactName: '孫翔惠', email: 'shiang_hui@mail.nsysu.edu.tw', codePending: false },
  { code: 'B103', name: '音樂學系', contactName: '', email: 'musi@mail.nsysu.edu.tw', codePending: false },
  { code: 'B106', name: '劇場藝術學系', contactName: '', email: 'ta@mail.nsysu.edu.tw', codePending: false },
  { code: 'B201', name: '生物科學系', contactName: '王詩涵', email: 'poetry@mail.nsysu.edu.tw', codePending: false },
  { code: 'B202', name: '化學系', contactName: '', email: 'ccw0123@g-mail.nsysu.edu.tw', codePending: false },
  { code: 'B203', name: '物理學系', contactName: '邱淳琪', email: 'silvia@g-mail.nsysu.edu.tw', codePending: false },
  { code: 'B204', name: '應用數學系', contactName: '', email: 'cjt0729@math.nsysu.edu.tw', codePending: false },
  { code: 'B301', name: '電機工程學系', contactName: '陳宜雯', email: 'ywchen@mail.ee.nsysu.edu.tw', codePending: false },
  { code: 'B302', name: '機械與機電工程學系', contactName: '陳可欣', email: 'khchen@mail.nsysu.edu.tw', codePending: false },
  { code: 'B304', name: '資訊工程學系', contactName: '', email: 'dryang@cse.nsysu.edu.tw', codePending: false },
  { code: 'B309', name: '光電工程學系', contactName: '', email: 'mlsun@mail.nsysu.edu.tw', codePending: false },
  { code: 'B310', name: '材料與光電科學學系', contactName: '', email: 'sfyen@mail.nsysu.edu.tw', codePending: false },
  { code: 'B401', name: '企業管理學系', contactName: '', email: 'jodie@mail.nsysu.edu.tw', codePending: false },
  { code: 'B402', name: '資訊管理學系', contactName: '蘇俊夫', email: 'tomsu@mis.nsysu.edu.tw', codePending: false },
  { code: 'B403', name: '財務管理學系', contactName: '', email: 'yingchen@cm.nsysu.edu.tw', codePending: false },
  { code: 'B461', name: '國際經營管理全英語學士學位學程（IBBA）', contactName: '', email: 'ibba@cm.nsysu.edu.tw', codePending: false },
  { code: 'B502', name: '海洋生物科技暨資源學系', contactName: '吳玨瑩', email: 'yinyinwutaiwan@mail.nsysu.edu.tw', codePending: false },
  { code: 'B504', name: '海洋環境及工程學系', contactName: '程南豪', email: 'nanhaochen72@mail.nsysu.edu.tw', codePending: false },
  { code: 'B509', name: '海洋科學系', contactName: '', email: 'mrseaa@mail.nsysu.edu.tw', codePending: false },
  { code: 'B606', name: '政治經濟學系', contactName: '', email: 'poleco@mail.nsysu.edu.tw', codePending: false },
  { code: 'B609', name: '社會學系', contactName: '', email: 'denise750829@mail.nsysu.edu.tw', codePending: false },
  { code: 'B761', name: '人文暨科技跨領域學系', contactName: '陳艾妮', email: 'enni01@mail.nsysu.edu.tw', codePending: false },
  { code: 'TBD-BIOMED', name: '生物醫學科技學系', contactName: '陳慧心', email: 'huihsin@mail.nsysu.edu.tw', codePending: true },
  { code: 'TBD-NURSING', name: '護理學系', contactName: '陳泱儒', email: 'nursing@mail.nsysu.edu.tw', codePending: true },
];

module.exports = { DEPARTMENT_SEED };
