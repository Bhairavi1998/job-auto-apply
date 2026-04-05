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
- Swap keywords, must stay EXACTLY 117 chars
- Swap keywords, must stay EXACTLY 120 chars

### Work Experience

**Rules:**
- Swap keywords in ALL bullets (both one-line and 1.5-line)
- Each bullet must stay EXACTLY the same character count as original
- To maintain length: swap keywords + trim/add filler words to compensate
- One-line bullets must still fit in one line after changes
- 1.5-line bullets must not exceed original length

**EdPlus** (3 bullet points):
1. Swap keywords, must stay EXACTLY 118 chars
2. Swap keywords, must stay EXACTLY 176 chars
3. Swap keywords, must stay EXACTLY 123 chars

**HiMER Lab** (5 bullet points):
1. Swap keywords, must stay EXACTLY 185 chars
2. Swap keywords, must stay EXACTLY 172 chars
3. Swap keywords, must stay EXACTLY 115 chars
4. Swap keywords, must stay EXACTLY 119 chars
5. Swap keywords, must stay EXACTLY 147 chars

**Parallel Learning** (5 bullet points):
1. Swap keywords, must stay EXACTLY 164 chars
2. Swap keywords, must stay EXACTLY 176 chars
3. Swap keywords, must stay EXACTLY 124 chars
4. Swap keywords, must stay EXACTLY 131 chars
5. Swap keywords, must stay EXACTLY 122 chars

**Shree Media** (3 bullet points):
1. Swap keywords, must stay EXACTLY 169 chars
2. Swap keywords, must stay EXACTLY 153 chars
3. Swap keywords, must stay EXACTLY 123 chars

**Digipplus** (3 bullet points):
1. Swap keywords, must stay EXACTLY 123 chars
2. Swap keywords, must stay EXACTLY 122 chars
3. Swap keywords, must stay EXACTLY 121 chars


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
1. Swap keywords, must stay EXACTLY 147 chars
2. Swap keywords, must stay EXACTLY 170 chars
3. Swap keywords, must stay EXACTLY 146 chars

**Aetherion-Immersive Gaming Website** (3 bullet points):
- Project title: DO NOT change
1. Swap keywords, must stay EXACTLY 152 chars
2. Swap keywords, must stay EXACTLY 186 chars
3. Swap keywords, must stay EXACTLY 174 chars

## What It Does
- Reads your base resume from `resume/Bhairavi Jangale Resume.docx`
- Sends resume + job description to AI (Gemini 2.5 Flash, Groq as backup)
- **ONLY swaps keywords** — keeps the exact same sentence structure and description
- Does NOT rewrite or rephrase bullet points — only replaces specific words with JD keywords
- If the JD has a critical requirement completely missing from the resume, ASK the user before adding
- Preserves: name, contact, dates, company names, job titles, education, project titles
- Target: 92%+ keyword match with the job description

## Resume Tailoring Rules
- Swap keywords in ALL bullet points — both one-line and 1.5-line
- Each bullet must stay EXACTLY the same character count as original
- To maintain length: swap keywords + trim filler words ("and", "the", "that", "also") to compensate
- Example: "built components" → "built design systems" (swap keyword, trim filler if needed)
- DO NOT rewrite entire sentences or change the meaning
- **NEVER DELETE or REMOVE any existing keywords, skills, or technical terms from the original resume. Every original keyword MUST stay.**
- Only two allowed operations: (a) ADD a JD keyword naturally into the sentence, or (b) REPLACE a generic/filler word with a JD keyword — NEVER replace an existing skill/tool/method with another.
- The complete sentence MUST still make grammatical sense and read naturally after changes.
- Target: 92%+ keyword match with job description
- Core Competencies line catches any remaining missing keywords
- If a complete sentence/requirement from the JD is entirely missing (not just a keyword), NOTIFY user and ask permission before adding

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
