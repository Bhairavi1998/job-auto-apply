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

// ── Replace content in a mixed-format paragraph, preserving bold label ───────
// For lines like "**Software Proficiency** – Figma, Sketch, ..."
// Keeps the bold run untouched, replaces text only in non-bold runs

function replaceNonBoldContent(pXml, newContent) {
  // Find all non-bold text tags by scanning runs
  const nonBoldTextTags = [];
  const runRegex = /<w:r[ >][\s\S]*?<\/w:r>/g;
  let runMatch;
  while ((runMatch = runRegex.exec(pXml)) !== null) {
    const runXml = runMatch[0];
    const runStart = runMatch.index;
    const isBold = /<w:b\/>/.test(runXml) || /<w:b w:val="true"/.test(runXml);
    if (isBold) continue;
    // Find text tags inside this non-bold run
    const tRegex = /(<w:t[^>]*>)([^<]*)(<\/w:t>)/g;
    let tMatch;
    while ((tMatch = tRegex.exec(runXml)) !== null) {
      nonBoldTextTags.push({
        full: tMatch[0],
        open: tMatch[1],
        text: tMatch[2],
        close: tMatch[3],
        index: runStart + tMatch.index,
      });
    }
  }

  if (nonBoldTextTags.length === 0) return pXml; // No non-bold runs, can't replace

  const escaped = newContent.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Put all new content in the first non-bold text tag, empty the rest
  let result = pXml;
  for (let i = nonBoldTextTags.length - 1; i >= 0; i--) {
    const tag = nonBoldTextTags[i];
    const replacement = i === 0 ? tag.open + escaped + tag.close : tag.open + tag.close;
    result = result.substring(0, tag.index) + replacement + result.substring(tag.index + tag.full.length);
  }
  return result;
}

// Extract bold label text from a mixed-format paragraph (e.g. "Software Proficiency")
function getBoldLabel(pXml) {
  const runRegex = /<w:r[ >][\s\S]*?<\/w:r>/g;
  let m;
  while ((m = runRegex.exec(pXml)) !== null) {
    const runXml = m[0];
    const isBold = /<w:b\/>/.test(runXml) || /<w:b w:val="true"/.test(runXml);
    if (!isBold) continue;
    const texts = runXml.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || [];
    const label = texts.map(t => t.replace(/<[^>]+>/g, '')).join('');
    if (label.trim()) return label.trim();
  }
  return null;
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
        let newPxml;
        if (hasMixedFormatting(para.xml)) {
          // Mixed format (bold label + content) — preserve the bold label, replace only the content
          const boldLabel = getBoldLabel(para.xml);
          let contentOnly = newLine;
          if (boldLabel && newLine.startsWith(boldLabel)) {
            contentOnly = newLine.substring(boldLabel.length); // Strip duplicate label from user's paste
          }
          newPxml = replaceNonBoldContent(para.xml, contentOnly);
        } else {
          newPxml = replaceParagraphText(para.xml, newLine);
        }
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
          let newPxml;
          if (hasMixedFormatting(para.xml)) {
            const boldLabel = getBoldLabel(para.xml);
            let contentOnly = newLine;
            if (boldLabel && newLine.startsWith(boldLabel)) {
              contentOnly = newLine.substring(boldLabel.length);
            }
            newPxml = replaceNonBoldContent(para.xml, contentOnly);
          } else {
            newPxml = replaceParagraphText(para.xml, newLine);
          }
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
  // Word-boundary check for initial missing keywords (not substring)
  function wordBoundaryMatch(term, txt) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('\\b' + escaped + '\\b', 'i').test(txt);
  }
  const missingKeywords = jdKeywords.filter(k => !wordBoundaryMatch(k, resumeLower));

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

  const prompt = `You are an expert ATS resume optimizer. Your goal: make this resume score 92%+ against the job description.

═══════════════════════════════════════════════════════════
SKILLS.MD RULES (MANDATORY — character counts must match):
═══════════════════════════════════════════════════════════
${skillsRules}
═══════════════════════════════════════════════════════════

ACTUAL CHARACTER COUNTS PER LINE (your replacements MUST match these):
${lineLengths.join('\n')}

KEYWORDS MISSING FROM RESUME:
${missingKeywords.map(k => '- ' + k).join('\n')}

JOB DESCRIPTION:
---
${jobDescription}
---

RESUME:
---
${resumeLines.join('\n')}
---

YOUR TASK: Rewrite bullet points to maximize keyword match with the JD. Return JSON replacements.

STRATEGY (do ALL of these):
1. REWRITE Highlights lines to lead with the most JD-relevant experience. Foreground skills the JD cares about.
2. REWRITE bullet points to foreground JD-relevant activities. If a bullet mentions both relevant and irrelevant work, expand the relevant part and compress the irrelevant part.
3. REPLACE irrelevant technical terms with JD-relevant ones. E.g., if the JD is for UX Research, replace "texture baking" → "research synthesis", "UV mapping" → "affinity mapping". Keep the sentence natural.
4. REWRITE Core Competencies COMPLETELY to list skills from the JD. Drop design-only keywords and add research/role-specific keywords.
5. Keep what's already relevant — if a bullet already matches the JD well, don't change it.

HARD RULES:
1. NEVER change: name, contact info, company names, dates, job titles, education, project titles.
2. DO NOT touch: Software Proficiency, AI tools, Programming tools lines.
3. The "old" field must be EXACT text from the resume (character for character).
4. The "new" field MUST be SAME character count or SHORTER than "old". Count carefully. NEVER longer.
5. Every rewritten sentence must be grammatically correct and read naturally.
6. Each bullet MUST stay at the EXACT character count from SKILLS.md. Adjust filler words to hit the count.
7. Return ONLY valid JSON array. No markdown, no explanation.

Example:
[
  {"old": "Executed UV mapping, texture baking, and lighting setups for photorealistic renders", "new": "Conducted user interviews, surveys, and card sorting to validate design decisions"},
  {"old": "Core Competencies – Interaction Design, Information Architecture", "new": "Core Competencies – User Research, Usability Testing, Research Synthesis"}
]

Return ONLY the JSON array.`;

  const response = await callLLM(prompt);
  if (!response) { console.log(chalk.red('  Failed to generate')); return null; }

  // Parse JSON replacements
  let replacements = [];
  try {
    let cleaned = response.trim();
    if (cleaned.startsWith('\`\`\`')) cleaned = cleaned.replace(/^\`\`\`[a-z]*\\n?/, '').replace(/\\n?\`\`\`$/, '');
    replacements = JSON.parse(cleaned);
  } catch (e) {
    console.log(chalk.yellow('  AI returned non-JSON. Trying to extract JSON...'));
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try { replacements = JSON.parse(jsonMatch[0]); }
      catch (e2) { console.log(chalk.red('  Could not parse response')); return null; }
    }
  }

  console.log(chalk.cyan('  AI suggested ' + replacements.length + ' keyword swaps'));

  // Apply replacements — only reject if new text is longer than old (char count violation)
  let tailored = resumeText;
  let appliedCount = 0;
  let rejectedCount = 0;
  for (const rep of replacements) {
    if (!rep.old || !rep.new || rep.old === rep.new) continue;
    if (rep.new.length > rep.old.length) {
      console.log(chalk.yellow(`  Rejected (+${rep.new.length - rep.old.length} chars): "${rep.new.substring(0, 60)}..."`));
      rejectedCount++;
      continue;
    }
    if (tailored.includes(rep.old)) {
      tailored = tailored.replace(rep.old, rep.new);
      appliedCount++;
    }
  }
  if (rejectedCount > 0) console.log(chalk.yellow(`  Rejected ${rejectedCount} swaps that violated SKILLS.md rules`));
  console.log(chalk.cyan('  Applied ' + appliedCount + '/' + replacements.length + ' swaps'));

  // ── Enforce line lengths: no line can exceed its original length ───────────
  const origLines = resumeText.split('\n');
  let tailLines = tailored.split('\n');
  let trimmed = 0;

  for (let i = 0; i < Math.min(origLines.length, tailLines.length); i++) {
    const origLen = origLines[i].trim().length;
    const tailLen = tailLines[i].trim().length;

    // Only check bullet lines (>40 chars)
    if (origLen < 40) continue;

    // If tailored line is longer than original, trim it
    if (tailLen > origLen) {
      let cut = tailLines[i].trim().substring(0, origLen);
      const lastSpace = cut.lastIndexOf(' ');
      if (lastSpace > origLen - 15) cut = cut.substring(0, lastSpace);
      tailLines[i] = tailLines[i].startsWith(' ') ? ' ' + cut : cut;
      trimmed++;
    }
  }

  if (trimmed > 0) {
    console.log(chalk.yellow('  Trimmed ' + trimmed + ' line(s) to prevent overflow'));
    tailored = tailLines.join('\n');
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
    // Word-boundary matching — prevents "ui" matching "build", "design" matching "designer"
    function wordMatch(term, txt) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('\\b' + escaped + '\\b', 'i').test(txt);
    }
    if (wordMatch(keyword, text)) return true;
    const syns = synonyms[keyword] || [];
    for (const syn of syns) { if (wordMatch(syn, text)) return true; }
    return false;
  }

  // ── Add ALL remaining missing keywords to Core Competencies ────────────────
  const tailoredLower2 = tailored.toLowerCase();
  const trulyMissing = jdKeywords.filter(k => !atsMatch(k, tailoredLower2));

  if (trulyMissing.length > 0) {
    const ccMatch = tailored.match(/Core Competencies[^\n]*/);
    if (ccMatch) {
      const ccLine = ccMatch[0];
      const toAdd = trulyMissing.filter(k => !wordBoundaryMatch(k, ccLine.toLowerCase()));
      if (toAdd.length > 0) {
        const formatted = toAdd.map(k => k.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '));
        const newCC = ccLine + ', ' + formatted.join(', ');
        tailored = tailored.replace(ccLine, newCC);
        console.log(chalk.cyan('  Added ' + toAdd.length + ' missing keywords to Core Competencies'));
      }
    }
  }

  const enforcedTailored = tailored;

  // ── Score locally — weighted: bullets=1.0, CC-only=0.5 (no API call) ──────
  console.log(chalk.cyan('  Scoring locally (no API)...'));
  const bulletText = enforcedTailored.toLowerCase().split('\n').filter(l => !l.includes('core competencies')).join('\n');
  const fullText = enforcedTailored.toLowerCase();
  const matched = [], missing = [];
  let weightedScore = 0;
  for (const kw of jdKeywords) {
    if (atsMatch(kw, bulletText)) {
      matched.push(kw);
      weightedScore += 1.0;
    } else if (atsMatch(kw, fullText)) {
      matched.push(kw);
      weightedScore += 0.5;
    } else {
      missing.push(kw);
    }
  }
  const total = jdKeywords.length;
  const matchPct = total > 0 ? Math.round((weightedScore / total) * 100) : 0;
  const inBullets = jdKeywords.filter(k => atsMatch(k, bulletText)).length;
  const inCCOnly = matched.length - inBullets;
  const stillMissing = missing;
  const atsVerdict = `${inBullets} in bullets + ${inCCOnly} in CC = ${matched.length}/${total} matched`;

  // Output DOCX with final tailored resume
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = (companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_') + '_' + (jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_');
  const docxPath = path.join(OUTPUT_DIR, safeName + '_Resume.docx');

  console.log(chalk.cyan('  Applying changes to your original resume template...'));
  await createTailoredDocx(resumeText, enforcedTailored, docxPath);

  // Show what changed (compare with blank lines preserved so line numbers align)
  const finalAllLines = enforcedTailored.split('\n');
  const changes = [];
  for (let i = 0; i < Math.min(origLines.length, finalAllLines.length); i++) {
    if (origLines[i].trim() !== finalAllLines[i].trim() && origLines[i].trim().length > 0) {
      changes.push({ line: i + 1, before: origLines[i].trim(), after: finalAllLines[i].trim() });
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
  if (stillMissing.length > 0 && matchPct < 92) {
    console.log(chalk.gray('  Missing:    ' + stillMissing.slice(0, 10).join(', ') + (stillMissing.length > 10 ? '...' : '')));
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

// ── LOCAL MODE: Zero API calls, pure rule-based ────────────────────────────

function generateVariants(word) {
  const w = word.toLowerCase().trim();
  const variants = new Set([w]);
  if (w.endsWith('e')) {
    variants.add(w + 'd'); variants.add(w.slice(0, -1) + 'ing'); variants.add(w + 'r'); variants.add(w + 's');
  } else if (w.endsWith('y')) {
    variants.add(w.slice(0, -1) + 'ies'); variants.add(w.slice(0, -1) + 'ied');
  } else {
    variants.add(w + 'ing'); variants.add(w + 'ed'); variants.add(w + 'er'); variants.add(w + 's');
    variants.add(w + 'ion'); variants.add(w + 'tion'); variants.add(w + 'ive'); variants.add(w + 'ment');
  }
  const suffixes = ['ing', 'tion', 'sion', 'ment', 'ive', 'ity', 'able', 'ful', 'ness', 'er', 'or', 'ed', 'es', 's', 'ly'];
  for (const suf of suffixes) {
    if (w.endsWith(suf) && w.length > suf.length + 2) {
      const stem = w.slice(0, -suf.length);
      variants.add(stem); variants.add(stem + 'ing'); variants.add(stem + 'ed');
      variants.add(stem + 'er'); variants.add(stem + 's'); variants.add(stem + 'ion');
      variants.add(stem + 'tion'); variants.add(stem + 'ive'); variants.add(stem + 'e');
    }
  }
  if (w.includes('-')) variants.add(w.replace(/-/g, ' '));
  if (w.includes(' ')) variants.add(w.replace(/ /g, '-'));
  return [...variants].filter(v => v.length > 2);
}

async function tailorResumeLocal(jobDescription, companyName, jobTitle) {
  console.log(chalk.cyan('\n  ┌─────────────────────────────────────────┐'));
  console.log(chalk.cyan('  │  LOCAL MODE — Zero API calls            │'));
  console.log(chalk.cyan('  └─────────────────────────────────────────┘'));

  console.log(chalk.cyan('\n  Reading your resume...'));
  const resumeText = await getResumeText();
  const normalizeText = (t) => t.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
  const jdLower = normalizeText(jobDescription).toLowerCase();
  const resumeLower = normalizeText(resumeText).toLowerCase();

  // Extract keywords from JD
  const extractedPhrases = new Set();
  const phrasePatterns = [
    /\b(figma|sketch|adobe xd|jira|miro|invision|zeplin|framer|after effects|blender|unreal engine|unity)\b/gi,
    /\b(ux design(?:er)?|ui design(?:er)?|product design(?:er)?|interaction design(?:er)?|visual design(?:er)?|motion design)\b/gi,
    /\b(user[- ]centered design|design thinking|information architecture|design systems?|style guides?)\b/gi,
    /\b(wireframes?|wireframing|prototyp(?:es?|ing)|rapid prototyping|high[- ]fidelity|mockups?|user flows?)\b/gi,
    /\b(usability testing|a\/b testing|user research|heuristic evaluation|design critiques?)\b/gi,
    /\b(responsive design|accessibility|wcag|inclusive design)\b/gi,
    /\b(agile|scrum|iterative|design sprints?|cross[- ]functional|end[- ]to[- ]end)\b/gi,
    /\b(data[- ]driven|qualitative|quantitative|analytics|experimentation)\b/gi,
    /\b(collaborat(?:e|ion|ive)|communicat(?:e|ion)|present(?:ation)?s?|stakeholder|mentor(?:ship|ing)?)\b/gi,
    /\b(problem[- ]solving|attention to detail|leadership|strategic thinking)\b/gi,
    /\b(e[- ]?commerce|marketplace|customer (?:experience|journey)|conversion|brand|enterprise)\b/gi,
    /\b(product lifecycle|shipped? (?:features?|products?)|deploy(?:ment)?|launch)\b/gi,
    /\b(html|css|react|swift|python|javascript|api|ai|machine learning)\b/gi,
    /\b(interaction models?|technical constraints?|business (?:goals|objectives))\b/gi,
    /\b(design documentation|production[- ]ready|component[- ]based|content hierarchy)\b/gi,
    /\b(human[- ]centered|human[- ]computer interaction)\b/gi,
    /\b(design process|design principles?|design patterns?)\b/gi,
    /\b(service design|conceptual design|systems thinking)\b/gi,
    /\b(interviews?|surveys?|diary stud(?:y|ies)|card sorting|affinity (?:map(?:ping)?|diagram(?:ming)?))\b/gi,
    /\b(thematic analysis|research synthesis|research plan(?:s|ning)?|research report(?:s|ing)?)\b/gi,
    /\b(participant recruitment|moderat(?:e|ing|ion)|ethnograph(?:y|ic))\b/gi,
    /\b(competitive analysis|benchmark(?:ing)?|contextual inquiry)\b/gi,
    /\b(persona(?:s)?|journey map(?:s|ping)?|empathy map(?:s|ping)?|storyboard(?:s|ing)?)\b/gi,
    /\b(cognitive walkthrough|tree testing|first[- ]click testing)\b/gi,
    /\b(sus|system usability scale|ueq|task completion|success rate)\b/gi,
    /\b(mixed[- ]methods|triangulat(?:e|ion))\b/gi,
    /\b(internal documentation|documentation|research ops)\b/gi,
    /\b(psychology|cognitive science|behavioral science)\b/gi,
    /\b(roadmap(?:s)?|okr(?:s)?|kpi(?:s)?|metrics|roi)\b/gi,
    /\b(prioriti(?:ze|zation)|backlog|sprint(?:s)?|retrospective(?:s)?)\b/gi,
  ];

  for (const pattern of phrasePatterns) {
    let m;
    while ((m = pattern.exec(jdLower)) !== null) {
      extractedPhrases.add(m[0].toLowerCase().trim());
    }
  }
  if (jobTitle) extractedPhrases.add(jobTitle.toLowerCase());

  const junk = new Set(['the','and','for','with','that','this','from','into','also','will','have','been',
    'across','where','their','about','your','when','what','which','they','than','each',
    'between','through','during','before','after','within','using','based','related']);

  const jdKeywords = [...extractedPhrases].filter(k => {
    if (k.length < 3 || k.includes(',')) return false;
    const words = k.split(/\s+/);
    return !(words.every(w => junk.has(w)) || (words.length === 1 && junk.has(words[0])));
  });

  console.log(chalk.cyan('  Extracted ' + jdKeywords.length + ' keywords from JD'));

  // Word-boundary matching
  function wordBound(term, txt) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('\\b' + escaped + '\\b', 'i').test(txt);
  }

  const synonymTable = {
    'prototyping': ['prototype', 'prototypes', 'prototyped'],
    'prototype': ['prototyping', 'prototypes'],
    'wireframing': ['wireframes', 'wireframe'],
    'wireframes': ['wireframing', 'wireframe'],
    'collaborate': ['collaboration', 'collaborative', 'collaborating', 'collaborated'],
    'collaboration': ['collaborate', 'collaborative', 'collaborating', 'collaborated'],
    'collaborative': ['collaborate', 'collaboration'],
    'communicate': ['communication', 'communicating'],
    'communication': ['communicate', 'communicating'],
    'iterate': ['iterative', 'iterating', 'iteration'],
    'iterative': ['iterate', 'iterating'],
    'user-centered': ['user centered', 'human-centered', 'human centered'],
    'human-centered': ['human centered', 'user-centered', 'user centered'],
    'usability testing': ['usability test', 'user testing'],
    'user research': ['user researcher', 'ux research'],
    'design systems': ['design system', 'component library'],
    'cross-functional': ['cross functional', 'multidisciplinary'],
    'end-to-end': ['end to end', 'full lifecycle'],
    'stakeholder': ['stakeholders'],
    'accessibility': ['accessible', 'wcag', 'inclusive'],
    'persona': ['personas'],
    'personas': ['persona'],
    'interviews': ['interview', 'interviewing'],
    'interview': ['interviews'],
    'surveys': ['survey'],
    'survey': ['surveys'],
    'documentation': ['documenting', 'documented'],
    'analytics': ['analytical', 'analysis'],
    'analysis': ['analytics', 'analyze'],
    'human-computer interaction': ['hci', 'human computer interaction'],
  };

  function localMatch(keyword, text) {
    if (wordBound(keyword, text)) return true;
    const syns = synonymTable[keyword] || [];
    for (const syn of syns) { if (wordBound(syn, text)) return true; }
    return false;
  }

  // Swap word forms in resume to match JD's exact wording
  let tailored = resumeText;
  let swapCount = 0;
  for (const jdKw of jdKeywords) {
    if (localMatch(jdKw, tailored.toLowerCase())) continue;
    const jdVariants = generateVariants(jdKw);
    for (const variant of jdVariants) {
      if (wordBound(variant, resumeLower) && variant !== jdKw) {
        const regex = new RegExp('\\b' + variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
        const match = tailored.match(regex);
        if (match && match[0] && Math.abs(match[0].length - jdKw.length) <= 10) {
          let replacement = jdKw;
          if (match[0][0] === match[0][0].toUpperCase()) {
            replacement = replacement.charAt(0).toUpperCase() + replacement.slice(1);
          }
          tailored = tailored.replace(match[0], replacement);
          swapCount++;
          break;
        }
      }
    }
  }
  console.log(chalk.cyan('  Swapped ' + swapCount + ' word forms to match JD'));

  // First score bullets to find what's still missing
  const preCCText = tailored.toLowerCase().split('\n').filter(l => !l.includes('core competencies')).join('\n');
  const inBullets = [], notInBullets = [];
  for (const kw of jdKeywords) {
    (localMatch(kw, preCCText) ? inBullets : notInBullets).push(kw);
  }
  console.log(chalk.cyan('  ' + inBullets.length + '/' + jdKeywords.length + ' keywords already in bullets'));

  // Rewrite Core Competencies with ALL missing keywords (ATS counts skills sections)
  const ccMatch = tailored.match(/Core Competencies[^\n]*/);
  if (ccMatch) {
    const tools = new Set(['figma','sketch','adobe','jira','miro','blender','unity','react','python',
      'html','css','javascript','swift','after effects','unreal engine']);
    // Put missing keywords first, then keep any already-matched ones that are good skills
    const missingForCC = notInBullets.filter(k => k.length >= 3 && !tools.has(k));
    const existingSkills = inBullets.filter(k => k.length >= 4 && !tools.has(k)
      && !k.match(/^\d/) && k.split(/\s+/).length <= 3).slice(0, 8);
    const allCC = [...missingForCC, ...existingSkills];
    if (allCC.length > 0) {
      const formatted = allCC.map(k =>
        k.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
      );
      tailored = tailored.replace(ccMatch[0], 'Core Competencies – ' + formatted.join(', '));
      console.log(chalk.cyan('  Core Competencies: ' + missingForCC.length + ' missing + ' + existingSkills.length + ' existing keywords'));
    }
  }

  // Weighted scoring: bullets = 1.0, CC-only = 0.5 (ATS weighs context higher than skill lists)
  const bulletTextFinal = tailored.toLowerCase().split('\n').filter(l => !l.includes('core competencies')).join('\n');
  const fullText = tailored.toLowerCase();
  const matched = [], missing = [];
  let weightedScore = 0;
  for (const kw of jdKeywords) {
    if (localMatch(kw, bulletTextFinal)) {
      matched.push(kw);
      weightedScore += 1.0;  // Full weight — keyword in actual experience
    } else if (localMatch(kw, fullText)) {
      matched.push(kw);
      weightedScore += 0.5;  // Half weight — keyword only in Core Competencies
    } else {
      missing.push(kw);
    }
  }
  const total = jdKeywords.length;
  const matchPct = total > 0 ? Math.round((weightedScore / total) * 100) : 0;

  // Generate DOCX
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = (companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_') + '_' + (jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_');
  const docxPath = path.join(OUTPUT_DIR, safeName + '_Resume.docx');
  const origLines = resumeText.split('\n');
  console.log(chalk.cyan('  Applying changes to your original resume template...'));
  await createTailoredDocx(resumeText, tailored, docxPath);

  const finalAllLines = tailored.split('\n');
  const changes = [];
  for (let i = 0; i < Math.min(origLines.length, finalAllLines.length); i++) {
    if (origLines[i].trim() !== finalAllLines[i].trim() && origLines[i].trim().length > 0) {
      changes.push({ line: i + 1, before: origLines[i].trim(), after: finalAllLines[i].trim() });
    }
  }

  console.log(chalk.bold.green('\n  ══════════════════════════════════════════'));
  console.log(chalk.bold.green('  ✓ RESUME TAILORED (LOCAL MODE)'));
  console.log(chalk.bold.green('  ══════════════════════════════════════════'));
  console.log(chalk.white('  Company:    ' + companyName));
  console.log(chalk.white('  Job Title:  ' + jobTitle));
  console.log(chalk.white('  ATS Score:  ' + matchPct + '% (' + matched.length + '/' + total + ' keywords matched)'));
  console.log(chalk.white('  In Bullets: ' + inBullets.length + ' | Added to CC: ' + notInBullets.filter(k => localMatch(k, fullText)).length));
  console.log(chalk.white('  Swaps:      ' + swapCount + ' word forms matched to JD'));
  console.log(chalk.white('  Output:     ' + docxPath));
  if (missing.length > 0) {
    console.log(chalk.gray('  Missing:    ' + missing.slice(0, 10).join(', ') + (missing.length > 10 ? '...' : '')));
  }
  console.log(chalk.bold.green('  ══════════════════════════════════════════'));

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

// ── MANUAL MODE: User pastes each tailored bullet, we place them ────────────

async function tailorResumeManual() {
  console.log(chalk.cyan('\n  ┌─────────────────────────────────────────┐'));
  console.log(chalk.cyan('  │  MANUAL MODE — Section by section       │'));
  console.log(chalk.cyan('  └─────────────────────────────────────────┘\n'));

  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const prompt = (q) => new Promise(r => rl.question(q, r));

  // Ask for company and job title
  const companyName = (await prompt(chalk.cyan('  Company name: '))).trim() || 'Company';
  const jobTitle = (await prompt(chalk.cyan('  Job title: '))).trim() || 'Role';

  console.log(chalk.cyan('\n  Reading your resume...'));
  const resumeText = await getResumeText();
  const resumeLines = resumeText.split('\n');

  // ── Parse resume into sections ─────────────────────────────────────────
  // Find section boundaries by looking for markers
  const markers = [
    { name: 'Highlights',               start: /^HIGHLIGHTS$/i,               endBefore: /^WORK EXPERIENCE$/i },
    { name: 'EdPlus',                   start: /^EdPlus – Arizona State/i,    endBefore: /^HiMER Lab/i },
    { name: 'HiMER Lab',                start: /^HiMER Lab – Arizona/i,       endBefore: /^Parallel Learning/i },
    { name: 'Parallel Learning',        start: /^Parallel Learning/i,         endBefore: /^Shree Media/i },
    { name: 'Shree Media',              start: /^Shree Media/i,               endBefore: /^Digipplus/i },
    { name: 'Digipplus',                start: /^Digipplus/i,                 endBefore: /^SKILLS$/i },
    { name: 'Next-Gen Vehicle UI/UX',   start: /^Next-Gen Vehicle/i,          endBefore: /^Aetherion/i },
    { name: 'Aetherion Gaming Website', start: /^Aetherion/i,                 endBefore: /^\uFFFF$/ },
  ];

  // Build sections by scanning resumeLines
  const sections = [];
  for (const marker of markers) {
    const startIdx = resumeLines.findIndex(l => marker.start.test(l.trim()));
    if (startIdx < 0) continue;
    let endIdx = resumeLines.length;
    for (let i = startIdx + 1; i < resumeLines.length; i++) {
      if (marker.endBefore.test(resumeLines[i].trim())) { endIdx = i; break; }
    }
    // Collect bullet lines in this section (length > 40, skip company/role/project titles)
    const bullets = [];
    const skipLine = (t) =>
      /^(Graphic and Motion Assistant|Research Assistant|3D Animator|UI\/UX Intern|Graphic Design Intern)/.test(t) ||
      /^(Next-Gen Vehicle|Aetherion)/i.test(t) ||
      marker.start.test(t) ||
      t.length < 40;
    for (let i = startIdx; i < endIdx; i++) {
      const t = resumeLines[i].trim();
      if (skipLine(t)) continue;
      bullets.push({ index: i, text: t, maxChars: t.length });
    }
    if (bullets.length > 0) sections.push({ name: marker.name, bullets });
  }

  // Skills lines (one-liners, not bullets)
  const findSkillLine = (prefix) => {
    const idx = resumeLines.findIndex(l => l.trim().startsWith(prefix));
    return idx >= 0 ? resumeLines[idx].trim() : null;
  };
  const softProfLine = findSkillLine('Software Proficiency');
  const aiToolsLine = findSkillLine('AI tools');
  const progToolsLine = findSkillLine('Programming tools');
  const ccLine = findSkillLine('Core Competencies');

  console.log(chalk.cyan('  Found ' + sections.length + ' sections + Skills lines\n'));

  // ── Single paste of entire tailored resume ─────────────────────────────
  const allReplacements = [];

  console.log(chalk.bold.cyan('\n  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(chalk.bold.cyan('  PASTE YOUR ENTIRE TAILORED RESUME BELOW'));
  console.log(chalk.bold.cyan('  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(chalk.white('  Use section headers to tell me where each bullet goes.'));
  console.log(chalk.white('  Recognized headers (case-insensitive):'));
  console.log(chalk.gray('    HIGHLIGHTS'));
  console.log(chalk.gray('    EDPLUS         (or "EdPlus")'));
  console.log(chalk.gray('    HIMER          (or "HiMER Lab")'));
  console.log(chalk.gray('    PARALLEL       (or "Parallel Learning")'));
  console.log(chalk.gray('    SHREE          (or "Shree Media")'));
  console.log(chalk.gray('    DIGIPPLUS'));
  console.log(chalk.gray('    NEXT-GEN       (or "Next-Gen Vehicle")'));
  console.log(chalk.gray('    AETHERION'));
  console.log(chalk.gray('    SOFTWARE       (Software Proficiency line)'));
  console.log(chalk.gray('    AI TOOLS       (AI tools line)'));
  console.log(chalk.gray('    PROGRAMMING    (Programming tools line)'));
  console.log(chalk.gray('    CORE           (Core Competencies line)'));
  console.log(chalk.white('\n  Example:'));
  console.log(chalk.gray('    HIGHLIGHTS'));
  console.log(chalk.gray('    3+ years in UX research...'));
  console.log(chalk.gray('    Experience conducting interviews...'));
  console.log(chalk.gray('    EDPLUS'));
  console.log(chalk.gray('    Conducted user interviews and usability tests'));
  console.log(chalk.gray('    Synthesized research findings into design decisions'));
  console.log(chalk.gray('    Built responsive interfaces in React'));
  console.log(chalk.gray('    CORE'));
  console.log(chalk.gray('    Core Competencies – User Research, Usability Testing, ...'));
  console.log(chalk.bold.yellow('\n  Type END on its own line when finished.\n'));

  const pastedLines = [];
  await new Promise(resolve => {
    const listener = (line) => {
      if (line.trim().toUpperCase() === 'END') {
        rl.removeListener('line', listener);
        resolve();
      } else {
        pastedLines.push(line);
      }
    };
    rl.on('line', listener);
  });
  rl.close();

  // ── Map section header phrases to internal section names (EXACT match only) ───
  const headerExact = {
    'highlights':                            'Highlights',
    'edplus':                                'EdPlus',
    'edplus – arizona state university':     'EdPlus',
    'edplus - arizona state university':     'EdPlus',
    'himer':                                 'HiMER Lab',
    'himer lab':                             'HiMER Lab',
    'himer lab – arizona state university':  'HiMER Lab',
    'himer lab - arizona state university':  'HiMER Lab',
    'parallel':                              'Parallel Learning',
    'parallel learning':                     'Parallel Learning',
    'shree':                                 'Shree Media',
    'shree media':                           'Shree Media',
    'digipplus':                             'Digipplus',
    'next-gen':                              'Next-Gen Vehicle UI/UX',
    'nextgen':                               'Next-Gen Vehicle UI/UX',
    'next-gen vehicle':                      'Next-Gen Vehicle UI/UX',
    'next-gen vehicle ui/ux':                'Next-Gen Vehicle UI/UX',
    'aetherion':                             'Aetherion Gaming Website',
    'aetherion gaming website':              'Aetherion Gaming Website',
    'software':                              '__SOFTWARE__',
    'software proficiency':                  '__SOFTWARE__',
    'ai tools':                              '__AITOOLS__',
    'programming':                           '__PROGRAMMING__',
    'programming tools':                     '__PROGRAMMING__',
    'core':                                  '__CORE__',
    'core competencies':                     '__CORE__',
  };

  function detectHeader(line) {
    // Strip leading bullet markers and trailing punctuation to get clean header text
    const clean = line.trim()
      .replace(/^[•\-*▪●○■◆]+\s*/, '')
      .toLowerCase()
      .replace(/[:.\-–_]+$/, '')
      .trim();
    if (!clean) return null;
    // ONLY exact matches — no startsWith (too loose, matches bullets)
    if (headerExact[clean]) return headerExact[clean];
    return null;
  }

  function stripBulletMarker(line) {
    return line.replace(/^[•\-*▪●○■◆]+\s*/, '').replace(/^\d+[.)]\s+/, '').trim();
  }

  // ── Parse pasted content into buckets by section ──────────────────────
  const buckets = {}; // sectionName -> array of bullet strings
  let currentSection = null;
  for (const line of pastedLines) {
    const header = detectHeader(line);
    if (header) {
      currentSection = header;
      if (!buckets[currentSection]) buckets[currentSection] = [];
      console.log(chalk.gray('  → Detected header: ' + (header.startsWith('__') ? header.replace(/_/g, '') : header)));
      continue;
    }
    if (!currentSection) continue; // skip lines before any header
    const trimmed = stripBulletMarker(line);
    if (!trimmed) continue;
    buckets[currentSection].push(trimmed);
  }

  // ── Map bullets in each section to replacements ───────────────────────
  for (const section of sections) {
    const bullets = buckets[section.name];
    if (!bullets || bullets.length === 0) {
      console.log(chalk.gray('  ○ ' + section.name + ' — no bullets provided, kept original'));
      continue;
    }
    let bulletIdx = 0;
    for (const newText of bullets) {
      if (bulletIdx >= section.bullets.length) break;
      const bullet = section.bullets[bulletIdx];
      allReplacements.push({ label: section.name + ' #' + (bulletIdx + 1), old: bullet.text, new: newText, maxChars: bullet.maxChars });
      if (newText.length > bullet.maxChars) {
        console.log(chalk.yellow('    ⚠ ' + section.name + ' #' + (bulletIdx + 1) + ' is ' + newText.length + ' chars (original max: ' + bullet.maxChars + ') — may wrap'));
      }
      bulletIdx++;
    }
    console.log(chalk.green('  ✓ ' + section.name + ' — ' + bulletIdx + ' bullets collected'));
  }

  // ── Skills lines (each bucket has one line; take the first non-empty) ──
  const skillMap = [
    { key: '__SOFTWARE__',    label: 'Software Proficiency', current: softProfLine },
    { key: '__AITOOLS__',     label: 'AI tools',             current: aiToolsLine },
    { key: '__PROGRAMMING__', label: 'Programming tools',    current: progToolsLine },
    { key: '__CORE__',        label: 'Core Competencies',    current: ccLine },
  ];
  for (const skill of skillMap) {
    if (!skill.current) continue;
    const content = buckets[skill.key];
    if (!content || content.length === 0) {
      console.log(chalk.gray('  ○ ' + skill.label + ' — no content provided, kept original'));
      continue;
    }
    // Join all lines under this header (in case skill content wraps)
    const newLine = content.join(', ').trim();
    allReplacements.push({ label: skill.label, old: skill.current, new: newLine, maxChars: null });
    console.log(chalk.green('  ✓ ' + skill.label + ' — updated (' + newLine.length + ' chars)'));
  }

  if (allReplacements.length === 0) {
    console.log(chalk.yellow('\n  No changes made. Exiting.\n'));
    return null;
  }

  // Apply replacements
  let tailored = resumeText;
  let appliedCount = 0;
  let notFoundCount = 0;
  for (const rep of allReplacements) {
    if (tailored.includes(rep.old)) {
      tailored = tailored.replace(rep.old, rep.new);
      appliedCount++;
    } else {
      notFoundCount++;
      console.log(chalk.red('  ✗ Could not find in resume: ' + rep.label));
      console.log(chalk.gray('    Looking for: "' + rep.old.substring(0, 80) + '..."'));
    }
  }
  console.log(chalk.cyan('  Applied ' + appliedCount + '/' + allReplacements.length + ' replacements'));

  // Generate DOCX
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = companyName.replace(/[^a-zA-Z0-9]/g, '_') + '_' + jobTitle.replace(/[^a-zA-Z0-9]/g, '_');
  const docxPath = path.join(OUTPUT_DIR, safeName + '_Resume.docx');

  console.log(chalk.cyan('\n  Applying ' + allReplacements.length + ' changes to your resume template...'));
  await createTailoredDocx(resumeText, tailored, docxPath);

  console.log(chalk.bold.green('\n  ══════════════════════════════════════════'));
  console.log(chalk.bold.green('  ✓ RESUME GENERATED (MANUAL MODE)'));
  console.log(chalk.bold.green('  ══════════════════════════════════════════'));
  console.log(chalk.white('  Company:    ' + companyName));
  console.log(chalk.white('  Job Title:  ' + jobTitle));
  console.log(chalk.white('  Changes:    ' + allReplacements.length));
  console.log(chalk.white('  Output:     ' + docxPath));
  console.log(chalk.bold.green('  ══════════════════════════════════════════\n'));

  return { docxPath };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) {
    console.log('\n  Resume Tailor - Customize resume for each job\n');
    console.log('  Usage:');
    console.log('    node src/resume-tailor.js --manual --company "Delta" --title "UX Researcher"');
    console.log('    node src/resume-tailor.js --jd-file jd.txt --company "Delta" --title "UX Designer"');
    console.log('    node src/resume-tailor.js --local --jd-file jd.txt --company "Delta" --title "UX Designer"\n');
    console.log('  --manual   You paste each tailored bullet interactively (zero API, perfect control)');
    console.log('  --local    Rule-based matching (zero API, auto but ~57% score)');
    console.log('  (default)  1 API call per resume (Gemini/Groq) for deeper rewrites\n');
    return;
  }

  // Mode flags
  const useManual = args.includes('--manual');
  const useLocal = args.includes('--local');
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

  // Manual mode handles its own prompts for company/title
  if (useManual) {
    await tailorResumeManual();
    return;
  }

  if (!jobDescription.trim()) { console.log(chalk.red('  No JD provided. Use --jd-file, --interactive, or --manual')); return; }

  if (useLocal) {
    await tailorResumeLocal(jobDescription, companyName, jobTitle);
  } else {
    await tailorResume(jobDescription, companyName, jobTitle);
  }
}

main().catch(function(err) { console.error(chalk.red('Error: ' + err.message)); process.exit(1); });
module.exports = { tailorResume, tailorResumeLocal, tailorResumeManual };
