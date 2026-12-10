'use strict';

const { normalizeCefr, getCefrRank } = require('../learningJourney/utils/cefr');

function scoreText(value) {
  if (value == null || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return String(number);
}

function skillSignature(skills) {
  return (skills || [])
    .map((row) => {
      const skill = String(row.skill || '').trim().toLowerCase();
      const cefr = normalizeCefr(row.cefr || row.cefrLevel) || '';
      return `${skill}:${scoreText(row.rawScore)}:${cefr}`;
    })
    .filter((part) => !part.startsWith(':'))
    .sort()
    .join('|');
}

function decideIngest(existingSkills, incomingSkills) {
  if (!existingSkills) return 'create';
  if (skillSignature(existingSkills) === skillSignature(incomingSkills)) return 'already';
  return 'conflict';
}

function incomingSkillRows(skills) {
  const rows = [];
  for (const [skill, value] of Object.entries(skills || {})) {
    const raw = value && value.rawScore != null && value.rawScore !== '' ? Number(value.rawScore) : null;
    const cefr = normalizeCefr(value && value.cefr);
    const hasRaw = Number.isFinite(raw);
    if (!hasRaw && !cefr) continue;
    rows.push({
      skill,
      rawScore: hasRaw ? raw : null,
      cefr,
      cefrRank: cefr ? getCefrRank(cefr) : null,
    });
  }
  return rows;
}

module.exports = {
  decideIngest,
  incomingSkillRows,
  skillSignature,
};
