# AutoApply Desktop App — User Guide

**For:** Bhairavi Jangale | MS HCI @ ASU  
**App location:** `D:\Job_Auto_Apply\dist\win-unpacked\AutoApply.exe`

---

## What the Desktop App Is

AutoApply is a Windows desktop application that automates your job search.  
It scrapes LinkedIn and company career pages, scores jobs against your profile, auto-fills application forms, and tracks everything in one place — all from a visual dashboard.

> The app runs a local server in the background on port **3001**. The splash screen ("Starting up…") appears while that server boots. Once it disappears, the app is fully ready.

---

## Opening the App

1. Go to `D:\Job_Auto_Apply\dist\win-unpacked\`
2. Double-click **`AutoApply.exe`**
3. The splash screen appears while the server starts
4. The main window opens automatically once ready

**To close:** Clicking the X button minimizes the app to the **system tray** (bottom-right of your taskbar). It keeps running in the background.  
**To fully quit:** Right-click the tray icon → Quit.

---

## First-Time Setup (Required Once)

Before using the app, complete these steps in a terminal (`Ctrl + `` in VS Code`):

### Step 1 — Copy your resume
```
copy "C:\Users\AMIT NEMADE\Contacts\Desktop\Bhairavi Jangale Resume (1).docx" "D:\Job_Auto_Apply\resume\base_resume.docx"
```

### Step 2 — Verify everything is in place
```
node index.js --mode=setup
```
All items should show green checkmarks.

### Step 3 — Link your LinkedIn account (one time only)
```
launch-chrome.bat        ← double-click this first
node index.js --mode=session
```
Log into LinkedIn in the Chrome window that opens, then press Enter in the terminal.  
> Your password is never stored — only a temporary login cookie. Repeat this step every 2–4 weeks when the session expires.

---

## The Dashboard (Home Screen)

The dashboard is the first screen you see after the app loads.

### Greeting & date
Shows your name, today's date, and a status line confirming the system is running.

### Scrape Jobs — 4 buttons

| Button | What it does |
|---|---|
| **LinkedIn** | Searches LinkedIn for jobs matching your search terms (skips Easy Apply, saves company portal jobs only) |
| **Company Portals** | Visits each company URL listed in `config/companies.json` and finds matching roles |
| **Both** | Runs LinkedIn + company portals back-to-back |
| **Hiring Posts** | Scans LinkedIn hiring posts and social job announcements |

Click any button to start a scrape. A spinner appears while it runs. New jobs sync to Google Sheets as they are found.

### Quick Access — 3 shortcuts

| Link | Goes to |
|---|---|
| **My Profile** | Settings → edit your personal info and search keywords |
| **Applications** | Your job board (Kanban view) |
| **Tailor Resume** | AI resume tailoring tool |

### Stats sidebar (right column)

| Stat | Meaning |
|---|---|
| **Total Jobs** | All jobs ever tracked |
| **Applied** | Jobs you've submitted |
| **Pending Review** | Jobs waiting for your action |
| **Success Rate** | Applied ÷ Total (%) |

---

## Applications Page

A visual **Kanban board** of every job the system has found.

### Columns

| Column | Meaning |
|---|---|
| **New** | Found and scored — ready to apply |
| **Reviewing** | Currently open in the apply workflow |
| **Applied** | You clicked Submit and marked as applied |
| **Skipped** | You chose to skip this job |
| **Error** | The portal had a problem the system couldn't resolve |

### Switching views
Use the toggle in the top-right to switch between **Kanban** (card grid) and **Table** (spreadsheet list).

### Moving a card
Drag any job card to a different column to update its status, or use the status controls on the card directly.

### What each card shows
- Company name and job title
- Match score (color-coded — higher is better)
- Time since it was found
- Source (LinkedIn or company career page)

---

## Jobs Page

Full list of all scraped jobs with filtering and search.  
Use this to browse everything in the database before deciding what to apply to.

---

## Resume Tailor Page

Paste a job description and the tool generates a tailored version of your resume optimized for that specific role and its ATS keywords.

**How to use:**
1. Go to a job posting in your browser
2. Copy the full job description
3. Paste it into the text box on this page
4. Click **Tailor** — a customized resume version is generated
5. Download or copy the result

---

## Saved Resumes Page

All previously tailored resume versions are saved here automatically.  
Click any entry to view, copy, or re-download it.

---

## Hiring Posts Page

Scans LinkedIn for posts where hiring managers announce open roles directly (e.g. "We're hiring a UX Designer…").  
These are often not listed on job boards yet, giving you an early advantage.

Click **Scan Hiring Posts** (or use the Dashboard button) to refresh results.

---

## Analytics Page

Charts and trends for your job search:
- Applications over time
- Score distribution of found jobs
- Top companies appearing in results
- Apply rate and success rate over time

---

## Logs Page

Real-time log output from scraping and apply sessions.  
Use this to see exactly what the automation is doing or to diagnose why a job failed.

---

## Settings Page

Five tabs for configuring everything about the app.

### Profile tab
Edit your personal information used to auto-fill application forms:
- First name, last name, email, phone
- LinkedIn URL, portfolio URL

Click **Save Profile** after making changes.

> For deeper profile fields (work history, education, address, EEO), edit `config/profile.json` directly in VS Code.

---

### Keywords tab
Controls what jobs the system searches for.

**Search Terms** — one job title per line. Each term searches up to 8 LinkedIn pages.  
Example:
```
UX Designer
UI/UX Designer
Product Designer
Motion Designer
```

Click **Save Keywords** after editing.

> To change the date filter (24 hrs vs 7 days) or minimum score threshold, edit `config/keywords.json` directly.

---

### Scheduler tab

Three automation toggles:

| Toggle | What it does |
|---|---|
| **Auto start application** | Launches AutoApply automatically every time you turn on your laptop |
| **Auto job scrape on login** | Runs a LinkedIn scrape automatically when AutoApply starts |
| **Auto apply to jobs** | Automatically starts the apply queue when AutoApply starts (runs 10 minutes after scrape) |

Toggle any switch to enable or disable — changes save instantly.

---

### API Keys tab
API keys (for Google Sheets, email, etc.) are stored in the `.env` file at `D:\Job_Auto_Apply\.env`.  
Edit that file directly in VS Code to update any key.

---

### Answers tab
Shows every answer the system has **learned** from your previous sessions.

- **Question text** — the question the portal asked
- **Your answer** — what you typed (now reused automatically)
- **Used N times** — how many portals have already used this answer

The more you use the app, the fewer manual answers you'll need to type.

---

## Running the Apply Workflow (from the Terminal)

The apply step currently runs in the terminal, not the GUI.  
Here's the exact workflow:

```
1. Open VS Code terminal (Ctrl + `)
2. Make sure launch-chrome.bat is running (double-click it if not)
3. node index.js --mode=apply
```

For each job in your queue:
1. A preview of the job appears — you choose **Apply**, **Skip**, or **Stop**
2. The system opens the company portal in your Chrome window
3. It auto-fills every page (name, email, resume, work history, education, screening questions)
4. If it gets stuck, it shows a menu — you can type an answer, take over manually, or skip
5. At the end, **you review the form in Chrome and click Submit yourself**
6. Come back to the terminal and select **"I clicked Submit"**
7. The system moves to the next job

> Nothing is ever auto-submitted. You always click the final Submit button.

---

## System Tray

When you close the app window, AutoApply keeps running in the **system tray** (bottom-right corner of your taskbar, near the clock).

| Tray action | What it does |
|---|---|
| **Single click** | Re-opens the main window |
| **Right-click → Quit** | Fully stops the app and its background server |

---

## Daily Workflow (Once Setup is Done)

```
Morning routine (5 minutes):
  1. AutoApply starts automatically (if Auto Start is on)
     — OR — double-click AutoApply.exe
  2. Dashboard → click LinkedIn or Both to scrape fresh jobs
  3. Applications page → review what's new
  4. Terminal → node index.js --mode=apply → work through your queue

Every 2–4 weeks:
  Terminal → node index.js --mode=session   ← re-link LinkedIn
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Splash screen stays on too long | Server is starting — wait 15–30 seconds. If it hangs, close and reopen the app. |
| App window is blank / white | The local server hasn't started yet. Wait a moment and refresh (`Ctrl + R`). |
| Scrape button spins forever | A scrape may already be running. Wait for it to finish, then try again. |
| "0 new jobs found" | LinkedIn may have mostly Easy Apply results, or session expired. Run `node index.js --mode=session` to re-link. |
| Stats show 0 on Dashboard | The database may be empty — run a scrape first. |
| App doesn't appear on taskbar | Check the system tray (bottom-right). Click the AutoApply icon to restore the window. |
| Settings don't save | Check that `config/profile.json` and `config/keywords.json` are not open in another editor. |
| Learned answers not showing | They populate after your first apply session where you typed an answer manually. |

---

## File Locations — Quick Reference

| File | What's in it |
|---|---|
| `config/profile.json` | Your personal info, work history, education, legal, EEO |
| `config/keywords.json` | Search terms, score threshold, date filter, cron schedule |
| `config/answers.json` | 74 pre-built answers to screening questions |
| `config/companies.json` | Company career page URLs for direct scraping |
| `resume/base_resume.docx` | Your resume — uploaded to every portal |
| `data/applications.db` | All tracked jobs + your learned answers |
| `.env` | API keys (Google Sheets, email, etc.) |
| `dist/win-unpacked/AutoApply.exe` | The desktop app executable |
| `launch-chrome.bat` | Opens Chrome in debug mode (required before applying) |

---

*For the full CLI reference and technical details, see `GUIDE.md`.*
