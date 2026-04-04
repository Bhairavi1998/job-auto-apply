# Resume Tailor - Quick Reference

## How to Generate a Tailored Resume

### Option 1: File Mode (recommended)
1. Save the job description in `temp_jd.txt`
2. Run:
```
node src/resume-tailor.js --company "CompanyName" --title "Job Title" --jd-file temp_jd.txt
```

### Option 2: Interactive Mode
```
node src/resume-tailor.js --interactive
```
Then enter company name, job title, and paste the job description.

## Output
- Single `.docx` file in `output/resumes/`
- Uses your exact original resume template (fonts, layout, spacing preserved)
- Only bullet point text is changed to match the job description
- Hyperlinks (email, LinkedIn, portfolio) stay clickable

## Resume Formatting Rules

### Highlights
- Point 1: DO NOT CHANGE (one line, 117 chars)
- Point 2: DO NOT CHANGE (one line, 120 chars)

### Work Experience — Only change 1.5-line bullets. Keep one-line bullets exactly as original.

**EdPlus** (3 bullet points):
1. DO NOT CHANGE (one line, 118 chars)
2. CHANGE — swap keywords only, must stay 170-176 chars (1.5 lines)
3. DO NOT CHANGE (one line, 123 chars)

**HiMER Lab** (5 bullet points):
1. CHANGE — swap keywords only, must stay 180-185 chars (1.5 lines)
2. CHANGE — swap keywords only, must stay 167-172 chars (1.5 lines)
3. DO NOT CHANGE (one line, 115 chars)
4. DO NOT CHANGE (one line, 119 chars)
5. CHANGE — swap keywords only, must stay 147-152 chars (1.5 lines)

**Parallel Learning** (5 bullet points):
1. CHANGE — swap keywords only, must stay 159-164 chars (1.5 lines)
2. CHANGE — swap keywords only, must stay 171-176 chars (1.5 lines)
3. DO NOT CHANGE (one line, 124 chars)
4. DO NOT CHANGE (one line, 131 chars)
5. DO NOT CHANGE (one line, 122 chars)

**Shree Media** (3 bullet points):
1. CHANGE — swap keywords only, must stay 164-169 chars (1.5 lines)
2. CHANGE — swap keywords only, must stay 148-153 chars (1.5 lines)
3. DO NOT CHANGE (one line, 123 chars)

**Digipplus** (3 bullet points):
1. DO NOT CHANGE (one line, 123 chars)
2. DO NOT CHANGE (one line, 122 chars)
3. DO NOT CHANGE (one line, 121 chars)

### Skills (4 lines, 10pt font)
- **Software Proficiency** – DO NOT change the tools list. Only reorder to prioritize JD-relevant tools first.
- **AI tools** – DO NOT change. Keep exactly as-is.
- **Programming tools** – DO NOT change. Keep exactly as-is.
- **Core Competencies** – This is the ONLY skills line that can be modified. Add missing JD keywords here. Must not exceed 1.5 lines.

### Education
- DO NOT change. Keep exactly as-is.

### Projects

**Next-Gen Vehicle UI/UX** (3 bullet points):
- Project title: DO NOT change
1. CHANGE — swap keywords only, must stay 147-152 chars (1.5 lines)
2. CHANGE — swap keywords only, must stay 165-170 chars (1.5 lines)
3. CHANGE — swap keywords only, must stay 146-151 chars (1.5 lines)

**Aetherion-Immersive Gaming Website** (3 bullet points):
- Project title: DO NOT change
1. CHANGE — swap keywords only, must stay 147-152 chars (1.5 lines)
2. CHANGE — swap keywords only, must stay 181-186 chars (1.5 lines)
3. CHANGE — swap keywords only, must stay 169-174 chars (1.5 lines)

## What It Does
- Reads your base resume from `resume/Bhairavi Jangale Resume.docx`
- Sends resume + job description to AI (Gemini 2.5 Flash, Groq as backup)
- **ONLY swaps keywords** — keeps the exact same sentence structure and description
- Does NOT rewrite or rephrase bullet points — only replaces specific words with JD keywords
- If the JD has a critical requirement completely missing from the resume, ASK the user before adding
- Preserves: name, contact, dates, company names, job titles, education, project titles
- Target: 90-100% keyword match with the job description

## Resume Tailoring Rules
- Keep every bullet point description EXACTLY as-is — only swap individual keywords
- Example: "built components" → "built design systems" (swap "components" → "design systems")
- Example: "created prototypes" → "created interactive prototypes" (add JD keyword)
- DO NOT rewrite entire sentences or change the meaning
- If a complete sentence/requirement from the JD is entirely missing from the resume (not just a keyword), NOTIFY the user and ask permission before adding. Do NOT ask about individual missing keywords — just swap those in silently.

## API Keys (in .env)
- `GEMINI_API_KEY` - Primary (Gemini 2.5 Flash, ~750 resumes/day free)
- `GROQ_API_KEY` - Backup (Llama 4 Scout, ~8 resumes/day free)
- If Gemini quota exceeds, automatically switches to Groq

## Company Portal Job Scraping
```
D:\Job_Auto_Apply\run-local-scrape.bat
```
- Scrapes 183 companies (92 API + 91 browser)
- Follows `config/keywords.json` strictly (US locations, UX/design titles only)
- Results go to Google Sheets
- Schedule via Windows Task Scheduler for daily automated runs
