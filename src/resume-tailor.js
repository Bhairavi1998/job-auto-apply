'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const https = require('https');
const mammoth = require('mammoth');
const JSZip = require('jszip');
const chalk = require('chalk');

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const RESUME_PATH = path.join(__dirname, '..', 'resume', 'Bhairavi Jangale Resume.docx');
const OUTPUT_DIR = path.join(__dirname, '..', 'output', 'resumes');

// ── Gemini API call ─────────────────────────────────────────────────────────

function callLLM(prompt) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) return reject(new Error('GEMINI_API_KEY not set in .env'));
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
            reject(new Error('Gemini API error: ' + JSON.stringify(json).substring(0, 300)));
          }
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Gemini API timeout')); });
    req.write(body);
    req.end();
  });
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
  // SKIP paragraphs with mixed formatting (company+date, skills labels, education, etc.)
  let applied = 0, skippedMixed = 0;
  for (const para of [...origParas].reverse()) {
    const cleanText = para.text.replace(/\s+/g, ' ').trim();

    for (const [origLine, newLine] of replacementMap) {
      const cleanOrig = origLine.replace(/\s+/g, ' ').trim();

      if (cleanText === cleanOrig || cleanText.includes(cleanOrig) || cleanOrig.includes(cleanText)) {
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

  const resumeLines = resumeText.split('\n').filter(l => l.trim().length > 0);
  const resumeLower = resumeText.toLowerCase();

  // Single powerful API call — extract keywords + tailor in one shot
  console.log(chalk.cyan('  Tailoring resume with Gemini 2.5 Flash...'));

  const prompt = `You are a world-class resume writer AND ATS optimization expert. You must do TWO things in this response:

PART 1: First, analyze the job description and identify:
- The exact job title
- All hard skills, soft skills, tools, methodologies, and industry terms
- The top 15 must-have keywords that ATS will scan for

PART 2: Then, rewrite the resume so it scores 85%+ on Jobscan against this JD.

REWRITING RULES — YOU MUST REWRITE EVERY SINGLE BULLET POINT:
1. EVERY bullet point must be rewritten — not just 8, ALL of them (there are ~30 bullets)
2. HIGHLIGHTS: Completely rewrite to include the exact job title, years of experience, and top skills from the JD
3. Each bullet must start with a STRONG ACTION VERB from the JD (Design, Collaborate, Translate, Leverage, Own, Manage, Present, Contribute, Identify)
4. Each bullet must contain 2-3 keywords from the JD — swap out generic words for JD-specific terms
5. KEYWORD FREQUENCY: Important keywords (the job title, Figma, design systems, user flows, wireframes, prototyping, usability testing, A/B testing, cross-functional, eCommerce, etc.) must appear 2-3 times across the resume
6. QUANTIFY everything — keep existing metrics AND add more where possible
7. SKILLS Core Competencies: Add ALL JD keywords not covered in bullets here
8. Keep dates, company names, job titles, education, project titles EXACTLY the same
9. Each line must be approximately the same length as the original (within 15 characters)
10. DO NOT fabricate experience — REPHRASE using the JD's EXACT terminology
11. Output ONLY the resume text — no JSON, no markdown, no explanation, no "PART 1" header
12. Same number of lines, same order, same structure

CURRENT RESUME (number in brackets = target character count for that line):
---
${resumeLines.map(l => '[' + l.trim().length + '] ' + l.trim()).join('\n')}
---

JOB DESCRIPTION:
---
${jobDescription}
---

Output the FULL tailored resume now. Rewrite EVERY bullet. Plain text only.`;

  const tailored = await callLLM(prompt);
  if (!tailored) { console.log(chalk.red('  Failed to generate')); return null; }

  // ── ATS-realistic scoring ──────────────────────────────────────────────────
  const tailoredLower = tailored.toLowerCase();
  const jdLower = jobDescription.toLowerCase();

  // Extract important keywords/phrases directly from JD text
  // Focus on nouns, skills, tools, methodologies — what ATS actually scans
  const jdPhrases = new Set();
  const phrasePatterns = [
    // Tools & software
    /figma|sketch|jira|ga4|quantum metric|html\/css|html|css|adobe|after effects|blender|unreal/gi,
    // Skills & methodologies
    /ux design(?:er)?|ui design(?:er)?|product design(?:er)?|interaction design|visual design|motion design/gi,
    /user[- ]centered design|design thinking|information architecture|design systems?|style guides?/gi,
    /wireframes?|prototyp(?:es?|ing)|high[- ]fidelity|mockups?|user flows?|user research/gi,
    /usability testing|a\/b testing|analytics|cro|responsive design|accessibility/gi,
    /cross[- ]functional|agile|design critiques?|design process/gi,
    // Soft skills
    /collaborat(?:e|ion)|communicat(?:e|ion)|present(?:ation)?s?|problem[- ]solving|attention to detail/gi,
    /project management|mentorship|feedback|leadership/gi,
    // Industry terms
    /e[- ]?commerce|customer (?:journey|experience)|conversion rate|brand (?:loyalty|standards)/gi,
    /consumer[- ]facing|digital (?:experience|platform|product)|scalable solutions?/gi,
    /engagement|navigation|content hierarchy|shopping experience/gi
  ];

  for (const pattern of phrasePatterns) {
    let m;
    while ((m = pattern.exec(jdLower)) !== null) {
      jdPhrases.add(m[0].toLowerCase().trim());
    }
  }

  // Also add the job title
  const jobTitleLower = (jobTitle || '').toLowerCase();
  if (jobTitleLower) jdPhrases.add(jobTitleLower);

  const allKeywords = [...jdPhrases];
  const stillMissing = [];
  let matched = 0;

  for (const kw of allKeywords) {
    if (tailoredLower.includes(kw)) matched++;
    else stillMissing.push(kw);
  }

  // Check job title in highlights (bonus)
  const highlightsSection = tailoredLower.split('work experience')[0] || '';
  const titleInHighlights = highlightsSection.includes(jobTitleLower);

  // Calculate score with weighted categories
  const baseScore = allKeywords.length > 0 ? Math.round((matched / allKeywords.length) * 85) : 0;
  const titleBonus = titleInHighlights ? 10 : (tailoredLower.includes(jobTitleLower) ? 5 : 0);
  const matchPct = Math.min(100, baseScore + titleBonus);

  console.log(chalk.cyan('\n  ATS Score Analysis'));
  console.log(chalk.white('  ────────────────────────────────'));
  console.log(chalk.white('  Job Title in Highlights: ' + (titleInHighlights ? 'YES (+10)' : 'NO')));
  console.log(chalk.white('  Keywords matched:  ' + matched + '/' + allKeywords.length));
  console.log(chalk.white('  Keywords missing:  ' + stillMissing.length));
  console.log(chalk.bold.white('  ATS SCORE:         ' + matchPct + '%'));
  console.log(chalk.white('  ────────────────────────────────'));
  if (stillMissing.length > 0) {
    console.log(chalk.gray('  Missing: ' + [...new Set(stillMissing)].join(', ')));
  }

  // Output only DOCX — using original template with text replaced
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = (companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_') + '_' + (jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_');
  const docxPath = path.join(OUTPUT_DIR, safeName + '_Resume.docx');

  console.log(chalk.cyan('  Applying changes to your original resume template...'));
  await createTailoredDocx(resumeText, tailored, docxPath);
  // Show detailed summary
  console.log(chalk.bold.green('\n  ══════════════════════════════════════════'));
  console.log(chalk.bold.green('  ✓ RESUME TAILORED SUCCESSFULLY'));
  console.log(chalk.bold.green('  ══════════════════════════════════════════'));
  console.log(chalk.white('  Company:    ' + companyName));
  console.log(chalk.white('  Job Title:  ' + jobTitle));
  console.log(chalk.white('  Match:      ' + matchPct + '% (' + matched + '/' + allKeywords.length + ' keywords)'));
  console.log(chalk.white('  Output:     ' + docxPath));
  if (stillMissing.length > 0) {
    console.log(chalk.gray('  Missing:    ' + [...new Set(stillMissing)].join(', ')));
  }
  console.log(chalk.bold.green('  ══════════════════════════════════════════\n'));

  return { docxPath, matchPct };
}

// ── CLI ─────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) {
    console.log('\n  Resume Tailor - Customize resume for each job (90%+ ATS match)\n');
    console.log('  Usage:');
    console.log('    node src/resume-tailor.js --interactive');
    console.log('    node src/resume-tailor.js --jd-file jd.txt --company "Instacart" --title "Product Designer"\n');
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

  if (!jobDescription.trim()) { console.log(chalk.red('  No JD provided. Use --jd-file, or --interactive')); return; }
  await tailorResume(jobDescription, companyName, jobTitle);
}

main().catch(function(err) { console.error(chalk.red('Error: ' + err.message)); process.exit(1); });
module.exports = { tailorResume };
