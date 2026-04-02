'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const https = require('https');
const mammoth = require('mammoth');
const chalk = require('chalk');

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const RESUME_PATH = path.join(__dirname, '..', 'resume', 'Bhairavi Jangale Resume.docx');
const OUTPUT_DIR = path.join(__dirname, '..', 'output', 'resumes');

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
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      },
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
            reject(new Error('Gemini API error: ' + JSON.stringify(json).substring(0, 500)));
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

// ── Extract resume text from DOCX ───────────────────────────────────────────

async function getResumeText() {
  const result = await mammoth.extractRawText({ path: RESUME_PATH });
  return result.value;
}

// ── Main: tailor resume ─────────────────────────────────────────────────────

async function tailorResume(jobDescription, companyName, jobTitle) {
  if (!GEMINI_API_KEY) {
    console.log(chalk.red('  GEMINI_API_KEY not set in .env'));
    return null;
  }

  console.log(chalk.cyan('\n  Reading your resume...'));
  const resumeText = await getResumeText();

  console.log(chalk.cyan('  Analyzing job description and tailoring resume...'));

  const prompt = `You are a professional resume writer for UX/Product Design roles.

I will give you my CURRENT RESUME and a JOB DESCRIPTION. Your task is to tailor my resume content to better match the job.

CRITICAL RULES:
1. DO NOT change the resume layout, structure, or section order
2. DO NOT add fake experience, projects, or skills I don't have
3. DO NOT remove any sections or jobs
4. Keep the EXACT same format: Name, Contact, Highlights, Work Experience, Skills, Education, Projects
5. Keep all dates, company names, and job titles exactly the same
6. Only modify bullet point WORDING to naturally weave in relevant keywords from the job description
7. If the JD mentions a skill I already have but worded differently, use the JD's wording
8. If the JD mentions a skill I don't have, DO NOT add it
9. Keep bullet points concise (1-2 lines max)
10. Make the HIGHLIGHTS section align with the job's key requirements
11. Output ONLY the tailored resume text — no explanations, no markdown headers, no commentary

MY CURRENT RESUME:
---
${resumeText}
---

JOB DESCRIPTION:
---
${jobDescription}
---

Now output the tailored resume text. Keep the exact same structure and format. Only modify wording to naturally include relevant keywords from the JD.`;

  const tailored = await callGemini(prompt);

  if (!tailored) {
    console.log(chalk.red('  Failed to generate tailored resume'));
    return null;
  }

  // Save as text file (preserves content; user can paste into their DOCX template)
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const safeName = `${(companyName || 'Company').replace(/[^a-zA-Z0-9]/g, '_')}_${(jobTitle || 'Role').replace(/[^a-zA-Z0-9]/g, '_')}`;
  const outputPath = path.join(OUTPUT_DIR, `${safeName}_Resume.txt`);
  fs.writeFileSync(outputPath, tailored, 'utf8');

  console.log(chalk.green(`\n  ✓ Tailored resume saved: ${outputPath}`));
  console.log(chalk.gray('  Copy the content into your resume template (DOCX) to preserve formatting.'));

  return outputPath;
}

// ── CLI entry point ─────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.length === 0) {
    console.log(`
  Resume Tailor — Customize your resume for each job

  Usage:
    node src/resume-tailor.js --jd "paste job description here"
    node src/resume-tailor.js --jd-file path/to/jd.txt --company "Google" --title "Product Designer"
    node src/resume-tailor.js --interactive

  Options:
    --jd "text"       Job description text (in quotes)
    --jd-file path    Read job description from a file
    --company name    Company name (for filename)
    --title name      Job title (for filename)
    --interactive     Paste JD interactively
`);
    return;
  }

  let jobDescription = '';
  let companyName = 'Company';
  let jobTitle = 'Role';

  // Parse args
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--jd' && args[i + 1]) jobDescription = args[++i];
    if (args[i] === '--jd-file' && args[i + 1]) jobDescription = fs.readFileSync(args[++i], 'utf8');
    if (args[i] === '--company' && args[i + 1]) companyName = args[++i];
    if (args[i] === '--title' && args[i + 1]) jobTitle = args[++i];
    if (args[i] === '--interactive') {
      // Read from stdin
      const readline = require('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      companyName = await new Promise(r => rl.question('  Company name: ', r));
      jobTitle = await new Promise(r => rl.question('  Job title: ', r));
      console.log('  Paste the job description below (press Enter twice when done):\n');
      let lines = [];
      let emptyCount = 0;
      jobDescription = await new Promise(resolve => {
        rl.on('line', (line) => {
          if (line.trim() === '') {
            emptyCount++;
            if (emptyCount >= 2) { rl.close(); resolve(lines.join('\n')); return; }
          } else {
            emptyCount = 0;
          }
          lines.push(line);
        });
      });
    }
  }

  if (!jobDescription.trim()) {
    console.log(chalk.red('  No job description provided. Use --jd, --jd-file, or --interactive'));
    return;
  }

  await tailorResume(jobDescription, companyName, jobTitle);
}

main().catch(err => {
  console.error(chalk.red('Error: ' + err.message));
  process.exit(1);
});

module.exports = { tailorResume };
