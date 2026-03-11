'use strict';

/**
 * synonyms.js — Alias tables and fuzzy matching for dropdown values
 *
 * Handles the "United States" vs "US" vs "USA" problem that breaks
 * dropdown selection on most ATS portals.
 */

// ── Alias Tables ──────────────────────────────────────────────────────────────

const COUNTRY_ALIASES = {
  'united states': ['us', 'usa', 'u.s.', 'u.s.a.', 'united states of america', 'united states (us)', 'us - united states', 'united states (usa)'],
  'india': ['in', 'ind', 'republic of india'],
  'united kingdom': ['uk', 'u.k.', 'great britain', 'gb', 'england'],
  'canada': ['ca', 'can'],
  'australia': ['au', 'aus'],
  'germany': ['de', 'deu', 'deutschland'],
  'france': ['fr', 'fra'],
  'japan': ['jp', 'jpn'],
  'china': ['cn', 'chn'],
  'brazil': ['br', 'bra'],
  'mexico': ['mx', 'mex'],
  'south korea': ['kr', 'kor', 'korea'],
  'singapore': ['sg', 'sgp'],
  'netherlands': ['nl', 'nld', 'holland'],
  'switzerland': ['ch', 'che'],
  'sweden': ['se', 'swe'],
  'ireland': ['ie', 'irl'],
  'israel': ['il', 'isr'],
  'new zealand': ['nz', 'nzl']
};

const STATE_ALIASES = {
  'alabama': ['al'], 'alaska': ['ak'], 'arizona': ['az'], 'arkansas': ['ar'],
  'california': ['ca'], 'colorado': ['co'], 'connecticut': ['ct'], 'delaware': ['de'],
  'florida': ['fl'], 'georgia': ['ga'], 'hawaii': ['hi'], 'idaho': ['id'],
  'illinois': ['il'], 'indiana': ['in'], 'iowa': ['ia'], 'kansas': ['ks'],
  'kentucky': ['ky'], 'louisiana': ['la'], 'maine': ['me'], 'maryland': ['md'],
  'massachusetts': ['ma'], 'michigan': ['mi'], 'minnesota': ['mn'], 'mississippi': ['ms'],
  'missouri': ['mo'], 'montana': ['mt'], 'nebraska': ['ne'], 'nevada': ['nv'],
  'new hampshire': ['nh'], 'new jersey': ['nj'], 'new mexico': ['nm'], 'new york': ['ny'],
  'north carolina': ['nc'], 'north dakota': ['nd'], 'ohio': ['oh'], 'oklahoma': ['ok'],
  'oregon': ['or'], 'pennsylvania': ['pa'], 'rhode island': ['ri'], 'south carolina': ['sc'],
  'south dakota': ['sd'], 'tennessee': ['tn'], 'texas': ['tx'], 'utah': ['ut'],
  'vermont': ['vt'], 'virginia': ['va'], 'washington': ['wa'], 'west virginia': ['wv'],
  'wisconsin': ['wi'], 'wyoming': ['wy'], 'district of columbia': ['dc', 'd.c.']
};

const DEGREE_ALIASES = {
  "master's degree": ['masters', 'master', 'ms', 'm.s.', 'ma', 'm.a.', 'msc', 'm.sc.', 'mdes', 'graduate', 'graduate degree', "master's", 'masters degree', 'post graduate', 'postgraduate'],
  "bachelor's degree": ['bachelors', 'bachelor', 'bs', 'b.s.', 'ba', 'b.a.', 'bsc', 'b.sc.', 'bfa', 'bdes', 'undergraduate', "bachelor's", 'bachelors degree', '4 year degree', 'four year degree'],
  'doctorate': ['phd', 'ph.d.', 'doctoral', 'doctor of philosophy', 'dba', 'jd', 'md'],
  'associate': ['associates', "associate's", 'aa', 'as', 'a.a.', 'a.s.', '2 year degree', 'two year degree'],
  'high school': ['high school diploma', 'ged', 'secondary', 'high school or equivalent', 'diploma']
};

const EMPLOYMENT_TYPE_ALIASES = {
  'full-time': ['full time', 'fulltime', 'ft', 'regular', 'permanent', 'full-time employee', 'fte'],
  'part-time': ['part time', 'parttime', 'pt'],
  'contract': ['contractor', 'consulting', 'freelance', 'temp', 'temporary', 'c2c', 'corp to corp', 'w2'],
  'internship': ['intern', 'co-op', 'coop', 'summer intern', 'paid internship']
};

const YES_NO_ALIASES = {
  'yes': ['y', 'true', '1', 'agree', 'accept', 'confirmed', 'affirmative'],
  'no': ['n', 'false', '0', 'disagree', 'decline', 'negative', 'none']
};

const PHONE_TYPE_ALIASES = {
  'mobile': ['cell', 'cellular', 'personal', 'mobile phone', 'cell phone'],
  'home': ['residence', 'home phone', 'landline'],
  'work': ['business', 'office', 'work phone']
};

// ── Normalize helper ──────────────────────────────────────────────────────────

function normalize(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9\s./-]/g, '').replace(/\s+/g, ' ').trim();
}

// ── Levenshtein distance ──────────────────────────────────────────────────────

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      matrix[i][j] = b[i - 1] === a[j - 1]
        ? matrix[i - 1][j - 1]
        : Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
    }
  }
  return matrix[b.length][a.length];
}

// ── Core matching functions ───────────────────────────────────────────────────

/**
 * Find the best matching option in a list of dropdown values.
 *
 * @param {string[]} options — The available dropdown option texts
 * @param {string} target — The desired value to select
 * @param {string} category — 'country'|'state'|'degree'|'employment'|'yesno'|'phone'|'generic'
 * @returns {{ match: string, index: number, confidence: number } | null}
 */
function fuzzySelectOption(options, target, category) {
  if (!options || !options.length || !target) return null;

  const normTarget = normalize(target);
  const aliasTable = getAliasTable(category);

  // Build the full set of aliases for our target value
  const targetAliases = new Set([normTarget]);
  if (aliasTable) {
    for (const [canonical, aliases] of Object.entries(aliasTable)) {
      const allForms = [canonical, ...aliases].map(normalize);
      if (allForms.some(f => f === normTarget || normTarget.includes(f) || f.includes(normTarget))) {
        allForms.forEach(f => targetAliases.add(f));
      }
    }
  }

  let bestMatch = null;
  let bestScore = -1;

  for (let i = 0; i < options.length; i++) {
    const normOption = normalize(options[i]);
    if (!normOption || normOption === 'select' || normOption === '--' || normOption === '') continue;

    let score = 0;

    // Exact match
    if (targetAliases.has(normOption)) {
      score = 100;
    }
    // Option contains target or vice versa
    else if ([...targetAliases].some(a => normOption.includes(a) || a.includes(normOption))) {
      score = 80;
    }
    // Check alias table for option text too
    else if (aliasTable) {
      for (const [canonical, aliases] of Object.entries(aliasTable)) {
        const allForms = [canonical, ...aliases].map(normalize);
        const optionInAliases = allForms.some(f => f === normOption || normOption.includes(f));
        const targetInAliases = allForms.some(f => targetAliases.has(f));
        if (optionInAliases && targetInAliases) {
          score = 90;
          break;
        }
      }
    }

    // Levenshtein fallback (for minor typos)
    if (score === 0) {
      const dist = levenshtein(normTarget, normOption);
      if (dist <= 2 && normTarget.length > 3) {
        score = 60 - (dist * 10);
      }
    }

    // First-word match (e.g., "Arizona" matches "Arizona - AZ")
    if (score === 0) {
      const targetFirst = normTarget.split(/[\s,/-]/)[0];
      const optionFirst = normOption.split(/[\s,/-]/)[0];
      if (targetFirst.length > 2 && (normOption.startsWith(targetFirst) || optionFirst === targetFirst)) {
        score = 50;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMatch = { match: options[i], index: i, confidence: score };
    }
  }

  return bestScore >= 40 ? bestMatch : null;
}

function getAliasTable(category) {
  switch (category) {
    case 'country': return COUNTRY_ALIASES;
    case 'state': return STATE_ALIASES;
    case 'degree': return DEGREE_ALIASES;
    case 'employment': return EMPLOYMENT_TYPE_ALIASES;
    case 'yesno': return YES_NO_ALIASES;
    case 'phone': return PHONE_TYPE_ALIASES;
    default: return null;
  }
}

/**
 * Match a value against all aliases and return the canonical form.
 */
function resolveAlias(value, category) {
  const norm = normalize(value);
  const table = getAliasTable(category);
  if (!table) return value;

  for (const [canonical, aliases] of Object.entries(table)) {
    const allForms = [canonical, ...aliases].map(normalize);
    if (allForms.includes(norm)) return canonical;
  }
  return value;
}

/**
 * Get all known aliases for a value.
 */
function getAllAliases(value, category) {
  const norm = normalize(value);
  const table = getAliasTable(category);
  if (!table) return [value];

  for (const [canonical, aliases] of Object.entries(table)) {
    const allForms = [canonical, ...aliases].map(normalize);
    if (allForms.includes(norm)) {
      return [canonical, ...aliases];
    }
  }
  return [value];
}

module.exports = {
  normalize,
  levenshtein,
  fuzzySelectOption,
  resolveAlias,
  getAllAliases,
  COUNTRY_ALIASES,
  STATE_ALIASES,
  DEGREE_ALIASES,
  EMPLOYMENT_TYPE_ALIASES,
  YES_NO_ALIASES,
  PHONE_TYPE_ALIASES
};
