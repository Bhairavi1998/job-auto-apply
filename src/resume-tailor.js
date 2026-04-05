'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const https = require('https');
const mammoth = require('mammoth');
const JSZip = require('jszip');
const chalk = require('chalk');

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const RESUME_PATH = path.join(__dirname, '..', 'resume', 'Bhairavi Jangale Resume.docx');
const OUTPUT_DIR = path.join(__dirname, '..', 'output', 'resumes');

// ── Gemini API call ─────────────────────────────────────────────────────────

function callGemini(prompt) {
  return new Promise((resolve, reject) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    const parsed = new URL(url);
    const body = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 8000 }
    });

    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 90000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.candidates && json.candidates[0] && json.candidates[0].content) {
            resolve(json.candidates[0].content.parts[0].text);
          } else {
            reject(new Error('Gemini: ' + JSON.stringify(json).substring(0, 200)));
          }
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Gemini timeout')); });
    req.write(body);
    req.end();
  });
}

// ── Groq API call (fallback) ────────────────────────────────────────────────

function callGroq(prompt) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      max_tokens: 8000
    });

    const req = https.request({
      hostname: 'api.groq.com',
      path: '/openai/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + GROQ_API_KEY,
        'Content-Length': Buffer.byteLength(body)
      },
      timeout: 90000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.choices && json.choices[0] && json.choices[0].message) {
            resolve(json.choices[0].message.content);
          } else {
            reject(new Error('Groq: ' + JSON.stringify(json).substring(0, 200)));
          }
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Groq timeout')); });
    req.write(body);
    req.end();
  });
}

// ── Try Gemini first, fallback to Groq ──────────────────────────────────────

async function callLLM(prompt) {
  if (GEMINI_API_KEY) {
    try {
      return await callGemini(prompt);
    } catch (e) {
      console.log(chalk.yellow('  Gemini failed: ' + e.message.substring(0, 60)));
    }
  }
  if (GROQ_API_KEY) {
    console.log(chalk.cyan('  Switching to Groq (backup)...'));
    return await callGroq(prompt);
  }
  throw new Error('Both Gemini and Groq failed. Try again later.');
}

// ── Extract resume text ─────────────────────────────────────────────────────

async function getResumeText() {
  const result = await mammoth.extractRawText({ path: RESUME_PATH });
  return result.value;
}

// ── Extract paragraphs from DOCX XML ────────────────────────────────────────

function extractParagraphTexts(xml) {
  const paragraphs = [];
  const pRegex = /<w:p[ >][\s\S]*?<\/w:p>/g;
  let match;
  while ((match = pRegex.exec(xml)) !== null) {
    const pXml = match[0];
    const texts = pXml.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || [];
    const fullText = texts.map(t => t.replace(/<[^>]+>/g, '')).join('');
    if (fullText.trim()) {
      paragraphs.push({ xml: pXml, text: fullText, start: match.index, end: match.index + pXml.length });
    }
  }
  return paragraphs;
}

// ── Check if paragraph has mixed formatting (bold+regular, italic, etc.) ────

function hasMixedFormatting(pXml) {
  const runs = [];
  const runRegex = /<w:r[ >][\s\S]*?<\/w:r>/g;
  let m;
  while ((m = runRegex.exec(pXml)) !== null) {
    const runXml = m[0];
    const hasText = /<w:t[^>]*>[^<]+<\/w:t>/.test(runXml);
    if (!hasText) continue;
    const isBold = /<w:b\/>/.test(runXml) || /<w:b w:val="true"/.test(runXml);
    const isItalic = /<w:i\/>/.test(runXml) || /<w:i w:val="true"/.test(runXml);
    runs.push({ isBold, isItalic });
  }
  if (runs.length <= 1) return false;
  // Check if all runs have the same formatting
  const first = runs[0];
  return runs.some(r => r.isBold !== first.isBold || r.isItalic !== first.isItalic);
}

// ── Replace paragraph text in XML while keeping all formatting ──────────────
// Only safe for paragraphs where all runs have the SAME formatting

function replaceParagraphText(pXml, newText) {
  const tTags = [];
  const tRegex = /(<w:t[^>]*>)([^<]*)(<\/w:t>)/g;
  let m;
  while ((m = tRegex.exec(pXml)) !== null) {
    tTags.push({ full: m[0], open: m[1], text: m[2], close: m[3], index: m.index });
  }
  if (tTags.length === 0) return pXml;

  const escaped = newText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  let result = pXml;
  for (let i = tTags.length - 1; i >= 0; i--) {
    const tag = tTags[i];
    const replacement = i === 0
      ? tag.open + escaped + tag.close
      : tag.open + tag.close;
    result = result.substring(0, tag.index) + replacement + result.substring(tag.index + tag.full.length);
  }
  return result;
}

// ── Create tailored DOCX by replacing text in original template ─────────────

async function createTailoredDocx(originalText, tailoredText, outputPath) {
  const data = fs.readFileSync(RESUME_PATH);
  const zip = await JSZip.loadAsync(data);
  let xml = await zip.file('word/document.xml').async('string');

  // Build line-by-line mapping: original text -> tailored text
  const origLines = originalText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const tailLines = tailoredText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  const replacementMap = new Map();
  const maxLen = Math.min(origLines.length, tailLines.length);
  for (let i = 0; i < maxLen; i++) {
    if (origLines[i] !== tailLines[i] && origLines[i].length > 10) {
      replacementMap.set(origLines[i], tailLines[i]);
    }
  }

  console.log(chalk.gray('  ' + replacementMap.size + ' text changes to apply in template'));

  // Get all paragraphs from XML
  const origParas = extractParagraphTexts(xml);

  // Apply replacements — work backwards to preserve indices
  // SKIP paragraphs with mixed formatting, hyperlinks, or contact info
  let applied = 0, skippedMixed = 0;
  for (const para of [...origParas].reverse()) {
    const cleanText = para.text.replace(/\s+/g, ' ').trim();

    for (const [origLine, newLine] of replacementMap) {
      const cleanOrig = origLine.replace(/\s+/g, ' ').trim();

      // Normalize both for comparison: decode XML entities, collapse whitespace
      const normClean = cleanText.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      const normOrig = cleanOrig.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

      if (normClean === normOrig || normClean.includes(normOrig) || normOrig.includes(normClean)) {
        // SKIP paragraphs with hyperlinks (contact info, project links)
        if (para.xml.includes('<w:hyperlink')) {
          skippedMixed++;
          replacementMap.delete(origLine);
          break;
        }
        // Check if this paragraph has mixed formatting — if so, SKIP to preserve template
        if (hasMixedFormatting(para.xml)) {
          skippedMixed++;
          replacementMap.delete(origLine);
          break;
        }
        // SAFETY: if new text is drastically shorter than original, skip (likely truncated)
        if (newLine.trim().length < normClean.length * 0.5) {
          skippedMixed++;
          replacementMap.delete(origLine);
          break;
        }
        const newPxml = replaceParagraphText(para.xml, newLine);
        xml = xml.substring(0, para.start) + newPxml + xml.substring(para.end);
        replacementMap.delete(origLine);
        applied++;
        break;
      }
    }
  }

  // Fuzzy match for remaining — also skip mixed formatting
  if (replacementMap.size > 0) {
    const remainingParas = extractParagraphTexts(xml);
    for (const para of [...remainingParas].reverse()) {
      const cleanText = para.text.replace(/\s+/g, ' ').trim().toLowerCase();
      for (const [origLine, newLine] of replacementMap) {
        const cleanOrig = origLine.replace(/\s+/g, ' ').trim().toLowerCase();
        const normFuzzyClean = cleanText.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        const normFuzzyOrig = cleanOrig.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        if (normFuzzyClean.substring(0, 30) === normFuzzyOrig.substring(0, 30)) {
          if (para.xml.includes('<w:hyperlink')) {
            skippedMixed++;
            replacementMap.delete(origLine);
            break;
          }
          if (hasMixedFormatting(para.xml)) {
            skippedMixed++;
            replacementMap.delete(origLine);
            break;
          }
          // SAFETY: skip if new text is drastically shorter
          if (newLine.trim().length < normFuzzyClean.length * 0.5) {
            skippedMixed++;
            replacementMap.delete(origLine);
            break;
          }
          const newPxml = replaceParagraphText(para.xml, newLine);
          xml = xml.substring(0, para.start) + newPxml + xml.substring(para.end);
          replacementMap.delete(origLine);
          applied++;
          break;
        }
      }
    }
  }

  console.log(chalk.gray('  Applied: ' + applied + ' | Skipped (mixed format): ' + skippedMixed + ' | Unmatched: ' + replacementMap.size));

  if (replacementMap.size > 0) {
    console.log(chalk.gray('  ' + replacementMap.size + ' changes could not be matched (formatting preserved)'));
  }

  zip.file('word/document.xml', xml);
  const output = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(outputPath, output);
}

// ── Main ────────────────────────────────────────────────────────────────────

async function tailorResume(jobDescription, companyName, jobTitle) {
  if (!GEMINI_API_KEY) { console.log(chalk.red('  GEMINI_API_KEY not set in .env')); return null; }

  console.log(chalk.cyan('\n  Reading your resume...'));
  const resumeText = await getResumeText();

  // Normalize unicode dashes/quotes to ASCII before processing
  const normalizeText = (t) => t.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
  const jdLower = normalizeText(jobDescription).toLowerCase();
  const resumeLower = normalizeText(resumeText).toLowerCase();

  // ── Extract keywords DIRECTLY from this specific JD ──────────────────────
  // Step 1: Extract multi-word phrases (2-4 words) that appear in the JD
  const jdSentences = jdLower.replace(/[•\-–—]/g, ' ').split(/[.;!\n]+/).filter(s => s.trim().length > 10);
  const extractedPhrases = new Set();

  // Common UX/design/tech phrase patterns to look for in ANY JD
  const phrasePatterns = [
    // Tools & software
    /\b(figma|sketch|adobe xd|jira|miro|invision|zeplin|framer|after effects|blender|unreal engine|unity)\b/gi,
    // Design skills
    /\b(ux design(?:er)?|ui design(?:er)?|product design(?:er)?|interaction design(?:er)?|visual design(?:er)?|motion design)\b/gi,
    /\b(user[- ]centered design|design thinking|information architecture|design systems?|style guides?)\b/gi,
    /\b(wireframes?|wireframing|prototyp(?:es?|ing)|rapid prototyping|high[- ]fidelity|mockups?|user flows?)\b/gi,
    /\b(usability testing|a\/b testing|user research|heuristic evaluation|design critiques?)\b/gi,
    /\b(responsive design|accessibility|wcag|inclusive design)\b/gi,
    // Methodologies
    /\b(agile|scrum|iterative|design sprints?|cross[- ]functional|end[- ]to[- ]end)\b/gi,
    /\b(data[- ]driven|qualitative|quantitative|analytics|experimentation)\b/gi,
    // Soft skills
    /\b(collaborat(?:e|ion|ive)|communicat(?:e|ion)|present(?:ation)?s?|stakeholder|mentor(?:ship|ing)?)\b/gi,
    /\b(problem[- ]solving|attention to detail|leadership|strategic thinking)\b/gi,
    // Industry & business
    /\b(e[- ]?commerce|marketplace|customer (?:experience|journey)|conversion|brand|enterprise)\b/gi,
    /\b(product lifecycle|shipped? (?:features?|products?)|deploy(?:ment)?|launch)\b/gi,
    /\b(portfolio|craft|design quality|scalable)\b/gi,
    // Tech terms
    /\b(html|css|react|swift|python|javascript|api|ai|machine learning|copilot|llm)\b/gi,
    /\b(low[- ]code|no[- ]code|saas|b2b|b2c|fintech|healthtech|edtech)\b/gi,
    // Specific compound phrases
    /\b(interaction models?|technical constraints?|business (?:goals|objectives)|trade[- ]offs)\b/gi,
    /\b(design documentation|production[- ]ready|component[- ]based|content hierarchy)\b/gi,
    /\b(user[- ]centered experiences?|shipped features?|product (?:lifecycle|strategy))\b/gi,
    // Additional patterns for broader coverage
    /\b(human[- ]centered|human[- ]computer interaction)\b/gi,
    /\b(iterate|iterating|research insights?|visual specs?|design outputs?)\b/gi,
    /\b(design process|design principles?|design patterns?|design standards?)\b/gi,
    /\b(user[- ]centered|service design|conceptual design|systems thinking)\b/gi,
    /\b(product (?:manager|feedback|areas?|features?))\b/gi,
    /\b(polished|cohesive|intuitive|ambiguous)\b/gi,
    /\b(advocate|refine|translate|explore)\b/gi
  ];

  for (const pattern of phrasePatterns) {
    let m;
    while ((m = pattern.exec(jdLower)) !== null) {
      extractedPhrases.add(m[0].toLowerCase().trim());
    }
  }

  // Add the job title itself
  if (jobTitle) extractedPhrases.add(jobTitle.toLowerCase());

  // Clean up: remove any phrases with commas, very short ones, or gibberish
  const jdKeywords = [...extractedPhrases].filter(k => {
    if (k.length < 3) return false;
    if (k.includes(',')) return false;
    // Remove phrases that are just common words, not real skills
    const junk = ['the','and','for','with','that','this','from','into','also','will','have','been',
      'across','where','their','about','your','when','what','which','they','than','each',
      'between','through','during','before','after','within','using','based','related',
      'entire','keep','help','how','our','can','may','must','should'];
    const words = k.split(/\s+/);
    if (words.every(w => junk.includes(w))) return false;
    if (words.length === 1 && junk.includes(words[0])) return false;
    return true;
  });
  const missingKeywords = jdKeywords.filter(k => !resumeLower.includes(k));

  // Build per-line character counts for the prompt
  const resumeLines = resumeText.split('\n').filter(l => l.trim().length > 0);
  const lineLengths = resumeLines.map((l, i) => `Line ${i + 1} (${l.trim().length} chars): ${l.trim().substring(0, 60)}...`);

  // Load SKILLS.md rules
  const skillsPath = path.join(__dirname, '..', 'SKILLS.md');
  let skillsRules = '';
  try { skillsRules = fs.readFileSync(skillsPath, 'utf8'); } catch (e) { /* no SKILLS.md */ }

  console.log(chalk.cyan('  JD has ' + jdKeywords.length + ' key terms, ' + missingKeywords.length + ' missing from resume'));
  console.log(chalk.cyan('  Generating tailored resume with Gemini 2.5 Flash...'));
  if (skillsRules) console.log(chalk.gray('  Following SKILLS.md formatting rules'));

  const prompt = `You are an ELITE ATS resume optimizer. Your goal: 90%+ ATS keyword match.

TASK: Swap keywords in this resume to match the job description. Output ONLY the clean resume text.

KEYWORDS TO ADD (must ALL appear in your output):
${missingKeywords.map(k => '- ' + k).join('\n')}

RULES:
1. SWAP keywords in bullet points to include JD terms. Keep same sentence structure.
2. Keep each bullet approximately the same length as original. Do not make bullets significantly longer or shorter.
3. NEVER remove important keywords that are ALREADY in the resume. Only ADD or SWAP.
4. DO NOT CHANGE: name, contact, company names, dates, job titles, education, project titles.
5. DO NOT CHANGE: Software Proficiency, AI tools, Programming tools lines in Skills.
6. Core Competencies line: ADD any missing JD keywords here that don't fit in bullets.
7. IMPORTANT: Output CLEAN resume text only. No annotations, no character counts, no brackets, no markdown, no explanations.
8. Keep the EXACT same number of lines as the original.
9. Every keyword from the list above MUST appear at least once.

RESUME:
---
${resumeLines.join('\n')}
---

JOB DESCRIPTION:
---
${jobDescription}
---

Output the full tailored resume now. Clean text only, no annotations.`;

  let tailored = await callLLM(prompt);
  if (!tailored) { console.log(chalk.red('  Failed to generate')); return null; }

  // Strip any annotation markers Gemini might include
  tailored = tailored.replace(/\[EXACTLY \d+ chars\]\s*/g, '');
  tailored = tailored.replace(/\[\d+ chars\]\s*/g, '');
  tailored = tailored.replace(/^---$/gm, '');
  tailored = tailored.replace(/^```.*$/gm, '');

  // ── Post-process: enforce character limits per line ────────────────────────
  // If a tailored line is too long (would overflow) or in the danger zone (126-145),
  // fall back to the original line to prevent ugly formatting.
  const origLines = resumeText.split('\n').filter(l => l.trim());
  let tailLines = tailored.split('\n').filter(l => l.trim());
  let enforced = 0;

  for (let i = 0; i < Math.min(origLines.length, tailLines.length); i++) {
    const origLen = origLines[i].trim().length;
    const tailLen = tailLines[i].trim().length;

    // Skip short lines (headers, titles, dates — not bullets)
    if (origLen < 40) continue;

    // Determine if original is a "one line" or "1.5 line" bullet
    const isOneLine = origLen <= 125;
    const isOneAndHalf = origLen >= 146;

    // One-line bullets (≤125 chars): must NOT get longer — any overflow shows on next line
    if (isOneLine && tailLen > origLen) {
      // Trim to exact original length by cutting from the end at last space
      let trimmed = tailLines[i].trim().substring(0, origLen);
      const lastSpace = trimmed.lastIndexOf(' ');
      if (lastSpace > origLen - 15) trimmed = trimmed.substring(0, lastSpace);
      tailLines[i] = trimmed;
      enforced++;
    }
    // 1.5-line bullets: allow up to +15 chars but not shorter than -30
    else if (isOneAndHalf && tailLen > origLen + 15) {
      tailLines[i] = origLines[i];
      enforced++;
    }
    // Any bullet less than 50% of original — truncation bug, revert
    else if (tailLen < origLen * 0.5) {
      tailLines[i] = origLines[i];
      enforced++;
    }
  }

  if (enforced > 0) {
    console.log(chalk.yellow('  Reverted ' + enforced + ' bullet(s) that would break formatting'));
  }

  // ── ATS matching function (used by safety net and scoring) ─────────────────
  const synonyms = {
    'prototyping': ['prototype', 'prototypes', 'prototyped'],
    'prototype': ['prototyping', 'prototypes', 'prototyped'],
    'prototypes': ['prototyping', 'prototype', 'prototyped'],
    'wireframing': ['wireframes', 'wireframe'],
    'wireframes': ['wireframing', 'wireframe'],
    'collaborate': ['collaboration', 'collaborative', 'collaborating'],
    'collaboration': ['collaborate', 'collaborative', 'collaborating'],
    'collaborative': ['collaborate', 'collaboration', 'collaborating'],
    'communicate': ['communication', 'communicating'],
    'communication': ['communicate', 'communicating'],
    'iterate': ['iterative', 'iterating', 'iteration'],
    'iterative': ['iterate', 'iterating', 'iteration'],
    'user-centered': ['user centered', 'human-centered', 'human centered', 'user-centred'],
    'human-centered': ['human centered', 'user-centered', 'user centered'],
    'product designer': ['product design'],
    'product design': ['product designer'],
    'interaction design': ['interaction designer'],
    'visual design': ['visual designer', 'visual storytelling'],
    'usability testing': ['usability test', 'user testing'],
    'user research': ['user researcher', 'ux research'],
    'design systems': ['design system', 'component library'],
    'deploy': ['deployment', 'deployed', 'deploying', 'launch', 'launched', 'ship', 'shipped'],
    'launch': ['launched', 'ship', 'shipped', 'deploy', 'deployed'],
    'ship': ['shipped', 'shipping', 'launch', 'launched', 'deploy'],
    'shipped features': ['shipped products', 'shipping products', 'launched features'],
    'advocate': ['advocating', 'advocacy'],
    'refine': ['refined', 'refining', 'refinement'],
    'explore': ['exploring', 'exploration', 'explored'],
    'translate': ['translating', 'translated', 'translation'],
    'polished': ['polish', 'high-fidelity', 'high fidelity'],
    'design process': ['design workflow', 'design methodology'],
    'design principles': ['design standards', 'design guidelines'],
    'research insights': ['research findings', 'user insights', 'insights'],
    'cross-functional': ['cross functional', 'multidisciplinary'],
    'end-to-end': ['end to end', 'full lifecycle', 'entire lifecycle'],
    'product lifecycle': ['product life cycle', 'entire product lifecycle', 'full lifecycle'],
    'design outputs': ['design deliverables', 'design artifacts'],
    'visual specs': ['visual specifications', 'design specs', 'specs'],
    'cohesive': ['consistent', 'unified', 'coherent'],
    'ambiguous': ['complex', 'undefined', 'uncertain'],
    'intuitive': ['user-friendly', 'easy-to-use', 'seamless'],
    'human-computer interaction': ['hci', 'human computer interaction'],
    'stakeholder': ['stakeholders'],
    'accessibility': ['accessible', 'wcag', 'inclusive'],
  };

  function atsMatch(keyword, text) {
    if (text.includes(keyword)) return true;
    const syns = synonyms[keyword] || [];
    for (const syn of syns) { if (text.includes(syn)) return true; }
    const stem = keyword.replace(/(ing|tion|ment|ive|ity|able|ful|ness|er|ed|es|s)$/, '');
    if (stem.length > 3 && text.includes(stem)) return true;
    return false;
  }

  // ── Force missing keywords into resume as safety net ────────────────────────
  // Use atsMatch (synonyms/stems) to check what's truly missing
  let tempLower = tailLines.join('\n').toLowerCase();
  const trulyMissing = jdKeywords.filter(k => !atsMatch(k, tempLower));

  if (trulyMissing.length > 0) {
    console.log(chalk.cyan('  Forcing ' + trulyMissing.length + ' missing keywords into resume...'));

    // Strategy 1: Add to Core Competencies line (catches most keywords)
    const ccIndex = tailLines.findIndex(l => l.includes('Core Competencies'));
    if (ccIndex >= 0) {
      const ccLine = tailLines[ccIndex].trim();
      const toAddCC = trulyMissing.filter(k => k.length <= 25 && !ccLine.toLowerCase().includes(k));
      if (toAddCC.length > 0) {
        const formatted = toAddCC.map(k => k.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '));
        tailLines[ccIndex] = ccLine + ', ' + formatted.join(', ');
      }
    }

    // Strategy 2: Add product-specific keywords to Highlights (e.g., Copilot)
    // Find highlights lines (lines 3-4, after name and contact)
    const highlightIndices = [];
    for (let i = 0; i < tailLines.length; i++) {
      if (tailLines[i].includes('HIGHLIGHTS')) {
        // Next 2 non-empty lines are highlights
        let count = 0;
        for (let j = i + 1; j < tailLines.length && count < 2; j++) {
          if (tailLines[j].trim().length > 40) { highlightIndices.push(j); count++; }
        }
        break;
      }
    }

    // Check again what's still missing after Core Competencies addition
    tempLower = tailLines.join('\n').toLowerCase();
    const stillTrulyMissing = jdKeywords.filter(k => !atsMatch(k, tempLower));

    // For keywords still missing, try to insert into 1.5-line bullets
    if (stillTrulyMissing.length > 0) {
      for (const keyword of stillTrulyMissing) {
        if (keyword.length > 25) continue; // Skip long phrases
        // Find a 1.5-line bullet to insert into
        for (let i = 0; i < tailLines.length; i++) {
          const len = tailLines[i].trim().length;
          if (len > 130 && len < 180 && !tailLines[i].toLowerCase().includes(keyword)) {
            // Append keyword naturally
            const line = tailLines[i].trim();
            if (line.endsWith('.')) {
              tailLines[i] = line.slice(0, -1) + ', incorporating ' + keyword + '.';
            } else {
              tailLines[i] = line + ', ' + keyword;
            }
            break;
          }
        }
      }
    }
  }

  const enforcedTailored = tailLines.join('\n');
  const tailoredLower = enforcedTailored.toLowerCase();

  // Output DOCX first, then score with AI
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = (companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_') + '_' + (jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_');
  const docxPath = path.join(OUTPUT_DIR, safeName + '_Resume.docx');

  console.log(chalk.cyan('  Applying changes to your original resume template...'));
  await createTailoredDocx(resumeText, enforcedTailored, docxPath);

  // ── ATS Score: use Gemini to score (same as checking on Claude) ────────────
  console.log(chalk.cyan('  Scoring resume with AI (like a real ATS)...'));
  let matchPct = 0;
  let stillMissing = [];
  let atsVerdict = '';
  try {
    const scorePrompt = `You are an ATS (Applicant Tracking System) scanner. Score this resume against the job description.

Check every keyword, skill, tool, methodology, and requirement from the JD. For each, check if it appears in the resume (exact match or close synonym).

RESUME:
---
${enforcedTailored}
---

JOB DESCRIPTION:
---
${jobDescription}
---

Return ONLY valid JSON (no markdown, no explanation):
{
  "score": 85,
  "matched": ["keyword1", "keyword2"],
  "missing": ["keyword3", "keyword4"],
  "verdict": "one line summary"
}`;

    const scoreResponse = await callLLM(scorePrompt);
    let cleaned = scoreResponse.trim();
    if (cleaned.startsWith('\`\`\`')) cleaned = cleaned.replace(/^\`\`\`[a-z]*\n?/, '').replace(/\n?\`\`\`$/, '');
    const scoreData = JSON.parse(cleaned);
    matchPct = scoreData.score || 0;
    stillMissing = scoreData.missing || [];
    atsVerdict = scoreData.verdict || '';
  } catch (e) {
    // Fallback to simple matching if AI scoring fails
    const matched = jdKeywords.filter(k => atsMatch(k, tailoredLower));
    matchPct = Math.round((matched.length / jdKeywords.length) * 100);
    stillMissing = jdKeywords.filter(k => !atsMatch(k, tailoredLower));
  }
  // Show what changed
  const finalLines = enforcedTailored.split('\n').filter(l => l.trim());
  const changes = [];
  for (let i = 0; i < Math.min(origLines.length, finalLines.length); i++) {
    if (origLines[i].trim() !== finalLines[i].trim()) {
      changes.push({ line: i + 1, before: origLines[i].trim(), after: finalLines[i].trim() });
    }
  }

  console.log(chalk.bold.green('\n  ══════════════════════════════════════════'));
  console.log(chalk.bold.green('  ✓ RESUME TAILORED SUCCESSFULLY'));
  console.log(chalk.bold.green('  ══════════════════════════════════════════'));
  console.log(chalk.white('  Company:    ' + companyName));
  console.log(chalk.white('  Job Title:  ' + jobTitle));
  console.log(chalk.white('  ATS Score:  ' + matchPct + '%'));
  if (atsVerdict) console.log(chalk.white('  Verdict:    ' + atsVerdict));
  console.log(chalk.white('  Output:     ' + docxPath));
  if (stillMissing.length > 0) {
    console.log(chalk.gray('  Missing:    ' + stillMissing.join(', ')));
  }
  console.log(chalk.bold.green('  ══════════════════════════════════════════'));

  // Show all changes made
  console.log(chalk.bold.cyan('\n  Changes Made (' + changes.length + '):'));
  console.log(chalk.white('  ────────────────────────────────────────'));
  for (const c of changes) {
    console.log(chalk.red('  - ' + c.before.substring(0, 90) + (c.before.length > 90 ? '...' : '')));
    console.log(chalk.green('  + ' + c.after.substring(0, 90) + (c.after.length > 90 ? '...' : '')));
    console.log('');
  }
  console.log(chalk.white('  ────────────────────────────────────────\n'));

  return { docxPath, matchPct };
}

// ── CLI ─────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) {
    console.log('\n  Resume Tailor - Customize resume for each job (90%+ ATS match)\n');
    console.log('  Usage:');
    console.log('    node src/resume-tailor.js --interactive');
    console.log('    node src/resume-tailor.js --jd-file jd.txt --company "Skechers" --title "UX Designer"\n');
    return;
  }

  let jobDescription = '', companyName = 'Company', jobTitle = 'Role';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--jd-file' && args[i + 1]) jobDescription = fs.readFileSync(args[++i], 'utf8');
    if (args[i] === '--company' && args[i + 1]) companyName = args[++i];
    if (args[i] === '--title' && args[i + 1]) jobTitle = args[++i];
    if (args[i] === '--interactive') {
      const readline = require('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      companyName = await new Promise(r => rl.question(chalk.cyan('  Company name: '), r));
      jobTitle = await new Promise(r => rl.question(chalk.cyan('  Job title: '), r));
      console.log(chalk.cyan('  Paste job description below (press Enter twice when done):\n'));
      const lines = [];
      let emptyCount = 0;
      jobDescription = await new Promise(resolve => {
        rl.on('line', line => {
          if (!line.trim()) { emptyCount++; if (emptyCount >= 3) { rl.close(); resolve(lines.join('\n')); return; } }
          else emptyCount = 0;
          lines.push(line);
        });
      });
    }
  }

  if (!jobDescription.trim()) { console.log(chalk.red('  No JD provided. Use --jd-file or --interactive')); return; }
  await tailorResume(jobDescription, companyName, jobTitle);
}

main().catch(function(err) { console.error(chalk.red('Error: ' + err.message)); process.exit(1); });
module.exports = { tailorResume };
