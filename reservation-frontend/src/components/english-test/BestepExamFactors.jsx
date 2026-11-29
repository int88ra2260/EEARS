import React, { useState } from 'react';

const SKILLS = [
  { key: 'listening', label: '聽力' },
  { key: 'reading', label: '閱讀' },
  { key: 'speaking', label: '口說' },
  { key: 'writing', label: '寫作' },
];

function formatPeople(value) {
  const count = Number(value);
  if (!Number.isFinite(count)) return '未提供';
  return count.toLocaleString('zh-Hant');
}

function formatMean(group) {
  if (!group || group.count === 0) return '—';
  if (group.suppressed || group.meanScore == null) return '人數不足';
  return Number(group.meanScore).toFixed(1);
}

function formatRatio(count, total, suppressed) {
  if (!total) return '—';
  if (suppressed || count == null) return '人數不足';
  const percent = ((count / total) * 100).toFixed(1);
  return `${formatPeople(count)}／${formatPeople(total)} 人（${percent}%）`;
}

function coverageText(factor) {
  if (factor.label === '先前同科成績') {
    return `有更早同科成績 ${formatPeople(factor.labeledCount)} 人，沒有更早成績 ${formatPeople(factor.unlabeledCount)} 人。`;
  }
  if (factor.label === '當學期修課') return '';
  return `對得到的 ${formatPeople(factor.labeledCount)} 人，未提供 ${formatPeople(factor.unlabeledCount)} 人。`;
}

function FactorTable({ factor, scoreMax }) {
  if (factor.status === 'no_import') {
    return (
      <section className="et-analytics-panel" aria-labelledby={`factor-${factor.label}`}>
        <h3 id={`factor-${factor.label}`}>{factor.label}</h3>
        <p>{factor.note}</p>
      </section>
    );
  }
  const coverage = coverageText(factor);
  return (
    <section className="et-analytics-panel" aria-labelledby={`factor-${factor.label}`}>
      <div className="et-analytics-panel-head">
        <div>
          <h3 id={`factor-${factor.label}`}>{factor.label}</h3>
          <p>{factor.note}{coverage ? ` ${coverage}` : ''}</p>
        </div>
      </div>
      {factor.groups.length === 0 ? (
        <p className="et-analytics-status" role="status">這一科沒有可分組的作答。</p>
      ) : (
        <div className="et-analytics-table-wrap">
          <table className="table table-sm et-analytics-table et-analytics-factor-table">
            <caption className="et-analytics-caption">平均原始分的滿分是 {scoreMax}。未滿 5 人只顯示人數。</caption>
            <thead>
              <tr>
                <th scope="col">分組</th>
                <th scope="col">人數</th>
                <th scope="col">平均原始分</th>
                <th scope="col">達 B2 以上</th>
              </tr>
            </thead>
            <tbody>
              {factor.groups.map((group) => (
                <tr key={group.key || group.label}>
                  <th scope="row">{group.label}</th>
                  <td>{formatPeople(group.count)}</td>
                  <td>{formatMean(group)}</td>
                  <td>{formatRatio(group.b2OrAboveCount, group.count, group.suppressed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function BestepExamFactors({ examFactors = null }) {
  const [skillKey, setSkillKey] = useState('listening');
  if (!examFactors) {
    return <p className="et-analytics-status" role="status">考試特徵尚未由這次查詢提供。</p>;
  }
  if (examFactors.status === 'needs_single_semester') {
    return <p className="et-analytics-status" role="status">考試特徵是單一次考試。請改選單一學期。</p>;
  }
  if (examFactors.status === 'no_import') {
    return <p className="et-analytics-status" role="status">這個學期沒有成績可對照。</p>;
  }

  const skill = examFactors.skills?.[skillKey] || examFactors.skills?.listening;
  if (!skill) {
    return <p className="et-analytics-status" role="status">這個學期沒有成績可對照。</p>;
  }
  const factors = [
    skill.factors?.priorLevel,
    skill.factors?.grade,
    skill.factors?.department,
    skill.factors?.course,
  ].filter(Boolean);

  return (
    <div className="et-analytics-workbench" role="tabpanel">
      <p className="et-analytics-caveat">{examFactors.note}</p>
      <div className="et-analytics-slices" role="group" aria-label="考試特徵技能">
        {SKILLS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={skillKey === item.key}
            onClick={() => setSkillKey(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <dl className="et-analytics-facts">
        <div>
          <dt>有作答</dt>
          <dd>{formatPeople(skill.examineeCount)}</dd>
          <p>{skill.label}有分數，且不是 0 分又沒有等級</p>
        </div>
        <div>
          <dt>未作答</dt>
          <dd>{formatPeople(skill.excludedUnanswered)}</dd>
          <p>0 分且沒有等級，不計入下面的分組</p>
        </div>
        <div>
          <dt>平均原始分</dt>
          <dd>{formatMean({
            count: skill.examineeCount,
            meanScore: skill.meanScore,
            suppressed: skill.suppressed,
          })}</dd>
          <p>滿分 {skill.scoreMax}</p>
        </div>
        <div>
          <dt>達 B2 以上</dt>
          <dd>{formatRatio(skill.b2OrAboveCount, skill.examineeCount, skill.suppressed)}</dd>
          <p>B2、B2+、C1、C1+、C2、C2+</p>
        </div>
      </dl>
      {skill.examineeCount === 0 ? (
        <p className="et-analytics-status" role="status">這一科沒有有作答的成績。</p>
      ) : factors.map((factor) => (
        <FactorTable key={factor.label} factor={factor} scoreMax={skill.scoreMax} />
      ))}
    </div>
  );
}
