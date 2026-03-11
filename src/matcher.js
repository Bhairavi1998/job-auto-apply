'use strict';

// Pure scoring function — no side effects, no DB access, no imports needed

function getHoursAgo(dateStr) {
  if (!dateStr) return 999;
  try {
    const posted = new Date(dateStr);
    const now = new Date();
    return (now - posted) / (1000 * 60 * 60);
  } catch {
    return 999;
  }
}

/**
 * Score a job against the user's keyword config.
 * Returns { score: 0-100, matchedKeywords: string[] }
 */
function scoreJob(job, keywords) {
  let score = 0;
  const matched = new Set();

  const weights = keywords.scoringWeights || {};
  const titleWeight = Number.isFinite(Number(weights.titleMatch)) ? Number(weights.titleMatch) : 40;
  const skillWeight = Number.isFinite(Number(weights.skillMatch)) ? Number(weights.skillMatch) : 35;
  const locationWeight = Number.isFinite(Number(weights.locationPreference)) ? Number(weights.locationPreference) : 15;
  const recencyWeight = Number.isFinite(Number(weights.recency)) ? Number(weights.recency) : 10;

  const titleLower = (job.title || '').toLowerCase();
  const descLower = (job.description || '').toLowerCase();
  const locationLower = (job.location || '').toLowerCase();

  // --- Negative keyword HARD REJECT (title only) ---
  // Checks job title only. negativeKeywords like "senior", "lead", "manager"
  // appear naturally in descriptions ("work with senior engineers") so we
  // intentionally skip description to avoid false rejections.
  const negativeKeywords = keywords.negativeKeywords || [];
  for (const neg of negativeKeywords) {
    if (titleLower.includes(neg.toLowerCase())) {
      return { score: 0, matchedKeywords: [], rejectedReason: `negativeKeyword in title: "${neg}"` };
    }
  }

  // --- Title match (weight from config, defaults to 40) ---
  // Search terms may be Boolean strings like: "UX Designer" OR "Product Designer"
  // Extract individual phrases from Boolean OR queries for matching.
  const titleTerms = [];
  for (const term of keywords.searchTerms) {
    if (term.includes(' OR ')) {
      // Split Boolean query and strip surrounding quotes
      for (const part of term.split(/\s+OR\s+/i)) {
        titleTerms.push(part.replace(/^"+|"+$/g, '').trim());
      }
    } else {
      titleTerms.push(term);
    }
  }
  for (const term of titleTerms) {
    if (term && titleLower.includes(term.toLowerCase())) {
      score += titleWeight;
      matched.add(term);
      break;
    }
  }

  // --- Skill keyword match (weight from config, capped at 7 hits) ---
  const maxSkillHits = 7;
  let skillHits = 0;
  for (const skill of keywords.skillKeywords) {
    const skillLower = skill.toLowerCase();
    if (titleLower.includes(skillLower) || descLower.includes(skillLower)) {
      skillHits++;
      matched.add(skill);
      if (skillHits >= maxSkillHits) break;
    }
  }
  const perSkillPoints = skillWeight / maxSkillHits;
  score += Math.min(skillHits, maxSkillHits) * perSkillPoints;

  // --- Recency bonus (weight from config, defaults to 10) ---
  const hoursAgo = getHoursAgo(job.date_posted);
  if (hoursAgo <= 24) score += recencyWeight;
  else if (hoursAgo <= 72) score += recencyWeight / 2;

  // --- Location preference (weight from config, defaults to 15) ---
  if (locationLower.includes('remote')) {
    score += locationWeight;
  } else {
    const preferredLocations = keywords.locationFilters?.preferredLocations || [];
    for (const loc of preferredLocations) {
      if (locationLower.includes(loc.toLowerCase())) {
        score += Math.max(locationWeight - 5, 0);
        break;
      }
    }
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    matchedKeywords: [...matched]
  };
}

/**
 * Check if a job passes the basic filters.
 */
function passesFilters(job, keywords) {
  const filters = keywords.filters || {};
  const locationFilters = keywords.locationFilters || {};
  const locationLower = (job.location || '').toLowerCase();

  // Skip Easy Apply jobs if configured
  if (filters.excludeEasyApply && job.easy_apply) {
    return false;
  }

  // Date filter (only enforce when date_posted is known)
  if (filters.datePostedWithin && job.date_posted) {
    const hoursAgo = getHoursAgo(job.date_posted);
    if (hoursAgo > Number(filters.datePostedWithin) * 24) {
      return false;
    }
  }

  // Excluded locations always override
  const excludeLocations = locationFilters.excludeLocations || [];
  if (excludeLocations.some(loc => locationLower.includes(String(loc).toLowerCase()))) {
    return false;
  }

  // Location mode filter
  const mode = locationFilters.mode || 'any';
  const preferredLocations = locationFilters.preferredLocations || [];

  if (mode === 'remote_only') {
    return locationLower.includes('remote');
  }

  if (mode === 'preferred_only') {
    if (!preferredLocations.length) return true;
    return preferredLocations.some(loc => locationLower.includes(String(loc).toLowerCase()));
  }

  if (mode === 'remote_or_preferred') {
    // Location can be temporarily missing from card extraction; don't hard-drop unknowns.
    if (!locationLower) return true;
    if (locationLower.includes('remote')) return true;
    if (!preferredLocations.length) return true;
    return preferredLocations.some(loc => locationLower.includes(String(loc).toLowerCase()));
  }

  return true;
}

module.exports = { scoreJob, passesFilters };
