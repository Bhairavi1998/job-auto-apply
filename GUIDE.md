# Job Auto-Apply System v2 — Complete User Guide
### For: Bhairavi Jangale | MS HCI @ ASU
### Last updated: February 2026

---

## What This System Does

1. **Searches LinkedIn** for jobs matching your profile (UX, Motion, XR, HCI, etc.)
2. **Scrapes company career pages directly** — add your target companies to `companies.json`, the system visits their career pages and finds matching roles
3. **Scores each job** 0-100 based on how well it matches your skills
4. **Skips ALL Easy Apply jobs** — only company portal jobs are saved
5. **Clicks the Apply button** on LinkedIn to open the company's career portal automatically
6. **Detects the ATS** (Workday, Greenhouse, Lever, iCIMS, Taleo, and 8 more) and uses optimized selectors for each system
7. **Creates accounts** on portals that require registration (email + name + password auto-filled)
8. **Auto-fills ALL pages** of the multi-step application form — personal info, work history, education, screening questions, resume upload, cover letter, salary, yes/no knockout questions
9. **Matches dropdown values intelligently** using synonym/alias tables (e.g. "US" matches "United States", "AZ" matches "Arizona", "MS" matches "Master's Degree")
10. **Clicks Next/Continue** automatically through every page of the form
11. **Pauses and gives you a menu** when it hits a field it cannot fill — you can type an answer, take over in the browser, mark as applied manually, or skip
12. **Learns your answers** — any answer you type is saved to a database and reused automatically next time
13. **Waits for YOU** to review and click the final Submit button
14. **Dashboard links are clickable** — Ctrl+Click any URL in the dashboard to open it in your browser
15. **Tracks everything** in a database so you never apply to the same job twice

> You always click the final Submit button. Nothing is ever auto-submitted.

---

## How Auto-Filling Works (5 Layers)

When you run `--mode=apply`, the system fills forms using **5 layers** automatically **on every page** of the application:

| Layer | What gets filled | Where it comes from |
|---|---|---|
| **Layer 1 - ATS Detection** | Picks the right selectors for the portal's ATS (Workday uses `data-automation-id`, Greenhouse uses `input[name]`, Lever uses combined name fields, etc.) | `src/ats-detect.js` — 13 ATS systems |
| **Layer 2 - Profile Fields** | First name, last name, email, phone, LinkedIn URL, portfolio, city, state, zip, country, resume upload | `config/profile.json` |
| **Layer 3 - Answer Bank** | 74 pre-built answers: work authorization, sponsorship, salary, years of experience, "tell me about yourself", "why this role", design process, accessibility experience, 5-year plan, etc. | `config/answers.json` |
| **Layer 4 - Structured Data** | Full work history (all 5 positions with titles, companies, dates, bullet-point descriptions), education (ASU + MAHGU with GPAs), certifications, languages | `config/profile.json` |
| **Layer 5 - Learned Answers** | Any answer you typed during a previous session is automatically reused when the same question appears again | `data/applications.db` (answer_store table) |

**Anything the system can't detect** triggers an interactive menu — you choose what to do.

---

## ATS Systems Supported

The system auto-detects which Applicant Tracking System a company uses from the URL and applies optimized selectors:

| ATS | Example URL Pattern | Special Handling |
|---|---|---|
| **Workday** | `*.myworkdayjobs.com` | Custom `aria-haspopup="listbox"` dropdowns, `data-automation-id` selectors |
| **Greenhouse** | `boards.greenhouse.io/*` | `input[name="first_name"]` style selectors |
| **Lever** | `jobs.lever.co/*` | Single combined name field |
| **iCIMS** | `*.icims.com` | Standard HTML forms |
| **Taleo** | `*.taleo.net` | **Iframe** — auto-switches to iframe context |
| **SmartRecruiters** | `*.smartrecruiters.com` | Standard selectors |
| **BambooHR** | `*.bamboohr.com/careers` | Standard selectors |
| **Ashby** | `jobs.ashbyhq.com` | Standard selectors |
| **JazzHR** | `*.applytojob.com` | **Iframe** — auto-switches |
| **Paylocity** | `*.paylocity.com` | Standard selectors |
| **Paycom** | `*.paycomonline.net` | Standard selectors |
| **UltiPro** | `*.ultipro.com` | Standard selectors |
| **SuccessFactors** | `*.successfactors.com` | Standard selectors |
| **Unknown** | Any other URL | Universal fallback selectors (aria-label, name, placeholder, autocomplete, label text) |

> Even for unknown portals, the system tries 6+ selector strategies per field before giving up.

---

## Dropdown Matching (Synonym/Alias Tables)

Many portals use dropdown menus with inconsistent wording. The system handles this with built-in alias tables:

| What you set | What it matches in dropdowns |
|---|---|
| `US` | "United States", "United States of America", "USA", "U.S.", "U.S.A." |
| `AZ` | "Arizona", "AZ - Arizona" |
| `MS` / `Master's` | "Master's Degree", "Masters", "M.S.", "M.A.", "Graduate Degree" |
| `Full-time` | "Full Time", "Fulltime", "FT", "Regular", "Permanent" |
| `Yes` / `No` | "Y", "N", "True", "False", "Affirmative", "Negative" |

Plus **all 50 US states + DC**, **20+ countries**, **5 degree levels**, and employment type variations.

If an exact match fails, it tries: includes-match, alias cross-check, Levenshtein distance (typo tolerance), and first-word match.

---

## Interactive Menu System

When the automation encounters something it can't handle, it gives you a clear menu instead of failing silently:

### When an unknown question appears:
```
  ! Unknown required question needs your input
  Question: "What is your expected start date?"

? What would you like to do?
  > Type an answer (saved for future use)
    Take over in browser, then press Enter to resume automation
    Skip this question
    Skip this job entirely
    Mark as Job Applied Manually
    Mark as error
```

### When the automation gets stuck:
```
  ! Automation is on the same page repeatedly - may be stuck

? What would you like to do?
  > Take over in browser, then press Enter to resume automation
    Skip this job entirely
    Mark as Job Applied Manually
    Mark as error
```

### When Next/Submit can't be found:
```
  ! Cannot detect Next/Submit button on this page

? What would you like to do?
  > Take over in browser, then press Enter to resume automation
    Skip this job entirely
    Mark as Job Applied Manually
    Mark as error
```

**"Mark as Job Applied Manually"** — if you completed the application yourself in the browser, select this to mark the job as applied in the database without the automation needing to track it.

**Key point:** If you choose "Type an answer", that answer is saved to the database and used automatically next time the same question appears on any portal.

---

## Using YOUR Existing Chrome (Required)

This system **requires your real local Chrome profile** for `--mode=session`, `--mode=scrape`, and `--mode=apply`.
It does **not** use a separate blank Playwright browser for those modes.

Why this is required:
- Your saved passwords auto-fill on company portals
- Your extensions keep working
- Your logged-in LinkedIn + normal browser profile is reused

### How to enable your local Chrome:

**Step 1 - Double-click `launch-chrome.bat`** in the project folder (`D:\Job_Auto_Apply\`)
- This opens your Chrome with a special debugging connection
- Keep that Chrome window open while automation runs

**Step 2 - Run commands in VS Code terminal:**
```
node index.js --mode=session
node index.js --mode=scrape
node index.js --mode=apply
```

When connected, you will see:
```
  OK Connected to your local Chrome browser
    (Using your existing session, extensions and saved passwords)
```

### If you don't run launch-chrome.bat:
The app first tries to auto-start your local debug Chrome.
If that auto-start fails, it stops with this explicit error:
```
  Local Chrome is required but not available on port 9222.
  Run launch-chrome.bat (or node launch-chrome.js) first, then re-run the command.
```

---

## Project Files Overview

```
D:\Job_Auto_Apply\
├── index.js                  <- run all commands from here
├── launch-chrome.bat         <- double-click FIRST to enable local Chrome
├── launch-chrome.js          <- auto-detects Chrome path + user profile
├── config/
│   ├── profile.json          <- YOUR personal info, work history, education, legal, EEO
│   ├── keywords.json         <- job search terms, score threshold, schedule
│   ├── answers.json          <- 74 pre-written answers to screening questions
│   └── companies.json        <- target companies for direct career page scraping
├── src/
│   ├── applier.js            <- main orchestrator (resolves URL, loops pages, handles menus)
│   ├── form-filler.js        <- smart form engine (fills fields, dropdowns, uploads resume)
│   ├── career-scraper.js     <- direct company career page scraper
│   ├── ats-detect.js         <- ATS detection + per-ATS selector strategies
│   ├── synonyms.js           <- alias tables + fuzzy dropdown matching
│   ├── tracker.js            <- SQLite database layer + answer learning store
│   ├── browser.js            <- Chrome CDP connection + auto-start
│   ├── scraper.js            <- LinkedIn job scraper with anti-detection
│   ├── matcher.js            <- keyword scoring function
│   ├── notifier.js           <- terminal output + optional email alerts
│   ├── scheduler.js          <- node-cron auto-scrape wrapper
│   └── dashboard.js          <- stats display (clickable hyperlinks)
├── resume/
│   └── base_resume.docx      <- your resume file (auto-uploaded to portals)
├── data/
│   └── applications.db       <- all tracked jobs + learned answers stored here
└── output/
```

---

## Prerequisites (One-Time Setup)

### Does it work in VS Code?
**Yes!** Use the VS Code built-in terminal:
1. Open **VS Code**
2. Press **Ctrl + `** (backtick key, top-left of keyboard) to open the terminal
3. All commands in this guide are typed into that terminal

### Is LinkedIn linked?
**Not until you complete Step 3.** Your LinkedIn password is **never stored** — only a login cookie (same way Chrome remembers you're logged in).

---

## STEP 0 - Open the Project in VS Code

1. Open **VS Code**
2. Click **File -> Open Folder**
3. Navigate to `D:\Job_Auto_Apply`
4. Click **Select Folder**
5. Press **Ctrl + `** to open the terminal
6. The terminal should show: `D:\Job_Auto_Apply>`

---

## STEP 1 - Copy Your Resume

Your resume needs to be in the `resume/` folder so the system can upload it.

**Option A - File Explorer:**
1. Open File Explorer
2. Go to: `C:\Users\AMIT NEMADE\Contacts\Desktop`
3. Find `Bhairavi Jangale Resume (1).docx` -> Copy it (Ctrl+C)
4. Go to: `D:\Job_Auto_Apply\resume\`
5. Paste (Ctrl+V) -> Rename to: `base_resume.docx`

**Option B - VS Code terminal (paste and press Enter):**
```
copy "C:\Users\AMIT NEMADE\Contacts\Desktop\Bhairavi Jangale Resume (1).docx" "D:\Job_Auto_Apply\resume\base_resume.docx"
```

**Verify it worked:**
```
dir D:\Job_Auto_Apply\resume\
```
You should see `base_resume.docx` listed.

---

## STEP 2 - Verify Setup

```
node index.js --mode=setup
```

**Expected output - all green checkmarks:**
```
OK Config found: config/profile.json
OK Config found: config/keywords.json
OK Config found: config/companies.json (0 company(ies))
OK Resume found: resume/base_resume.docx
OK Playwright is installed
OK better-sqlite3 is installed
OK Database initialized: data/applications.db
Setup complete!
```

If resume shows a warning, go back to Step 1.

---

## STEP 3 - Link Your LinkedIn Account (One-Time)

```
node index.js --mode=session
```

**What happens:**
1. Make sure `launch-chrome.bat` is already running (debug Chrome open)
2. Run `node index.js --mode=session`
3. Terminal asks you to log in manually and press ENTER
4. In your local Chrome window, complete LinkedIn login + 2FA if needed
5. When LinkedIn home/feed is visible, press ENTER in terminal
6. Terminal shows: *"Session saved (X cookies stored)"*

> Session lasts 2-4 weeks. When it expires, just run this command again.
> Your password is **never** saved — only a temporary login cookie.

---

## STEP 4 - Search for Jobs

```
node index.js --mode=scrape
```

**First, the system asks where to search:**
```
? Where would you like to search for jobs?
  > LinkedIn search
    Company career pages (from companies.json)
    Both (LinkedIn + Career pages)
```

### Option 1: LinkedIn search
1. Chrome opens LinkedIn Jobs
2. Searches for your target roles: `User Experience Designer, UI/UX Designer`
3. For each job found, it:
   - **Skips Easy Apply** — only company portal jobs are saved (strictly enforced)
   - Scores it 0-100 against your skills
   - Searches up to **8 pages** per search term for thorough coverage
   - Saves it to the database if score >= 20
4. Terminal shows exactly what was found:

```
Searching: "User Experience Designer"...
     Found 22 cards on page 1
     OK UX Designer @ Spotify [78/100] [Portal]
     OK Product Designer @ Adobe [72/100] [Portal]
     -> 8 new portal jobs | 3 already seen | 11 Easy Apply skipped | 0 below score threshold
```

### Option 2: Company career pages
Visits each company in `config/companies.json` directly:

```
  [1/3] Google
  https://careers.google.com/jobs/results/
  Searched for: "User Experience Designer"
  Found 15 job link(s) on page
  4 match(es) after scoring (min score: 20)
  + UX Designer, Maps [52/100] [Career Page]
  + Interaction Designer, Search [48/100] [Career Page]
  -> 2 new | 0 already seen | 11 below threshold

  [2/3] Spotify
  https://www.lifeatspotify.com/jobs
  ...
```

### Option 3: Both
Runs LinkedIn search first, then career pages. Results are merged.

> **LinkedIn takes 5-15 minutes**. Career pages take 1-2 minutes per company.

### How to change the date filter (24 hours vs 7 days):

Open `config/keywords.json` and change this line:

```json
"datePostedWithin": 1
```

Change `1` to `7` for last 7 days:
```json
"datePostedWithin": 7
```

---

## STEP 5 - See What Was Found

```
node index.js --mode=dashboard
```

**Shows a table like:**
```
SUMMARY
-------------------------------------
New (ready to apply):    12
In Review:                0
Applied (submitted):      3
Skipped:                  2
-------------------------------------
Total Tracked:           17
```

---

## STEP 6 - Apply to Jobs (Fully Automated)

```
node index.js --mode=apply
```

**What the terminal shows first:**
```
  Job Application Automation v2
  -----------------------------------------

  OK Answer bank loaded: 74 patterns ready
  i  Learned answer store: 8 cached answers from previous sessions
  i  12 job(s) in queue, sorted by score.

  OK Connected to your local Chrome browser
  Using your local Chrome — passwords, extensions, and autofill are available.
```

**For each job, this is what happens:**

### 1. Job Preview + Choice
```
  === Job 1 of 12 ========================================
  UX Designer @ Spotify
  Score: 85/100 | Remote
  URL: https://www.linkedin.com/jobs/view/...

? Action:
  > Apply to this job
    Skip this job
    Stop applying (end session)
```

### 2. LinkedIn -> Company Portal
- System clicks the Apply button on the LinkedIn job page
- Company's career portal opens automatically in a new browser tab
- ATS is detected:
```
  Portal: https://lifeatspotify.com/jobs/ux-designer-12345
  ATS Detected: Greenhouse (greenhouse)
```

### 3. Account Creation (if required)
If the portal requires creating an account, the system auto-fills:
- First name, last name, email
- Password (from profile.json)
- Clicks "Create Account"

### 4. Auto-fills ALL pages (multi-page loop)
On each page of the multi-step form, the system:
- **Fills profile fields** — name, email, phone, LinkedIn, portfolio, address
- **Uploads your resume** — detects file input and uploads `base_resume.docx`
- **Fills screening questions** — matches against 74 answer patterns using regex
- **Handles dropdowns** — uses synonym matching for country, state, degree, etc.
- **Fills work history** — all 5 positions with title, company, dates, descriptions
- **Fills education** — both degrees with school, dates, GPA
- **Checks consent boxes** — terms, privacy policy, data processing
- **Clicks Next/Continue** — advances to the next page automatically
- **Detects stuck pages** — if the page doesn't change after clicking Next, it asks you

### 5. When it needs your help
If required fields can't be filled, you get an interactive menu:
- **Type an answer** — enter your response, it's saved for future use
- **Take over in browser** — fill things manually, press Enter to resume
- **Skip this question** — leave it blank and move on
- **Skip this job** — abandon this application
- **Mark as Job Applied Manually** — if you completed and submitted the application yourself in the browser
- **Mark as error** — flag the portal as broken

### 6. Final review prompt
When all pages are complete:

```
  ┌──────────────────────────────────────────────────────────┐
  │  REVIEW AND SUBMIT                                       │
  └──────────────────────────────────────────────────────────┘
  Job:     UX Designer @ Spotify
  Score:   85/100 | Figma, UX, motion design
  Portal:  lifeatspotify.com/jobs/...
  ATS:     Greenhouse
  Pages:   4
  Filled:  firstName, email, phone, resume, work_auth_us, salary, linkedin

  Browser is open. Review the form and click Submit when ready.

? What would you like to do?
  > I clicked Submit - mark as applied
    Skip this job
    Come back later (keep pending)
    Mark as error (form broken)
```

### Your actions:
1. **Switch to the browser** — review everything that was filled in
2. **Check answers** — especially open-ended responses
3. **Fill any remaining fields** the system couldn't detect
4. **Click Submit** in the browser
5. **Come back to terminal** -> select "I clicked Submit"
6. System moves to the **next job** automatically

### 7. Session Summary
After processing all jobs (or stopping early):
```
  ┌──────────────────────────────────────────┐
  │  Session Summary                         │
  └──────────────────────────────────────────┘
  Applied: 5
  Skipped: 2
  Later:   1
  Errors:  0
  New answers learned: 3
```

---

## STEP 7 - Auto-Run Every 6 Hours (Optional)

```
node index.js
```

- Scrapes LinkedIn automatically every 6 hours
- Notifies you in terminal when new matching jobs are found
- **Keep this terminal open** in the background (minimize it)
- Run `--mode=apply` whenever you're ready to review your queue
- Press `Ctrl + C` to stop

---

## Daily Workflow (After Setup is Done)

```
Every morning:
  1. Double-click launch-chrome.bat           <- start Chrome in debug mode
  2. node index.js --mode=dashboard           <- check what's new
  3. node index.js --mode=scrape              <- find fresh jobs (optional)
  4. node index.js --mode=apply               <- auto-fill and apply

Every few weeks (when session expires):
  node index.js --mode=session                <- re-link LinkedIn
```

---

## All Commands - Quick Reference

| Command | What it does | When to use |
|---|---|---|
| `launch-chrome.bat` | Open Chrome in debug mode (keeps your profile) | **Always first** before any other command |
| `node index.js --mode=setup` | Check all files exist, init database | First time only |
| `node index.js --mode=session` | Log into LinkedIn via local Chrome, save session cookie | First time + every few weeks |
| `node index.js --mode=scrape` | Search LinkedIn and/or company career pages for jobs | Any time you want fresh jobs |
| `node index.js --mode=apply` | Open portals, detect ATS, auto-fill forms, prompt when stuck | When you want to apply |
| `node index.js --mode=dashboard` | See all tracked jobs + status + scores | Anytime |
| `node index.js` | Auto-scrape every 6 hours in background | Leave running overnight |

---

## Answer Learning System

The system gets smarter over time. Here's how:

1. **Static answers** (74 patterns in `answers.json`) handle the most common questions
2. When you encounter a question the system can't answer, you **type your answer** in the terminal
3. That answer is **saved to the database** with the question text
4. Next time any portal asks the same (or very similar) question, the system **uses your saved answer automatically**
5. The more you use the system, the fewer questions you'll need to answer manually

**Example:**
- First run: Portal asks "What is your expected start date?" -> You type "Immediately available"
- Every future run: That question is answered automatically

You can see how many answers have been learned in the session start message:
```
  i  Learned answer store: 12 cached answers from previous sessions
```

---

## Company Career Pages - config/companies.json

Instead of only searching LinkedIn, you can add specific companies whose career pages you want to check directly. This is useful for:
- Companies you specifically want to work at
- Companies whose jobs may not appear on LinkedIn
- Bypassing LinkedIn entirely when you prefer

### How to set up:

Open `config/companies.json` in VS Code and add your target companies:

```json
[
  {
    "name": "Google",
    "careersUrl": "https://careers.google.com/jobs/results/"
  },
  {
    "name": "Spotify",
    "careersUrl": "https://www.lifeatspotify.com/jobs"
  },
  {
    "name": "Adobe",
    "careersUrl": "https://careers.adobe.com/us/en/search-results"
  }
]
```

Each entry needs:
- `name` — the company name (shown in dashboard and terminal output)
- `careersUrl` — the direct URL to their jobs/careers listing page

### How it works:

When you run `--mode=scrape` and select "Company career pages":
1. The system visits each company's career page in your local Chrome
2. If the page has a search box, it types your first search term from `keywords.json`
3. It scans the page for all job listing links using multiple detection strategies
4. Each job is scored against your skills from `keywords.json`
5. Matching jobs are saved to the database (same as LinkedIn jobs)
6. Jobs from career pages go into the same `--mode=apply` pipeline — the system navigates directly to the company URL (no LinkedIn step needed)

### Finding the right career page URL:

- Go to the company's website
- Find their "Careers", "Jobs", or "Join Us" page
- Navigate to their job listings or search results page
- Copy that URL and paste it as the `careersUrl`

---

## Dashboard - Clickable Links

All URLs in the dashboard are **clickable hyperlinks**. In supported terminals:
- **VS Code terminal:** Ctrl+Click to open
- **Windows Terminal:** Ctrl+Click to open
- **iTerm2 (Mac):** Cmd+Click to open

The links open in your default browser. In terminals that don't support clickable links, the URL text still displays normally.

---

## Customizing - config/profile.json

Contains all your personal information used for form filling. Key sections:

| Section | What it contains |
|---|---|
| `personal` | Name, email, phone, DOB, pronouns, LinkedIn URL, portfolio URL, password, address |
| `workHistory` | 5 work experiences with title, company, dates, location, bullet-point descriptions |
| `education` | 2 degrees (ASU MS HCI + MAHGU MDes) with GPAs, dates |
| `certifications` | Google UX Design, Figma |
| `languages` | English (Fluent) |
| `legal` | Work authorization, sponsorship, background check, drug test, etc. |
| `eeo` | Gender, ethnicity, veteran status, disability (preferred + fallback values) |
| `preferences` | Employment type (Full-time), submit behavior (pause), experience default (3 years) |

### To update your work history:
Open `config/profile.json` in VS Code and edit the `workHistory` array. Each entry has:
```json
{
  "title": "Your Job Title",
  "company": "Company Name",
  "location": "City, State",
  "startDate": "January 2024",
  "endDate": "Present",
  "current": true,
  "description": "Bullet points describing your work..."
}
```

---

## Customizing - config/answers.json

Contains 74 pre-built answer patterns organized by priority:

| Priority | Type | Examples |
|---|---|---|
| **1 - Knockout** | Must-answer correctly | Work authorization, sponsorship, over 18, felony, disability, veteran, gender, ethnicity |
| **2 - Common** | Frequently asked | Years of experience (general + per-tool), salary, notice period, GPA, education level, how did you hear |
| **3 - General** | Open-ended | Tell me about yourself, why this role, biggest strength, 5-year plan, design process, accessibility |
| **4 - Learned** | From your typed answers | Auto-generated from previous sessions (stored in database) |

### Most important to customize:
```json
salary_expectation    -> currently "80000"
years_experience      -> currently "3"
notice_period         -> currently "Immediately available"
```

### Per-tool experience answers (already set):
```
Figma: 3 years | Blender: 3 years | After Effects: 3 years
Unreal Engine: 3 years | Illustrator: 3 years | Photoshop: 3 years
Cinema 4D: 3 years | Premiere Pro: 3 years | Unity: 3 years
```

---

## Customizing - config/keywords.json

### Change the date filter:
```json
"datePostedWithin": 1     <- 1 = last 24 hours (current setting)
"datePostedWithin": 3     <- 3 = last 3 days
"datePostedWithin": 7     <- 7 = last 7 days
```

### Add or remove job titles to search:
```json
"searchTerms": [
  "UX Designer",
  "UI Designer"
]
```
Add more terms to search more roles. Each term searches up to 8 LinkedIn pages.

### Make scoring stricter or more relaxed:
```json
"minimumScore": 20    <- lower = more jobs, higher = fewer but better matches
```

### Change how often it auto-scrapes:
```json
"cronExpression": "0 */6 * * *"   <- every 6 hours (default)
"cronExpression": "0 */3 * * *"   <- every 3 hours
"cronExpression": "0 9 * * *"     <- once daily at 9 AM
```

---

## What Happens When a Form Field Isn't Recognized?

The system tries **6 selector strategies** per field:
1. ATS-specific selectors (e.g. Workday's `data-automation-id`)
2. `aria-label` matching
3. Associated `<label>` text matching
4. `name` or `id` attribute matching
5. `placeholder` text matching
6. `autocomplete` attribute matching

If **all 6 fail**, the system shows you the interactive menu (type answer / take over / skip).

For dropdowns, it tries **5 matching strategies**:
1. Exact match
2. Contains/includes match
3. Alias/synonym cross-check (from built-in tables)
4. Levenshtein distance (typo tolerance, threshold 2)
5. First-word match

---

## About Easy Apply - Why It's Excluded

**Easy Apply** jobs are LinkedIn's own quick-apply system where you apply directly on LinkedIn. This system is designed for **company career portals** where your full profile, resume, and answers can be submitted properly. Easy Apply is completely excluded because:
- Easy Apply uses a simplified form that doesn't allow rich answers or custom cover letters
- Company portal applications are more impactful and professional
- The system is specifically built to navigate multi-page company portals

---

## Troubleshooting

| Problem | Solution |
|---|---|
| `"No LinkedIn session found"` | Run `node index.js --mode=session` |
| `"LinkedIn session expired"` | Run `node index.js --mode=session` again |
| `"Resume not found"` | Copy resume to `resume/base_resume.docx` |
| LinkedIn shows CAPTCHA | Wait 1-2 hours, then re-run `--mode=session` |
| `0 new portal jobs` found | LinkedIn may have mostly Easy Apply results. Try different search terms or wait a day |
| Local Chrome required but not available | Run `launch-chrome.bat` first, keep Chrome open, then re-run |
| Browser opens then closes | Your session expired — re-run `--mode=session` |
| Form fields not filling | ATS may be non-standard — system pauses, you fill manually + your answer is learned |
| `"Cannot find module"` error | Run `npm install` in the terminal |
| Answer bank not filling | Check `config/answers.json` exists and is valid JSON |
| Portal requires account | System auto-fills name, email, password from profile.json |
| Dropdown not matching | Check the value in `src/synonyms.js` alias tables, or the system will ask you |
| `"database is locked"` | Another mode is already running — close it first, then retry |
| Stuck on same page repeatedly | System detects this after 3 attempts and shows the takeover menu |
| Workday custom dropdowns not working | System uses `aria-haspopup="listbox"` strategy — if it fails, take over and type your answer |
| Career page finds 0 jobs | The URL may not be the jobs listing page — navigate to the company's career search/results page and use that URL |
| Career page search not working | Some career pages use JavaScript-heavy search that may not respond to automated typing — the system still scans all visible links |
| Dashboard links not clickable | Use VS Code terminal or Windows Terminal — old cmd.exe does not support clickable links |
| Applied manually but status not updated | Use "Mark as Job Applied Manually" from the interactive menu while the job is being processed |

---

## Privacy - What Gets Saved and Where

| Data | Stored at | Leaves your computer? |
|---|---|---|
| LinkedIn session cookie | `data/applications.db` | Never |
| Your resume | `resume/base_resume.docx` | Only uploaded to portals you approve |
| Pre-written answers | `config/answers.json` | Only entered into forms you review |
| Learned answers | `data/applications.db` (answer_store) | Only entered into forms you review |
| Application history | `data/applications.db` | Never |
| Company list | `config/companies.json` (local only) | Never |
| Portal password | `config/profile.json` (local only) | Only entered on portal registration pages |

Everything stays on your computer. Nothing is sent to any external server.

---

## Technical Architecture (For Reference)

```
User runs: node index.js --mode=scrape
    |
    v
index.js -> asks: LinkedIn / Career pages / Both?
    |                    |
    v                    v
scraper.js           career-scraper.js
(LinkedIn search)    (visits companies.json URLs)
    |                    |
    v                    v
    +-----> tracker.insertJob() <-----+
                |
                v
         data/applications.db
                |
                v
User runs: node index.js --mode=apply
    |
    v
index.js -> loads profile.json -> calls applier.runApplyQueue(profile)
    |
    v
applier.js:
  1. Loads answers.json (74 static patterns)
  2. Merges with learned answers from DB (priority 4)
  3. Connects to local Chrome via CDP port 9222
  4. For each job in queue:
     a. LinkedIn job? -> clicks Apply -> resolves company portal URL
        Career page job? -> navigates directly to job_url
     b. detectATS(url) -> returns ATS name + optimized selectors
     c. Main page loop (up to 25 pages):
        - isRegistrationPage? -> fillRegistration (name, email, password)
        - fillPage (profile fields + answer bank + consent checkboxes)
        - fillWorkHistory (5 positions)
        - fillEducation (2 degrees)
        - Handle unfilled questions -> interactive menu
        - detectPageType -> clickNext or pause at Submit
        - Stuck detection (fingerprint comparison)
     d. Final review -> user clicks Submit -> mark as applied
  5. Session summary with stats
```
