'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const https = require('https');
const mammoth = require('mammoth');
const chalk = require('chalk');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, BorderStyle, TabStopPosition, TabStopType } = require('docx');

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const RESUME_PATH = path.join(__dirname, '..', 'resume', 'Bhairavi Jangale Resume.docx');
const OUTPUT_DIR = path.join(__dirname, '..', 'output', 'resumes');

// ── Groq API call ───────────────────────────────────────────────────────────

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
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Length': Buffer.byteLength(body)
      },
      timeout: 60000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.choices && json.choices[0] && json.choices[0].message) {
            resolve(json.choices[0].message.content);
          } else {
            reject(new Error('Groq: ' + JSON.stringify(json).substring(0, 300)));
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

// ── Gemini API call ─────────────────────────────────────────────────────────

function callGemini(prompt) {
  return new Promise((resolve, reject) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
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
      timeout: 60000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.candidates && json.candidates[0] && json.candidates[0].content) {
            resolve(json.candidates[0].content.parts[0].text);
          } else {
            reject(new Error('Gemini: ' + JSON.stringify(json).substring(0, 300)));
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

// ── Try Groq first, fall back to Gemini ─────────────────────────────────────

async function callLLM(prompt) {
  if (GROQ_API_KEY) {
    try { return await callGroq(prompt); }
    catch (e) { console.log(chalk.yellow(`  Groq failed: ${e.message.substring(0, 80)}`)); }
  }
  if (GEMINI_API_KEY) {
    console.log(chalk.cyan('  Trying Gemini...'));
    return await callGemini(prompt);
  }
  throw new Error('No API key available. Set GROQ_API_KEY or GEMINI_API_KEY in .env');
}

// ── Extract resume text ─────────────────────────────────────────────────────

async function getResumeText() {
  const result = await mammoth.extractRawText({ path: RESUME_PATH });
  return result.value;
}

// ── Build DOCX from tailored text ───────────────────────────────────────────

function buildDocx(tailoredText) {
  const lines = tailoredText.split('\n').map(l => l.trim()).filter(l => l);
  const children = [];

  // Helper: create a section heading with bottom border
  const sectionHeading = (text) => new Paragraph({
    children: [new TextRun({ text: text.toUpperCase(), bold: true, size: 22, font: 'Calibri' })],
    spacing: { before: 200, after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: '000000' } },
  });

  // Helper: bullet point
  const bullet = (text) => new Paragraph({
    children: [new TextRun({ text, size: 20, font: 'Calibri' })],
    spacing: { after: 30 },
    indent: { left: 200 },
    bullet: { level: 0 },
  });

  // Helper: normal text
  const normal = (text, opts = {}) => new Paragraph({
    children: [new TextRun({ text, size: 20, font: 'Calibri', ...opts })],
    spacing: { after: opts.after || 30 },
    alignment: opts.center ? AlignmentType.CENTER : AlignmentType.LEFT,
  });

  // Helper: job header (company + date on same line)
  const jobHeader = (company, date) => new Paragraph({
    children: [
      new TextRun({ text: company, bold: true, size: 20, font: 'Calibri' }),
      new TextRun({ text: '    ' + (date || ''), size: 20, font: 'Calibri', italics: true }),
    ],
    spacing: { before: 120, after: 20 },
  });

  const jobTitle = (title) => new Paragraph({
    children: [new TextRun({ text: title, italics: true, size: 20, font: 'Calibri' })],
    spacing: { after: 30 },
  });

  // Parse sections
  let currentSection = '';
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Name (first line)
    if (i === 0) {
      children.push(new Paragraph({
        children: [new TextRun({ text: line, bold: true, size: 32, font: 'Calibri' })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
      }));
      i++; continue;
    }

    // Contact line (contains @ or | or .com)
    if ((line.includes('@') || line.includes('linkedin.com') || line.includes('bhairavijangale.com')) && i <= 2) {
      children.push(new Paragraph({
        children: [new TextRun({ text: line, size: 18, font: 'Calibri', color: '0563C1' })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
      }));
      i++; continue;
    }

    // Section headers
    const sectionHeaders = ['HIGHLIGHTS', 'WORK EXPERIENCE', 'SKILLS', 'EDUCATION', 'PROJECTS'];
    if (sectionHeaders.includes(line.toUpperCase())) {
      currentSection = line.toUpperCase();
      children.push(sectionHeading(line));
      i++; continue;
    }

    // Inside HIGHLIGHTS
    if (currentSection === 'HIGHLIGHTS') {
      children.push(normal(line));
      i++; continue;
    }

    // Inside WORK EXPERIENCE
    if (currentSection === 'WORK EXPERIENCE') {
      // Check if this is a company line (contains dates like "Aug 2025", "Jan 2025", etc.)
      const dateMatch = line.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}/i);
      if (dateMatch) {
        const dateIdx = line.indexOf(dateMatch[0]);
        const company = line.substring(0, dateIdx).trim();
        const date = line.substring(dateIdx).trim();
        children.push(jobHeader(company, date));
        i++; continue;
      }
      // Job title line (short, no date, before bullets)
      if (line.length < 60 && !line.startsWith('-') && !line.startsWith('•') &&
          (line.includes('Assistant') || line.includes('Intern') || line.includes('Animator') ||
           line.includes('Designer') || line.includes('Researcher') || line.includes('Developer'))) {
        children.push(jobTitle(line));
        i++; continue;
      }
      // Bullet point
      children.push(bullet(line.replace(/^[-•]\s*/, '')));
      i++; continue;
    }

    // Inside SKILLS
    if (currentSection === 'SKILLS') {
      const dashIdx = line.indexOf('–');
      if (dashIdx > 0) {
        children.push(new Paragraph({
          children: [
            new TextRun({ text: line.substring(0, dashIdx + 1), bold: true, size: 20, font: 'Calibri' }),
            new TextRun({ text: line.substring(dashIdx + 1), size: 20, font: 'Calibri' }),
          ],
          spacing: { after: 30 },
        }));
      } else {
        children.push(normal(line));
      }
      i++; continue;
    }

    // Inside EDUCATION
    if (currentSection === 'EDUCATION') {
      children.push(normal(line));
      i++; continue;
    }

    // Inside PROJECTS
    if (currentSection === 'PROJECTS') {
      // Project title (short line, often bold)
      if (line.length < 100 && !line.startsWith('-') && !line.startsWith('•') &&
          (line.includes('UI/UX') || line.includes('Website') || line.includes('Project') ||
           line.includes('Vehicle') || line.includes('Gaming') || line.includes('Aetherion') ||
           line.includes('Next-Gen') || line.includes('[View'))) {
        children.push(new Paragraph({
          children: [new TextRun({ text: line, bold: true, size: 20, font: 'Calibri' })],
          spacing: { before: 100, after: 30 },
        }));
      } else {
        children.push(bullet(line.replace(/^[-•]\s*/, '')));
      }
      i++; continue;
    }

    // Default
    children.push(normal(line));
    i++;
  }

  return new Document({
    sections: [{
      properties: {
        page: {
          margin: { top: 500, bottom: 500, left: 600, right: 600 },
          size: { width: 12240, height: 15840 }, // Letter
        },
      },
      children,
    }],
  });
}

// ── Convert DOCX to PDF ─────────────────────────────────────────────────────

async function convertDocxToPdf(docxPath, pdfPath) {
  const result = await mammoth.convertToHtml({ path: docxPath });
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  @page { size: letter; margin: 0.5in 0.6in; }
  body { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; line-height: 1.35; color: #000; }
  p { margin: 2px 0; } strong { font-weight: bold; } em { font-style: italic; }
  ul { margin: 2px 0; padding-left: 18px; } li { margin: 1px 0; }
</style></head><body>${result.value}</body></html>`;

  try {
    const { getBrowser, closeBrowser } = require('./browser');
    const { browser, context, isLocalChrome } = await getBrowser({ requireLocalChrome: true, purpose: 'PDF generation' });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.pdf({ path: pdfPath, format: 'Letter', margin: { top: '0.5in', bottom: '0.5in', left: '0.6in', right: '0.6in' }, printBackground: true });
    await page.close();
    await closeBrowser(browser, isLocalChrome);
    return true;
  } catch (err) {
    console.log(chalk.yellow(`  PDF conversion failed: ${err.message}`));
    console.log(chalk.gray('  Open the DOCX and export as PDF from Word.'));
    return false;
  }
}

// ── Main ────────────────────────────────────────────────────────────────────

async function tailorResume(jobDescription, companyName, jobTitle) {
  if (!GROQ_API_KEY) { console.log(chalk.red('  GROQ_API_KEY not set in .env')); return null; }

  console.log(chalk.cyan('\n  Reading your resume...'));
  const resumeText = await getResumeText();

  // Extract JD keywords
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

  console.log(chalk.cyan(`  JD has ${jdKeywords.length} key terms, ${missingKeywords.length} missing from resume`));
  console.log(chalk.cyan('  Generating tailored resume with AI (targeting 90%+ match)...'));

  const prompt = `You are an ELITE ATS resume optimizer. TARGET: 90-95% keyword match.

TASK: Rewrite this resume to match the job description. Output the FULL resume text.

MISSING KEYWORDS THAT MUST ALL APPEAR IN OUTPUT:
${missingKeywords.map(k => '• ' + k).join('\n')}

RULES:
1. Output the COMPLETE resume — every section, every bullet
2. Keep EXACT same structure: Name, Contact, HIGHLIGHTS, WORK EXPERIENCE, SKILLS, EDUCATION, PROJECTS
3. Keep all dates, company names, job titles exactly the same
4. REWRITE every bullet point to pack in JD keywords (2-3 per bullet minimum)
5. COMPLETELY REWRITE highlights to mirror the JD's top requirements
6. In SKILLS Core Competencies — add ALL remaining missing keywords
7. DO NOT fabricate experience — REPHRASE using JD's exact terminology
8. Every keyword from the MISSING list MUST appear at least once
9. Use the JD's EXACT phrases: "production-ready specs" not "final specs", "design systems" not "component sets"
10. Add "portfolio" in highlights (bhairavijangale.com)
11. Add "communication skills" — presenting to stakeholders IS communication
12. Add "e-commerce" and "consumer products" where you worked on any product/web app
13. Add "enterprise" and "partner" — working with clients IS partnering with enterprise
14. Add "checkout, browse, search, cart" as examples of user flows you designed
15. Output ONLY the resume text. No markdown formatting, no headers like "## ", no explanations.
16. Use plain text with line breaks between sections.

CURRENT RESUME:
---
${resumeText}
---

JOB DESCRIPTION:
---
${jobDescription}
---

Output the FULL tailored resume now. Plain text only. No markdown.`;

  const tailored = await callLLM(prompt);

  if (!tailored) { console.log(chalk.red('  Failed to generate')); return null; }

  // Check match %
  const tailoredLower = tailored.toLowerCase();
  const matched = jdKeywords.filter(k => tailoredLower.includes(k));
  const matchPct = Math.round((matched.length / jdKeywords.length) * 100);
  const stillMissing = jdKeywords.filter(k => !tailoredLower.includes(k));

  console.log(chalk.cyan(`  Match: ${matchPct}% (${matched.length}/${jdKeywords.length} keywords)`));

  if (stillMissing.length > 0) {
    console.log(chalk.gray(`  Still missing: ${stillMissing.join(', ')}`));
  }

  // Build DOCX
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const safeName = `${(companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_')}_${(jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_')}`;
  const docxPath = path.join(OUTPUT_DIR, `${safeName}_Resume.docx`);
  const pdfPath = path.join(OUTPUT_DIR, `${safeName}_Resume.pdf`);
  const txtPath = path.join(OUTPUT_DIR, `${safeName}_Resume.txt`);

  console.log(chalk.cyan('  Building DOCX with your resume formatting...'));
  const doc = buildDocx(tailored);
  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(docxPath, buffer);
  fs.writeFileSync(txtPath, tailored, 'utf8');
  console.log(chalk.green(`  ✓ DOCX: ${docxPath}`));
  console.log(chalk.green(`  ✓ TXT:  ${txtPath}`));

  // Convert to PDF
  console.log(chalk.cyan('  Converting to PDF...'));
  await convertDocxToPdf(docxPath, pdfPath);

  return { docxPath, pdfPath, txtPath, matchPct };
}

// ── CLI ─────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) {
    console.log(`
  Resume Tailor — Customize resume for each job (90%+ ATS match)

  Usage:
    node src/resume-tailor.js --jd-file jd.txt --company "Instacart" --title "Product Designer"
    node src/resume-tailor.js --interactive
`);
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
      companyName = await new Promise(r => rl.question('  Company name: ', r));
      jobTitle = await new Promise(r => rl.question('  Job title: ', r));
      console.log('  Paste JD below (press Enter twice when done):\n');
      let lines = [], emptyCount = 0;
      jobDescription = await new Promise(resolve => {
        rl.on('line', line => {
          if (!line.trim()) { emptyCount++; if (emptyCount >= 2) { rl.close(); resolve(lines.join('\n')); return; } }
          else emptyCount = 0;
          lines.push(line);
        });
      });
    }
  }

  if (!jobDescription.trim()) { console.log(chalk.red('  No JD provided.')); return; }
  await tailorResume(jobDescription, companyName, jobTitle);
}

main().catch(err => { console.error(chalk.red('Error: ' + err.message)); process.exit(1); });
module.exports = { tailorResume };
