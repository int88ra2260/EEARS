/** 與後端 learningAnalyticsFilterUtils QUERY_PARAM_KEYS 對齊（LA 群體分析篩選） */
export const FILTER_PARAM_KEYS = [
  'semester',
  'academic_year',
  'snapshot_version',
  'student_id',
  'cohort',
  'college',
  'department',
  'baseline_level',
  'exposure_level',
  'has_valid_exam',
  'retest_flag',
  'is_b2plus',
  'instrument',
  'skill',
  'evidence_quality',
  'matching_caliper',
];

export const DEFAULT_LA_FILTERS = Object.freeze({
  semester: '',
  academic_year: '',
  student_id: '',
  cohort: '',
  department: '',
  college: '',
  snapshot_version: '',
  baseline_level: '',
  exposure_level: '',
  has_valid_exam: '',
  retest_flag: '',
  is_b2plus: '',
  instrument: '',
  skill: '',
  evidence_quality: '',
  matching_caliper: '',
});

export const FILTER_LABELS = Object.freeze({
  semester: '學期',
  academic_year: '學年度',
  snapshot_version: '資料版本',
  student_id: '學號',
  cohort: '入學年度',
  college: '學院',
  department: '系所',
  baseline_level: '起始英語能力',
  exposure_level: '英語資源參與量',
  has_valid_exam: '有有效英檢',
  retest_flag: '曾重測英檢',
  is_b2plus: 'B2+ 達標',
  instrument: '英檢工具',
  skill: '技能',
  evidence_quality: '資料完整度',
  matching_caliper: '對照要多接近',
});

/** 篩選欄位說明（以標籤旁驚嘆號提示顯示） */
export const FILTER_FIELD_HINTS = Object.freeze({
  semester: '成效概況：決定「學期在學名冊」母體（各入學年度尚無英檢／B1／B1+ 與 KPI 認證）。其他圖表仍多依分析快照。原始資料匯出頁：會依「入學學期 enrollment_term」過濾學生。',
  academic_year: '匯出／預覽用：符合「入學年度（級）=該年」或「入學學期以該年開頭（如 114-1）」的學生。例：選 114 會含 114 級與入學學期 114-*。',
  snapshot_version: '分析摘要的資料版本。請優先選最新「全域分析」；課程匯入／手動部分重建人數可能偏少或重複。',
  student_id: '精確學號（不分大小寫）。填寫後只匯出／預覽該生。',
  cohort: '可複選。未勾選表示全部入學年度。選項來自分析資料中的入學年度（級）。',
  college: '選項來自分析資料中的學院，以及分析設定中手動新增的項目。',
  department: '選項來自分析資料中的系所，以及分析設定中手動新增的項目。',
  baseline_level: '只比對已另行記載的 CEFR。學測級分與起始分級不會換算成 CEFR。',
  exposure_level: '依考前累積的英語課程與活動參與時數分級。',
  has_valid_exam: '是否有納入分析的有效英檢成績。',
  retest_flag: '是否曾有前後測可計算成長的英檢紀錄。',
  is_b2plus: '是否已達 B2 以上認證（依分析快照計算，非單一學期名冊）。',
  instrument: '篩選特定英檢工具之成績紀錄。學測英文是入學起始分級，不是英檢前測，因此不列在這裡。',
  skill: '篩選特定技能維度（聽說讀寫等）之成長或成績。',
  evidence_quality: '依學生資料完整度（基線、英檢筆數等）篩選。',
  matching_caliper: '數字愈小，對照學生的背景要愈接近。多半可留空用預設。',
});

/** 標準 LA 頁（非細項分析）篩選列說明 */
export const LA_FILTER_INTRO_COHORT = '學期大多只影響認證等「學期名冊」區塊；其餘圖表依資料版本與學生條件篩選分析快照。';

/** 系所比較：篩選改的是學生，分組只切表格 */
export const LA_FILTER_INTRO_COHORTS = '這些條件篩的是學期在學名冊。英檢有沒有成績與 B2 對齊選定的分析快照。下方的比較維度只決定表格怎麼分組。';

/** 技能成長：看的是可算前後測的快照學生 */
export const LA_FILTER_INTRO_SKILLS = '這些條件篩的是分析快照裡、可以拿來算技能成長的學生。';

/** 資源覆蓋：看各類型的參與與可觀察樣本 */
export const LA_FILTER_INTRO_RESOURCES = '這些條件篩的是分析快照裡的學生。資源覆蓋 API 不依學期切分，所以這裡沒有學期篩選。';

/** 原始資料匯出頁：篩選會真正縮小匯出範圍 */
export const LA_FILTER_INTRO_RAW_EXPORT = '此頁篩選會套用到預覽與匯出。若只要某學年度學生，請用「學年度」或「入學年度（級）」；「入學學期」對應 enrollment_term（如 114-2）。資料版本請選「建議｜全域分析」。';

/** 日常總覽頁：資料版本、學期（在學名冊母體）、入學年度。系所由圖表點選帶入。 */
export const OVERVIEW_FILTER_KEYS = [
  'snapshot_version',
  'semester',
  'cohort',
];

/** 群體比較頁：以學生群體切片為主，不顯示研究模型參數 */
export const COHORT_COMPARISON_FILTER_KEYS = [
  'snapshot_version',
  'cohort',
  'college',
  'department',
  'has_valid_exam',
  'is_b2plus',
];

/** 技能成長頁：聚焦可計算技能成長的樣本與工具 */
export const SKILL_GROWTH_FILTER_KEYS = [
  'snapshot_version',
  'cohort',
  'college',
  'department',
  'retest_flag',
  'instrument',
  'skill',
];

/** 資源覆蓋頁：看資源是否有足夠可觀察樣本，不做研究型配對調參 */
export const RESOURCE_COVERAGE_FILTER_KEYS = [
  'snapshot_version',
  'cohort',
  'college',
  'department',
];

/** 原始資料頁顯示的篩選鍵（匯出導向，非圖表共用語意） */
export const RAW_EXPORT_FILTER_KEYS = [
  'snapshot_version',
  'academic_year',
  'semester',
  'cohort',
  'college',
  'department',
  'student_id',
  'has_valid_exam',
  'is_b2plus',
  'instrument',
  'skill',
];

/** 使用者可讀的指標說明 */
export const LA_TERM_HELP = Object.freeze({
  gse: '能力分數：把不同英檢換成同一把尺，才能比進步。不是官方認證分數。',
  adjustedGrowth: '校正後進步：扣掉起始程度差異後的探索性估計，較適合作群體比較。不是因果證明。',
  modelRun: '分析紀錄：把目前篩選下的結果存下來，方便之後對照。',
});

export const EXPOSURE_LEVEL_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'none', label: '無（考前未參與課程／活動）' },
  { value: 'low', label: '低（少於 10 小時）' },
  { value: 'medium', label: '中（10–30 小時）' },
  { value: 'high', label: '高（超過 30 小時）' },
];

export const BASELINE_LEVEL_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'A1', label: 'A1（初級）' },
  { value: 'A2', label: 'A2' },
  { value: 'B1', label: 'B1' },
  { value: 'B2', label: 'B2' },
  { value: 'C1', label: 'C1' },
  { value: 'C2', label: 'C2' },
  { value: 'BELOW_A1', label: '低於 A1' },
];

export const INSTRUMENT_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'BESTEP', label: 'BESTEP' },
  { value: 'TOEIC', label: 'TOEIC' },
  { value: 'IELTS', label: 'IELTS' },
  { value: 'TOEFL', label: 'TOEFL' },
  { value: 'GEPT', label: 'GEPT' },
];

export const SKILL_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'listening', label: '聽力' },
  { value: 'reading', label: '閱讀' },
  { value: 'speaking', label: '口說' },
  { value: 'writing', label: '寫作' },
  { value: 'interaction', label: '互動' },
  { value: 'mediation', label: '調整' },
  { value: 'overall', label: '整體' },
];

export const EVIDENCE_QUALITY_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'high', label: '高（資料完整）' },
  { value: 'medium', label: '中' },
  { value: 'medium_low', label: '中低' },
  { value: 'low', label: '低（資料較少）' },
];

export const TRI_STATE_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'true', label: '是' },
  { value: 'false', label: '否' },
];

export function parseFiltersFromSearchParams(searchParams) {
  const parsed = { ...DEFAULT_LA_FILTERS };
  FILTER_PARAM_KEYS.forEach((key) => {
    const value = searchParams.get(key);
    if (value != null && value !== '') parsed[key] = value;
  });
  return parsed;
}

export function filtersToApiParams(filters = {}) {
  const params = {};
  FILTER_PARAM_KEYS.forEach((key) => {
    const value = filters[key];
    if (value !== undefined && value !== null && value !== '') {
      params[key] = value;
    }
  });
  return params;
}

export function buildDefaultFilters({ semester = '', snapshotVersion = '' } = {}) {
  return {
    ...DEFAULT_LA_FILTERS,
    semester,
    snapshot_version: snapshotVersion,
  };
}

/** 只保留指定鍵；其餘回到預設空值（用於細項分析等縮小篩選範圍的頁面） */
export function pickFilterKeys(filters = {}, keys = FILTER_PARAM_KEYS) {
  const keySet = new Set(keys);
  const next = { ...DEFAULT_LA_FILTERS };
  FILTER_PARAM_KEYS.forEach((key) => {
    if (!keySet.has(key)) return;
    const value = filters[key];
    if (value !== undefined && value !== null && value !== '') {
      next[key] = value;
    }
  });
  return next;
}

export function countActiveFilters(filters = {}, { keys = null, includeSnapshot = false } = {}) {
  const list = keys?.length ? keys : FILTER_PARAM_KEYS;
  return list.filter((key) => {
    if (key === 'snapshot_version' && !includeSnapshot) return false;
    const value = filters[key];
    return value !== undefined && value !== null && value !== '';
  }).length;
}

/** 子頁只帶走總覽的資料版本與入學年度。 */
export function scopeSearchPath(path, search = '') {
  const raw = String(search || '');
  const current = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw);
  const next = new URLSearchParams();
  const snapshot = current.get('snapshot_version');
  const cohort = current.get('cohort');
  if (snapshot) next.set('snapshot_version', snapshot);
  if (cohort) next.set('cohort', cohort);
  const qs = next.toString();
  return qs ? `${path}?${qs}` : path;
}
