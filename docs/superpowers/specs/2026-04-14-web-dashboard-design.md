# Job Auto-Apply Web Dashboard — Design Spec

**Date:** 2026-04-14
**Author:** Bhairavi Jangale + Claude (Senior UI/UX Design Advisor)
**Status:** Approved

---

## 1. Overview

A full-featured web application that replaces the CLI dashboard for the Job Auto-Apply system. Built as both a daily-use personal command center and a portfolio-caliber showcase piece demonstrating senior-level product design thinking.

**Tech Stack:** Next.js 14+ (App Router) + Tailwind CSS
**Data Layer:** Direct integration with existing SQLite DB (`data/applications.db`) and Node.js modules (`tracker.js`, `matcher.js`, `resume-tailor.js`, `scraper.js`, `sheets.js`)
**Approach:** "Elevated Figma" — uses the existing Figma design as DNA (color system, typography, sidebar pattern, card style) with senior-level refinements for a shipped-product feel.

---

## 2. Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Purpose | Both: functional tool + portfolio piece | Every screen works with real data AND looks interview-ready |
| Tech stack | Next.js + Tailwind CSS | API routes import existing Node modules directly; file-based routing; Tailwind matches Figma tokens |
| Data source | Live from day one | Backend is battle-tested; real data is more compelling than mocks; avoids throwaway work |
| Dark mode | Light + Dark toggle | Portfolio expectation in 2026; purple primary looks stunning on dark backgrounds |
| Navigation | Grouped sidebar (5 groups) | Preserves Figma's sidebar aesthetic, maps to real features |
| Design approach | Elevated Figma | Respects existing design work, adds senior-level polish (contextual panels, micro-interactions, empty states) |

---

## 3. Design System Foundation

### 3.1 Color Tokens

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `primary` | `#7054C7` | `#9B85E3` | Active nav, buttons, chart bars, badges |
| `primary-subtle` | `#F5F2FA` | `#2A2440` | Active nav bg, skill tags, hover states |
| `accent-teal` | `#33BFA6` | `#4DD9BE` | Interview bars, success indicators |
| `accent-orange` | `#F29933` | `#FFB35C` | Likes, warnings, pending states |
| `accent-red` | `#E54D4D` | `#FF6B6B` | Negative trends, errors, rejected |
| `accent-green` | `#21B873` | `#3DD994` | Positive trends, applied, success |
| `bg-page` | `#F8F8F9` | `#111114` | Page background |
| `bg-card` | `#FFFFFF` | `#1C1C21` | Cards, sidebar, panels |
| `bg-elevated` | `#F9F9FA` | `#252529` | Table headers, hover rows |
| `border` | `#EDEDF0` | `#2E2E35` | Card borders, dividers |
| `text-primary` | `#212126` | `#F0F0F2` | Headings, main text |
| `text-secondary` | `#808087` | `#9999A1` | Labels, descriptions |
| `text-muted` | `#A6A6AD` | `#66666E` | Timestamps, tertiary info |

### 3.2 Typography (Inter)

| Style | Weight | Size | Usage |
|-------|--------|------|-------|
| Display | Bold (700) | 28px | Welcome heading |
| H1 | Semi Bold (600) | 18px | Page titles |
| H2 | Semi Bold (600) | 14px | Card/section titles |
| Body | Regular (400) | 14px | Content text |
| Caption | Medium (500) | 12px | Stat labels, legends |
| Tiny | Regular (400) | 11px | Timestamps, section labels |

### 3.3 Component Library

| Component | Description |
|-----------|-------------|
| StatCard | Icon, label, big number, trend indicator with hover lift animation |
| DataTable | Sortable columns, inline status badges, hover row actions, pagination |
| StatusBadge | Pill with dot: New (blue), Applied (green), Interview (teal), Rejected (red), Skipped (gray), Error (red outline) |
| SidebarNav | Grouped links with icons, collapsible to 64px, active state with primary-subtle bg and left purple border |
| SearchBar | Input with icon, keyboard shortcut hint (Cmd+K) |
| ChartCard | White card wrapping any chart with header, legend, and optional dropdown |
| ContextPanel | Right-side 360px panel, content changes per page, slides in with 300ms ease-out |
| EmptyState | Illustration + message + CTA button |
| Toast | Bottom-right notification for async operations, auto-dismiss after 5s with progress bar |
| ConfirmModal | For destructive/long-running actions, backdrop fade + scale-up animation |
| SkeletonLoader | Pulsing gray blocks matching each component's exact shape |
| CommandPalette | Cmd+K overlay with fuzzy search across jobs, commands, and navigation |

### 3.4 Layout Shell

Three-column layout: Sidebar (220px, collapsible to 64px) + Main Content (flex) + Context Panel (360px, contextual per page).

- Sidebar contains: Logo ("AutoApply" with 3 colored dots), grouped navigation (MAIN, JOB BOARD, RESUME, INSIGHTS, SYSTEM), dark mode toggle, user profile footer
- Context Panel shows on: Dashboard (profile), Jobs (job detail), Applications (application detail), Hiring Posts (post detail), Saved Resumes (resume preview), Resume Tailor (live preview — uses 50/50 split instead)
- Context Panel hidden on: Analytics (full-width charts), Settings (full-width forms)

### 3.5 Navigation Structure

```
MAIN
  Dashboard

JOB BOARD
  Jobs
  Applications
  Hiring Posts

RESUME
  Resume Tailor
  Saved Resumes

INSIGHTS
  Analytics

SYSTEM
  Settings
```

---

## 4. Page Designs

### 4.1 Dashboard

**Layout:** Main content + Context Panel (profile)

**Components:**
- **Header:** "Welcome, Bhairavi!" with dynamic time-of-day greeting + date + search bar + notification bell with unread badge
- **Stat Cards Row (4):**
  - Total Jobs Found — from `tracker.getStats().total`, trend vs last 7 days
  - Applied — from `tracker.getStats().applied`, trend vs last 7 days
  - Pending Review — `new + pending_review` count
  - Success Rate — `applied / total * 100`, trend vs last month
- **Job Application Statistics Chart:** Dual bar chart (purple = applications, teal = interviews), data from `jobs` table grouped by `date_found` month, hover tooltips, Weekly/Monthly/All Time dropdown
- **Resume Analytics Card:**
  - Resumes Generated (count of files in `output/resumes/`)
  - Avg ATS Score (from resume tailor scoring)
  - Companies Covered (unique companies across resumes)
  - Segmented progress bar visualization
- **Recent Activity Feed:** Timeline-style list of last 10 system actions (scrapes, resume generations, applications), each clickable to navigate to relevant page, "View All" goes to Applications
- **Context Panel:** Real profile data from `profile.json` — name, title, experience (5 entries from workHistory), education (2 entries), skills tags from `profile.json.skills`

### 4.2 Jobs Board

**Layout:** Main content + Context Panel (job detail)

**Components:**
- **Header:** "Jobs" with total count badge + "Scrape Now" primary button + "Export CSV" secondary button
- **Filter Bar (horizontal, sticky):** Status (multi-select), Score (range slider or presets), Company (searchable dropdown), Location, Source (LinkedIn/Career Page), Date Found — with "Clear All" reset
- **Jobs Table:** Columns: Score (color-coded circle), Job Title (bold, clickable), Company, Location (with Remote badge), Status (StatusBadge), Source (pill), Found (relative time), Actions (overflow menu: Apply, Skip, Tailor Resume, Open URL). Row click opens Context Panel. Sortable by any column. Pagination 25/page. Bulk actions via checkbox column.
- **Context Panel (Job Detail):** Job title + company + score badge, status dropdown (inline change), location + date + source, matched keywords as tag pills, LinkedIn URL + Portal URL (clickable), action buttons (Apply Now, Tailor Resume, Skip with note), editable notes field
- **Scrape Modal:** Source picker (LinkedIn/Career Pages/Hiring Posts checkboxes), shows search terms from keywords.json, warning about duration, Cancel + Start Scrape buttons. Scrape runs async, toast notification on completion.
- **Empty State:** Illustration + "No jobs match your filters" + "Scrape Now" CTA

### 4.3 Applications

**Layout:** Main content + Context Panel (application detail)

**Components:**
- **Header:** "Applications" with count badge + view toggle (Kanban / Table / Timeline) + status/company/date filters
- **Stats Bar:** Pipeline summary: "47 New -> 3 Reviewing -> 28 Applied -> 15 Skipped -> 4 Errors | Conversion: 29%"
- **Kanban View (default):** 5 columns (New, Reviewing, Applied, Skipped, Error). Cards show company, title, score badge, date, 2-3 keyword tags. Drag-and-drop between columns updates status. Cards sorted by score within column. Card click opens Context Panel.
- **Table View:** Filtered to jobs with status !== 'new'. Columns: all Jobs table columns + Applied Date, ATS platform (from ats-detect), Resume Used (link), Notes (inline editable).
- **Timeline View:** Vertical chronological feed of all application actions grouped by date. Each entry shows action type icon, description, and status badge.
- **Context Panel (Application Detail):** Full job details, application timeline (Found -> Reviewed -> Resume Generated -> Portal Opened -> Applied), resume download link, portal URL, ATS detected badge, form fields filled list, error log if applicable, quick actions (change status, add note, open portal, re-tailor resume).

### 4.4 Resume Tailor

**Layout:** Two-panel 50/50 split (no sidebar context panel)

**Left Panel (Input):**
- **Job Selection:** Three input methods — pick from saved jobs (dropdown), paste JD manually (textarea), load from file
- **Company + Title fields:** Auto-filled when selecting from saved jobs
- **Mode Toggle:** Auto (AI generates bullets via callLLM) vs Manual (section-by-section paste as expandable accordion)
- **Generate Button:** Large purple CTA. Loading state shows step-by-step progress (extracting keywords -> analyzing sections -> rewriting bullets -> scoring ATS match)
- **ATS Score Card (post-generation):** Circular progress gauge with percentage, matched keywords (green pills), missing keywords (red pills), section breakdown
- **Recent Generations:** Collapsible list of last 5 resumes with company, title, ATS score, date, Open/Download links

**Right Panel (Preview):**
- **Document Preview:** Resume rendered as styled page matching DOCX layout. Changed content highlighted with purple left-border. Diff toggle between "Changes Only" and "Clean" views. Zoom controls.
- **Download Actions:** DOCX + PDF buttons. Auto-generated filename: `Company_Title_Resume.docx`

### 4.5 Hiring Posts

**Layout:** Main content + Context Panel (post detail)

**Components:**
- **Header:** "Hiring Posts" with count badge + stats pills (Pending/Replied/Total) + "Scrape Hiring Posts" button
- **Filter Bar:** Status (All/Pending/Replied), Date range, search by poster name or content
- **Posts Feed (card-based):** Each card shows: avatar (first letter of name in colored circle), poster name (bold) + headline, location, post preview (200 chars with "Show more"), action buttons (View Post, Mark Replied toggle, Open in LinkedIn), status badge (Pending orange / Replied green)
- **Context Panel (Post Detail):** Full post text, poster info, post URL, date found, reply status toggle, editable notes, suggested action linking to related jobs in Jobs board
- **Empty State:** Illustration + "No hiring posts yet" + "Scrape Hiring Posts" CTA

### 4.6 Saved Resumes

**Layout:** Main content + Context Panel (resume preview)

**Components:**
- **Header:** "Saved Resumes" with count badge + view toggle (Grid/List) + sort (Most Recent, Company A-Z, Highest ATS Score) + search + format/score filters
- **Stats Bar:** "92 Resumes, 68 Companies, 45 with PDF, Avg ATS Score: 84%"
- **Grid View (default):** Cards with document thumbnail (DOCX icon + company initial overlay), company name (bold), job title, ATS score mini bar (color-coded), format badges (DOCX/PDF), date. Hover overlay with quick actions (Preview, Download DOCX, Download PDF, Delete).
- **List View:** Compact table with Company, Job Title, ATS Score, Format, Generated date, Actions.
- **Context Panel (Resume Preview):** Rendered resume content, file info (name, size, date), ATS score, associated job link, download buttons (DOCX + PDF), "Re-tailor" action, delete with confirmation modal.
- **Empty State:** "No resumes generated yet" + CTA to Resume Tailor

### 4.7 Analytics

**Layout:** Full-width (no context panel)

**Components:**
- **Header:** "Analytics" + global date range picker (Last 7d / 30d / 90d / All Time)
- **Row 1 — Summary Cards (5):** Total Jobs Found, Applied, Skipped, Errors, Apply Rate — each with trend indicator
- **Row 2 — Two Charts:**
  - Application Funnel (horizontal bar): Jobs Found -> Reviewed -> Applied -> Interview -> Offer, with conversion percentages
  - Jobs by Source (donut): LinkedIn vs Career Pages with center total label
- **Row 3 — Two Charts:**
  - Applications Over Time (line chart): Two lines (Jobs Found purple, Applied teal) with filled gradient areas, hover tooltips
  - Top Companies (horizontal bar, top 10): Company name + bar + job count
- **Row 4 — Two Charts:**
  - ATS Score Distribution (histogram): Score ranges on X, count on Y, bars colored by range (red to green), average line overlay
  - ATS Platform Breakdown (horizontal bar): Workday, Greenhouse, Lever, iCIMS, etc. with counts and percentages
- **Row 5 — Full Width:**
  - Location Distribution (horizontal bar chart, top 15 locations): Location name + bar + count
- **Chart Library:** Recharts (React-native, composable, Tailwind-compatible, dark mode support)

### 4.8 Settings

**Layout:** Full-width (no context panel), tabbed interface

**Tab 1 — Profile:** Editable form for `profile.json`. Sections: Personal Information (name, email, phone, LinkedIn, portfolio, address), Work Authorization (US auth, sponsorship, visa status), Work History (collapsible cards with edit/delete, add new), Education (cards with edit/delete), EEO Defaults (dropdowns).

**Tab 2 — Search & Keywords:** Editable `keywords.json`. Sections: Search Terms (editable list with add/remove), Negative Keywords (tag pills with add/remove), Skill Keywords (tag pills with edit all/add), Scoring Weights (sliders that must sum to 100), Filters (toggles and inputs for datePostedWithin, excludeEasyApply, h1bOnly, useCompanyWhitelist, minimumScore, location mode), Preferred Locations (tag pills with add/remove).

**Tab 3 — API Keys:** Masked key inputs with show/hide toggle for Gemini API Key, Groq API Key, Google Script URL, SMTP config. Validation indicator (green check / red X) and test button for each.

**Tab 4 — Scheduler:** Enable/disable toggle, cron expression input with human-readable label, timezone dropdown, run-on-startup toggle, max jobs per run input, next/last run info, "Run Now" button.

**Tab 5 — Answers:** Searchable list of all entries from `answer_store` table. Each row shows question text, answer, times used count, edit/delete actions. From `config/answers.json` static entries shown as read-only.

**Save Behavior:** Auto-save with debounce. Status indicator: "All changes saved" or "Unsaved changes" with explicit Save button.

---

## 5. Interactions & Polish

### 5.1 Page Transitions
- Route changes: content area fades in with 200ms ease-out, sidebar stays fixed
- No full-page reloads (Next.js client-side navigation)

### 5.2 Loading States
- Skeleton loaders for every component matching exact shapes (stat cards, table rows, charts, document previews)
- Dashboard: 4 skeleton stat cards + skeleton chart + skeleton table rows
- Jobs table: skeleton rows with alternating widths

### 5.3 Micro-interactions

| Element | Interaction |
|---------|------------|
| Stat cards | Hover: 2px lift + subtle shadow (200ms) |
| Table rows | Hover: bg shifts to `bg-elevated` |
| Sidebar nav | Active: left 3px purple border slides in |
| Status badges | Click: dropdown with smooth height animation |
| Kanban cards | Drag: 4px shadow lift, drop zone highlights |
| Chart bars | Hover: bar brightens, tooltip fades in |
| Buttons | Click: scale to 0.97, spring back |
| Dark mode toggle | Sun/moon icon rotation 300ms, page colors crossfade |
| Toast | Slide in from bottom-right, auto-dismiss 5s with progress bar |
| Context panel | Slide from right 300ms ease-out |
| Modal | Backdrop fade in, modal scales from 0.95 with spring |
| Command palette (Cmd+K) | Drop from top with backdrop blur |

### 5.4 Toast Notification System
- Success (green): Resume generated, job applied, scrape complete
- Info (blue): Scrape started, settings saved
- Warning (orange): API key near quota, no new jobs found
- Error (red): Scrape failed, API error
- Auto-dismiss after 5s with visual progress bar

### 5.5 Command Palette (Cmd+K)
- Sections: Navigation (go to any page), Actions (start scrape, generate resume, toggle dark mode), Recent Jobs (fuzzy search by title/company)
- Keyboard navigable (arrow keys + enter)
- Most recently used items float to top

### 5.6 Responsive Behavior

| Breakpoint | Sidebar | Context Panel | Layout |
|-----------|---------|---------------|--------|
| Desktop (>1280px) | Full 220px | 360px right panel | 3-column |
| Laptop (1024-1280px) | Collapsed 64px icons | 320px overlay | 2-column |
| Tablet (768-1024px) | Hidden, hamburger menu | Full-screen slide-over | 1-column |
| Mobile (<768px) | Bottom tab bar | Full-screen | 1-column stack |

### 5.7 Accessibility
- Full keyboard navigation with logical tab order
- Focus rings (purple outline) on all interactive elements
- ARIA labels on all icon-only buttons
- Color contrast meets WCAG AA in both light and dark themes
- Screen reader announcements for toasts and status changes

---

## 6. Data Integration

All data flows through Next.js API routes that import existing Node.js modules:

| API Route | Module | Purpose |
|-----------|--------|---------|
| `GET /api/stats` | `tracker.getStats()` | Dashboard stat cards |
| `GET /api/jobs` | `tracker.getJobsByStatus()`, `tracker.getAllJobs()` | Jobs table, filters |
| `POST /api/jobs/scrape` | `scraper.scrapeAll()` | Trigger LinkedIn scrape |
| `PATCH /api/jobs/[id]` | `tracker.updateJobStatus()` | Change job status |
| `GET /api/applications` | `tracker.getApplicationByJobId()` | Applications pipeline |
| `POST /api/resume/generate` | `resume-tailor.tailorResume()` | Generate tailored resume |
| `GET /api/resumes` | `fs.readdir(output/resumes/)` | Saved resumes gallery |
| `GET /api/hiring-posts` | `tracker.getPendingHiringPosts()` | Hiring posts feed |
| `PATCH /api/hiring-posts/[id]` | `tracker.updateHiringPostStatus()` | Mark as replied |
| `GET /api/analytics` | `tracker.getAllJobs()` + aggregation | All chart data |
| `GET /api/settings/profile` | `fs.readFile(config/profile.json)` | Profile settings |
| `PUT /api/settings/profile` | `fs.writeFile(config/profile.json)` | Save profile |
| `GET /api/settings/keywords` | `fs.readFile(config/keywords.json)` | Keywords settings |
| `PUT /api/settings/keywords` | `fs.writeFile(config/keywords.json)` | Save keywords |
| `GET /api/answers` | `tracker.getAllStoredAnswers()` | Answer store |

Guard rails:
- Scrape triggers require confirmation modal
- Resume generation shows preview before saving
- Settings changes validate before writing to config files
- All write operations use optimistic UI with rollback on error

---

## 7. File Structure

```
web/
  app/
    layout.tsx              # Root layout with sidebar, dark mode provider
    page.tsx                # Dashboard (default route)
    jobs/
      page.tsx              # Jobs Board
    applications/
      page.tsx              # Applications (Kanban/Table/Timeline)
    resume-tailor/
      page.tsx              # Resume Tailor (split panel)
    saved-resumes/
      page.tsx              # Saved Resumes gallery
    hiring-posts/
      page.tsx              # Hiring Posts feed
    analytics/
      page.tsx              # Analytics charts
    settings/
      page.tsx              # Settings (tabbed)
    api/
      stats/route.ts
      jobs/route.ts
      jobs/[id]/route.ts
      jobs/scrape/route.ts
      applications/route.ts
      resume/generate/route.ts
      resumes/route.ts
      hiring-posts/route.ts
      hiring-posts/[id]/route.ts
      analytics/route.ts
      settings/profile/route.ts
      settings/keywords/route.ts
      answers/route.ts
  components/
    layout/
      Sidebar.tsx
      ContextPanel.tsx
      CommandPalette.tsx
    ui/
      StatCard.tsx
      StatusBadge.tsx
      DataTable.tsx
      ChartCard.tsx
      Toast.tsx
      ConfirmModal.tsx
      SkeletonLoader.tsx
      EmptyState.tsx
      SearchBar.tsx
    charts/
      BarChart.tsx
      LineChart.tsx
      DonutChart.tsx
      FunnelChart.tsx
      Histogram.tsx
    pages/
      dashboard/
      jobs/
      applications/
      resume-tailor/
      saved-resumes/
      hiring-posts/
      analytics/
      settings/
  lib/
    db.ts                   # SQLite connection (imports tracker.js)
    theme.ts                # Dark mode context + color tokens
    utils.ts                # Shared helpers
  styles/
    globals.css             # Tailwind base + custom properties for color tokens
  tailwind.config.ts        # Extended with design system tokens
  next.config.js
  package.json
```

---

## 8. Dependencies

| Package | Purpose |
|---------|---------|
| next | Framework (App Router) |
| react, react-dom | UI library |
| tailwindcss | Styling |
| recharts | Chart library |
| @dnd-kit/core, @dnd-kit/sortable | Kanban drag-and-drop |
| cmdk | Command palette (Cmd+K) |
| sonner | Toast notifications |
| next-themes | Dark mode toggle |
| better-sqlite3 | SQLite (already installed) |
| mammoth | DOCX preview rendering (already installed) |
| jszip | DOCX manipulation (already installed) |
