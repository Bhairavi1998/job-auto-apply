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

      if (cleanText === cleanOrig || cleanText.includes(cleanOrig) || cleanOrig.includes(cleanText)) {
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
        if (cleanText.substring(0, 30) === cleanOrig.substring(0, 30)) {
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

  const jdLower = jobDescription.toLowerCase();
  const masterKeywords = [
    'end-to-end design','end-to-end','product designer','product design','customer experiences',
    'consumer products','visual design','interaction design','interaction quality',
    'figma','design systems','component-based','interactive prototypes','high-fidelity',
    'production-ready specs','design documentation','cross-functional','cross-functional collaboration',
    'experimentation','a/b testing','data-driven','data-driven decision-making','data-driven insights',
    'user-centered','user-centered design','usability','usability testing',
    'e-commerce','marketplace','multi-stakeholder','motion design','motion graphics','animation',
    'wireframes','wireframing','prototyping','rapid prototyping',
    'user research','qualitative','quantitative','insights','storytelling',
    'agile','iterative','iterative design','accessibility','wcag','responsive design',
    'problem solving','craft','design quality','design craft',
    'collaboration','collaborative','communication skills','portfolio',
    'enterprise','partner','stakeholder','checkout','browse','search','cart','discovery',
    'user flows','task flows','journey mapping','design thinking','information architecture',
    'personas','heuristic evaluation','competitive audit','scope','trade-offs',
    'technical feasibility','business objectives','fast-paced','ship','launch',
    'define problems','explore solutions','design critique','presentations','present'
  ];
  const jdKeywords = masterKeywords.filter(k => jdLower.includes(k));
  const resumeLower = resumeText.toLowerCase();
  const missingKeywords = jdKeywords.filter(k => !resumeLower.includes(k));

  // Build per-line character counts for the prompt
  const resumeLines = resumeText.split('\n').filter(l => l.trim().length > 0);
  const lineLengths = resumeLines.map((l, i) => `Line ${i + 1} (${l.trim().length} chars): ${l.trim().substring(0, 60)}...`);

  console.log(chalk.cyan('  JD has ' + jdKeywords.length + ' key terms, ' + missingKeywords.length + ' missing from resume'));
  console.log(chalk.cyan('  Generating tailored resume with Gemini 2.5 Flash...'));

  const prompt = `You are an ELITE ATS resume optimizer. TARGET: 90-95% keyword match.

TASK: Rewrite this resume to match the job description. Output the FULL resume text.

MISSING KEYWORDS THAT MUST ALL APPEAR IN OUTPUT:
${missingKeywords.map(k => '- ' + k).join('\n')}

STRICT CHARACTER RULES — every bullet must look visually clean:
- ONE LINE bullet = 100-125 chars (fills one line, no overflow)
- 1.5 LINE bullet = 146-185 chars (fills line 1 fully + fills half of line 2 cleanly)
- DANGER ZONE = 126-145 chars (line 1 full + 1-2 dangling words on line 2 = UGLY, NEVER do this)

EXACT RANGES PER BULLET:

HIGHLIGHTS:
- Point 1: 100-117 chars (one line)
- Point 2: 100-120 chars (one line)

WORK EXPERIENCE:
EdPlus: 1. 100-118 chars | 2. 160-176 chars | 3. 100-123 chars
HiMER Lab: 1. 170-185 chars | 2. 160-172 chars | 3. 100-115 chars | 4. 100-119 chars | 5. 146-155 chars
Parallel Learning: 1. 155-164 chars | 2. 160-176 chars | 3. 100-124 chars | 4. 100-131 chars | 5. 100-122 chars
Shree Media: 1. 155-169 chars | 2. 146-153 chars | 3. 100-123 chars
Digipplus: 1. 100-123 chars | 2. 100-122 chars | 3. 100-121 chars

SKILLS:
- Software Proficiency: DO NOT change tools. Only reorder to put JD-relevant tools first.
- AI tools: DO NOT change. Keep exactly as-is.
- Programming tools: DO NOT change. Keep exactly as-is.
- Core Competencies: ONLY line that can be modified. Add missing JD keywords here. 150-188 chars.

EDUCATION: DO NOT change. Keep exactly as-is.

PROJECTS:
Next-Gen Vehicle UI/UX: 1. 146-155 chars | 2. 160-170 chars | 3. 146-155 chars
Aetherion Gaming Website: 1. 146-155 chars | 2. 170-186 chars | 3. 160-174 chars
Project titles: DO NOT change.

CONTENT RULES:
1. Output the COMPLETE resume - every section, every bullet
2. Keep EXACT same structure: Name, Contact, HIGHLIGHTS, WORK EXPERIENCE, SKILLS, EDUCATION, PROJECTS
3. DO NOT change: Name, contact info, company names, dates, job titles, education, project titles
4. REWRITE bullet points to include JD keywords - match the line lengths above
5. "one line" = ~100-130 characters. "1.5 lines" = ~150-185 characters. Match the original [charCount].
6. SWAP words for JD keywords - do not shorten or lengthen sentences
7. DO NOT fabricate experience - REPHRASE using JD exact terminology
8. Every keyword from the MISSING list MUST appear at least once
9. Use the JD EXACT phrases, not synonyms
10. Output ONLY the resume text. No markdown, no ## headers, no explanations.
11. Keep the EXACT same number of lines/bullets as the original resume.

CURRENT RESUME (number in brackets = target character count for that line):
---
${resumeLines.map(l => '[' + l.trim().length + '] ' + l.trim()).join('\n')}
---

JOB DESCRIPTION:
---
${jobDescription}
---

Output the FULL tailored resume now. Plain text only. Same line count and order as original.`;

  const tailored = await callLLM(prompt);
  if (!tailored) { console.log(chalk.red('  Failed to generate')); return null; }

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

    if (isOneLine && tailLen > origLen + 5) {
      // Too long for one line — would overflow. Revert to original.
      tailLines[i] = origLines[i];
      enforced++;
    } else if (isOneAndHalf && tailLen >= 126 && tailLen <= 145) {
      // In danger zone — would have dangling words. Revert to original.
      tailLines[i] = origLines[i];
      enforced++;
    } else if (tailLen > origLen + 10) {
      // Any bullet more than 10 chars longer — risky. Revert.
      tailLines[i] = origLines[i];
      enforced++;
    }
  }

  if (enforced > 0) {
    console.log(chalk.yellow('  Reverted ' + enforced + ' bullet(s) that would break formatting'));
  }

  const enforcedTailored = tailLines.join('\n');

  const tailoredLower = enforcedTailored.toLowerCase();
  const matched = jdKeywords.filter(k => tailoredLower.includes(k));
  const matchPct = Math.round((matched.length / jdKeywords.length) * 100);
  const stillMissing = jdKeywords.filter(k => !tailoredLower.includes(k));

  console.log(chalk.green('  Match: ' + matchPct + '% (' + matched.length + '/' + jdKeywords.length + ' keywords)'));
  if (stillMissing.length > 0) {
    console.log(chalk.gray('  Still missing: ' + stillMissing.join(', ')));
  }

  // Output only DOCX — using original template with text replaced
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = (companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_') + '_' + (jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_');
  const docxPath = path.join(OUTPUT_DIR, safeName + '_Resume.docx');

  console.log(chalk.cyan('  Applying changes to your original resume template...'));
  await createTailoredDocx(resumeText, enforcedTailored, docxPath);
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
  console.log(chalk.white('  Match:      ' + matchPct + '% (' + matched.length + '/' + jdKeywords.length + ' keywords)'));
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
          if (!line.trim()) { emptyCount++; if (emptyCount >= 2) { rl.close(); resolve(lines.join('\n')); return; } }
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
