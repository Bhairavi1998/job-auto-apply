# Web Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an 8-page Next.js web dashboard that replaces the CLI, powered by the existing SQLite DB and Node.js modules, with light/dark mode and portfolio-caliber polish.

**Architecture:** Next.js App Router with API routes that import existing CommonJS modules (`tracker.js`, `scraper.js`, `resume-tailor.js`, etc.) directly. Server components for data fetching, client components for interactivity. Tailwind CSS with CSS custom properties for theme tokens. The web app lives in a `web/` subdirectory with its own `package.json`, importing backend modules via relative paths (`../../src/tracker`).

**Tech Stack:** Next.js 14+, React 18+, Tailwind CSS 3+, Recharts (charts), @dnd-kit (Kanban), cmdk (command palette), sonner (toasts), next-themes (dark mode), better-sqlite3 (existing)

**Spec:** `docs/superpowers/specs/2026-04-14-web-dashboard-design.md`

---

## File Structure

```
web/
  package.json
  next.config.js
  tailwind.config.ts
  tsconfig.json
  postcss.config.js
  app/
    layout.tsx                    # Root layout — sidebar, providers, theme
    page.tsx                      # Dashboard
    jobs/page.tsx                 # Jobs Board
    applications/page.tsx         # Applications
    resume-tailor/page.tsx        # Resume Tailor
    saved-resumes/page.tsx        # Saved Resumes
    hiring-posts/page.tsx         # Hiring Posts
    analytics/page.tsx            # Analytics
    settings/page.tsx             # Settings
    globals.css                   # Tailwind base + CSS custom properties
    api/
      stats/route.ts              # GET — dashboard stats
      jobs/route.ts               # GET — list jobs with filters
      jobs/[id]/route.ts          # PATCH — update job status/notes
      jobs/scrape/route.ts        # POST — trigger scrape
      applications/route.ts       # GET — applications data
      resume/generate/route.ts    # POST — generate tailored resume
      resumes/route.ts            # GET — list saved resumes
      resumes/[filename]/route.ts # GET — download resume file
      hiring-posts/route.ts       # GET — list hiring posts
      hiring-posts/[id]/route.ts  # PATCH — update post status
      analytics/route.ts          # GET — aggregated analytics data
      settings/profile/route.ts   # GET/PUT — profile.json
      settings/keywords/route.ts  # GET/PUT — keywords.json
      answers/route.ts            # GET/PUT/DELETE — answer store
  components/
    layout/
      Sidebar.tsx                 # Navigation sidebar with collapse
      ContextPanel.tsx            # Right-side contextual panel
      CommandPalette.tsx          # Cmd+K search overlay
      ThemeToggle.tsx             # Dark/light mode switch
    ui/
      StatCard.tsx                # Stat card with trend
      StatusBadge.tsx             # Colored status pill
      DataTable.tsx               # Sortable table with pagination
      EmptyState.tsx              # Empty state with illustration
      ConfirmModal.tsx            # Confirmation dialog
      Skeleton.tsx                # Loading skeletons
  lib/
    db.ts                         # Import tracker.js, init DB
    theme.ts                      # Theme token definitions
    utils.ts                      # Formatters, helpers
    types.ts                      # TypeScript interfaces
```

---

## Task 1: Project Scaffold + Tailwind + Theme Tokens

**Files:**
- Create: `web/package.json`
- Create: `web/next.config.js`
- Create: `web/tsconfig.json`
- Create: `web/postcss.config.js`
- Create: `web/tailwind.config.ts`
- Create: `web/app/globals.css`
- Create: `web/app/layout.tsx`
- Create: `web/app/page.tsx`
- Create: `web/lib/theme.ts`
- Create: `web/components/layout/ThemeToggle.tsx`
- Modify: `.gitignore`

- [ ] **Step 1: Create `web/package.json`**

```json
{
  "name": "job-auto-apply-web",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start"
  },
  "dependencies": {
    "next": "^14.2.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    "next-themes": "^0.3.0",
    "better-sqlite3": "^11.5.0",
    "sonner": "^1.7.0",
    "cmdk": "^1.0.0",
    "recharts": "^2.12.0",
    "@dnd-kit/core": "^6.1.0",
    "@dnd-kit/sortable": "^8.0.0",
    "@dnd-kit/utilities": "^3.2.0",
    "mammoth": "^1.12.0",
    "jszip": "^3.10.1",
    "lucide-react": "^0.460.0",
    "clsx": "^2.1.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "@types/node": "^20.0.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@types/better-sqlite3": "^7.6.0",
    "tailwindcss": "^3.4.0",
    "postcss": "^8.4.0",
    "autoprefixer": "^10.4.0"
  }
}
```

- [ ] **Step 2: Create `web/next.config.js`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow importing CommonJS modules from parent src/ directory
  transpilePackages: [],
  webpack: (config) => {
    // better-sqlite3 is a native module — must be external
    config.externals = [...(config.externals || []), 'better-sqlite3'];
    return config;
  },
};

module.exports = nextConfig;
```

- [ ] **Step 3: Create `web/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "es2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./*"],
      "@/components/*": ["./components/*"],
      "@/lib/*": ["./lib/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Create `web/postcss.config.js`**

```js
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 5: Create `web/tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: 'var(--color-primary)',
        'primary-subtle': 'var(--color-primary-subtle)',
        'accent-teal': 'var(--color-accent-teal)',
        'accent-orange': 'var(--color-accent-orange)',
        'accent-red': 'var(--color-accent-red)',
        'accent-green': 'var(--color-accent-green)',
        'bg-page': 'var(--color-bg-page)',
        'bg-card': 'var(--color-bg-card)',
        'bg-elevated': 'var(--color-bg-elevated)',
        'border-default': 'var(--color-border)',
        'text-primary': 'var(--color-text-primary)',
        'text-secondary': 'var(--color-text-secondary)',
        'text-muted': 'var(--color-text-muted)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '12px',
      },
    },
  },
  plugins: [],
};

export default config;
```

- [ ] **Step 6: Create `web/app/globals.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --color-primary: #7054C7;
  --color-primary-subtle: #F5F2FA;
  --color-accent-teal: #33BFA6;
  --color-accent-orange: #F29933;
  --color-accent-red: #E54D4D;
  --color-accent-green: #21B873;
  --color-bg-page: #F8F8F9;
  --color-bg-card: #FFFFFF;
  --color-bg-elevated: #F9F9FA;
  --color-border: #EDEDF0;
  --color-text-primary: #212126;
  --color-text-secondary: #808087;
  --color-text-muted: #A6A6AD;
}

.dark {
  --color-primary: #9B85E3;
  --color-primary-subtle: #2A2440;
  --color-accent-teal: #4DD9BE;
  --color-accent-orange: #FFB35C;
  --color-accent-red: #FF6B6B;
  --color-accent-green: #3DD994;
  --color-bg-page: #111114;
  --color-bg-card: #1C1C21;
  --color-bg-elevated: #252529;
  --color-border: #2E2E35;
  --color-text-primary: #F0F0F2;
  --color-text-secondary: #9999A1;
  --color-text-muted: #66666E;
}

@layer base {
  body {
    @apply bg-bg-page text-text-primary font-sans antialiased;
  }
}
```

- [ ] **Step 7: Create `web/lib/theme.ts`**

```ts
export const themeConfig = {
  attribute: 'class',
  defaultTheme: 'light',
  enableSystem: false,
  storageKey: 'autoapply-theme',
} as const;
```

- [ ] **Step 8: Create `web/components/layout/ThemeToggle.tsx`**

```tsx
'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';

export default function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className="w-9 h-9" />;

  return (
    <button
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="p-2 rounded-lg hover:bg-bg-elevated transition-colors duration-200"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? (
        <Sun className="w-5 h-5 text-text-secondary" />
      ) : (
        <Moon className="w-5 h-5 text-text-secondary" />
      )}
    </button>
  );
}
```

- [ ] **Step 9: Create `web/app/layout.tsx`**

```tsx
import type { Metadata } from 'next';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import { themeConfig } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'AutoApply — Job Application Dashboard',
  description: 'AI-powered job application tracking and resume tailoring',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider {...themeConfig}>
          <div className="flex h-screen overflow-hidden">
            {/* Sidebar will be added in Task 2 */}
            <main className="flex-1 overflow-y-auto">
              {children}
            </main>
          </div>
          <Toaster position="bottom-right" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
```

- [ ] **Step 10: Create `web/app/page.tsx` (placeholder)**

```tsx
export default function DashboardPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-text-primary">Welcome, Bhairavi!</h1>
      <p className="text-text-secondary mt-1">Dashboard coming soon</p>
    </div>
  );
}
```

- [ ] **Step 11: Update `.gitignore`**

Add to the end of `D:/Job_Auto_Apply/.gitignore`:

```
# Next.js
web/.next/
web/node_modules/
```

- [ ] **Step 12: Install dependencies and verify**

```bash
cd web && npm install
```

Expected: `node_modules` created, no errors.

- [ ] **Step 13: Run dev server to verify**

```bash
cd web && npm run dev
```

Expected: Next.js dev server starts on http://localhost:3000. Page shows "Welcome, Bhairavi!" with correct font and background color from theme tokens.

- [ ] **Step 14: Commit**

```bash
git add web/ .gitignore
git commit -m "feat(web): scaffold Next.js project with Tailwind + theme tokens"
git push
```

---

## Task 2: Sidebar Navigation + Layout Shell

**Files:**
- Create: `web/components/layout/Sidebar.tsx`
- Create: `web/lib/utils.ts`
- Create: `web/lib/types.ts`
- Modify: `web/app/layout.tsx`

- [ ] **Step 1: Create `web/lib/types.ts`**

```ts
// Job from SQLite database
export interface Job {
  id: number;
  job_id: string;
  title: string;
  company: string;
  location: string;
  job_url: string;
  linkedin_url: string | null;
  date_posted: string | null;
  date_found: string;
  score: number;
  matched_keywords: string[];
  easy_apply: number;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  sheet_synced: number;
}

// Stats from tracker.getStats()
export interface Stats {
  new: number;
  pending_review: number;
  applied: number;
  skipped: number;
  error: number;
  total: number;
}

// Hiring post from SQLite
export interface HiringPost {
  id: number;
  post_id: string;
  poster_name: string;
  poster_headline: string;
  location: string;
  post_preview: string;
  post_url: string;
  date_found: string;
  message_sent: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// Answer from answer_store
export interface StoredAnswer {
  id: number;
  question_hash: string;
  question_text: string;
  answer_text: string;
  category: string;
  times_used: number;
  last_used: string;
  created_at: string;
}

// Resume file info
export interface ResumeFile {
  filename: string;
  company: string;
  title: string;
  format: 'docx' | 'pdf';
  sizeBytes: number;
  createdAt: string;
}

// Navigation item
export interface NavItem {
  label: string;
  href: string;
  icon: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}
```

- [ ] **Step 2: Create `web/lib/utils.ts`**

```ts
import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function timeAgo(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatScore(score: number): 'high' | 'medium' | 'low' {
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

export function greetingByTime(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
```

- [ ] **Step 3: Create `web/components/layout/Sidebar.tsx`**

```tsx
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Briefcase, FileCheck, MessageSquare,
  FileText, FolderOpen, BarChart3, Settings,
  ChevronLeft, ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import ThemeToggle from './ThemeToggle';

const NAV_GROUPS = [
  {
    title: 'MAIN',
    items: [
      { label: 'Dashboard', href: '/', icon: LayoutDashboard },
    ],
  },
  {
    title: 'JOB BOARD',
    items: [
      { label: 'Jobs', href: '/jobs', icon: Briefcase },
      { label: 'Applications', href: '/applications', icon: FileCheck },
      { label: 'Hiring Posts', href: '/hiring-posts', icon: MessageSquare },
    ],
  },
  {
    title: 'RESUME',
    items: [
      { label: 'Resume Tailor', href: '/resume-tailor', icon: FileText },
      { label: 'Saved Resumes', href: '/saved-resumes', icon: FolderOpen },
    ],
  },
  {
    title: 'INSIGHTS',
    items: [
      { label: 'Analytics', href: '/analytics', icon: BarChart3 },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { label: 'Settings', href: '/settings', icon: Settings },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <aside
      className={cn(
        'bg-bg-card border-r border-border-default flex flex-col h-full transition-all duration-300 shrink-0',
        collapsed ? 'w-16' : 'w-[220px]'
      )}
    >
      {/* Logo */}
      <div className="px-5 pt-6 pb-2 flex items-center gap-1">
        {!collapsed && (
          <span className="font-bold text-lg text-text-primary tracking-tight">
            AutoApply
          </span>
        )}
        <span className="flex gap-[3px] ml-1">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <span className="w-2 h-2 rounded-full bg-accent-teal" />
          <span className="w-2 h-2 rounded-full bg-accent-orange" />
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <p className="text-[11px] font-medium text-text-muted tracking-[0.5px] px-2 mb-1">
                {group.title}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors duration-150',
                      active
                        ? 'bg-primary-subtle text-primary font-semibold border-l-[3px] border-primary'
                        : 'text-text-secondary hover:bg-bg-elevated'
                    )}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    {!collapsed && <span>{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 pb-4 space-y-2 border-t border-border-default pt-3">
        <div className="flex items-center justify-between px-2">
          <ThemeToggle />
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-2 rounded-lg hover:bg-bg-elevated transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4 text-text-muted" />
            ) : (
              <ChevronLeft className="w-4 h-4 text-text-muted" />
            )}
          </button>
        </div>
        {!collapsed && (
          <div className="flex items-center gap-2.5 px-2">
            <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-white text-sm font-semibold">
              B
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-text-primary truncate">Bhairavi</p>
              <p className="text-[11px] text-text-muted truncate">bjangale@asu.edu</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
```

- [ ] **Step 4: Update `web/app/layout.tsx` to include Sidebar**

Replace the full content of `web/app/layout.tsx`:

```tsx
import type { Metadata } from 'next';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import { themeConfig } from '@/lib/theme';
import Sidebar from '@/components/layout/Sidebar';
import './globals.css';

export const metadata: Metadata = {
  title: 'AutoApply — Job Application Dashboard',
  description: 'AI-powered job application tracking and resume tailoring',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider {...themeConfig}>
          <div className="flex h-screen overflow-hidden">
            <Sidebar />
            <main className="flex-1 overflow-y-auto">
              {children}
            </main>
          </div>
          <Toaster position="bottom-right" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
```

- [ ] **Step 5: Verify sidebar renders**

```bash
cd web && npm run dev
```

Expected: Sidebar renders on the left with all 5 nav groups, logo with 3 colored dots, collapse button works, dark mode toggle works, user profile shows at bottom.

- [ ] **Step 6: Commit**

```bash
git add web/
git commit -m "feat(web): add sidebar navigation with collapse + dark mode toggle"
git push
```

---

## Task 3: Database Bridge + Stats API + Shared UI Components

**Files:**
- Create: `web/lib/db.ts`
- Create: `web/app/api/stats/route.ts`
- Create: `web/components/ui/StatCard.tsx`
- Create: `web/components/ui/StatusBadge.tsx`
- Create: `web/components/ui/Skeleton.tsx`
- Create: `web/components/ui/EmptyState.tsx`

- [ ] **Step 1: Create `web/lib/db.ts`**

```ts
import path from 'path';

// Import the existing CommonJS tracker module
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const tracker = require(path.join(PROJECT_ROOT, 'src', 'tracker'));

// Initialize DB on first import
tracker.initDatabase();

export default tracker;

// Re-export for convenience with types
export function getStats() {
  return tracker.getStats();
}

export function getAllJobs() {
  return tracker.getAllJobs();
}

export function getJobsByStatus(status: string) {
  return tracker.getJobsByStatus(status);
}

export function getJobById(jobId: string) {
  return tracker.getJobById(jobId);
}

export function updateJobStatus(jobId: string, status: string, notes?: string) {
  return tracker.updateJobStatus(jobId, status, notes);
}

export function getRecentJobs(limit: number = 10) {
  return tracker.getRecentJobs(limit);
}

export function getPendingHiringPosts(limit: number = 50) {
  return tracker.getPendingHiringPosts(limit);
}

export function getHiringPostStats() {
  return tracker.getHiringPostStats();
}

export function updateHiringPostStatus(postId: string, messageSent: string) {
  return tracker.updateHiringPostStatus(postId, messageSent);
}

export function getAllStoredAnswers() {
  return tracker.getAllStoredAnswers();
}

export function getAnswerStats() {
  return tracker.getAnswerStats();
}

export function saveAnswer(question: string, answer: string, category: string) {
  return tracker.saveAnswer(question, answer, category);
}
```

- [ ] **Step 2: Create `web/app/api/stats/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { getStats, getRecentJobs } from '@/lib/db';
import path from 'path';
import fs from 'fs';

export async function GET() {
  try {
    const stats = getStats();
    const recentJobs = getRecentJobs(10);

    // Count resume files
    const resumeDir = path.resolve(__dirname, '..', '..', '..', '..', 'output', 'resumes');
    let resumeCount = 0;
    let companies = new Set<string>();
    try {
      const files = fs.readdirSync(resumeDir);
      resumeCount = files.filter(f => f.endsWith('.docx') || f.endsWith('.pdf')).length;
      files.forEach(f => {
        const parts = f.split('_');
        if (parts.length >= 2) companies.add(parts[0]);
      });
    } catch {}

    const successRate = stats.total > 0
      ? Math.round((stats.applied / stats.total) * 100)
      : 0;

    return NextResponse.json({
      stats,
      successRate,
      resumeCount,
      companiesCovered: companies.size,
      recentJobs,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 3: Create `web/components/ui/StatCard.tsx`**

```tsx
import { cn } from '@/lib/utils';
import { type LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: number | string;
  icon: LucideIcon;
  trend?: string;
  trendDirection?: 'up' | 'down' | 'neutral';
}

export default function StatCard({ label, value, icon: Icon, trend, trendDirection }: StatCardProps) {
  return (
    <div className="bg-bg-card border border-border-default rounded-card p-4 flex flex-col gap-2 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-text-secondary">{label}</p>
        <Icon className="w-4 h-4 text-primary" />
      </div>
      <p className="text-[28px] font-bold text-text-primary leading-tight">{value}</p>
      {trend && (
        <p
          className={cn(
            'text-[11px] font-medium',
            trendDirection === 'up' && 'text-accent-green',
            trendDirection === 'down' && 'text-accent-red',
            trendDirection === 'neutral' && 'text-text-muted'
          )}
        >
          {trendDirection === 'up' && '▲ '}
          {trendDirection === 'down' && '▼ '}
          {trend}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Create `web/components/ui/StatusBadge.tsx`**

```tsx
import { cn } from '@/lib/utils';

const STATUS_STYLES: Record<string, string> = {
  new: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  applied: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300',
  pending_review: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300',
  skipped: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
  error: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
  draft: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300',
};

const STATUS_LABELS: Record<string, string> = {
  new: 'New',
  applied: 'Applied',
  pending_review: 'In Review',
  skipped: 'Skipped',
  error: 'Error',
  draft: 'Draft',
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export default function StatusBadge({ status, className }: StatusBadgeProps) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.new;
  const label = STATUS_LABELS[status] || status;

  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium', style, className)}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
```

- [ ] **Step 5: Create `web/components/ui/Skeleton.tsx`**

```tsx
import { cn } from '@/lib/utils';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div className={cn('animate-pulse rounded-lg bg-bg-elevated', className)} />
  );
}

export function StatCardSkeleton() {
  return (
    <div className="bg-bg-card border border-border-default rounded-card p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-4 w-4 rounded" />
      </div>
      <Skeleton className="h-8 w-16" />
      <Skeleton className="h-3 w-28" />
    </div>
  );
}

export function TableRowSkeleton() {
  return (
    <div className="flex items-center gap-4 px-4 py-3 border-b border-border-default">
      <Skeleton className="h-4 w-8" />
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-5 w-16 rounded-full" />
      <Skeleton className="h-4 w-16" />
    </div>
  );
}
```

- [ ] **Step 6: Create `web/components/ui/EmptyState.tsx`**

```tsx
import { type LucideIcon, Inbox } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export default function EmptyState({ icon: Icon = Inbox, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-8 text-center">
      <div className="w-16 h-16 rounded-2xl bg-primary-subtle flex items-center justify-center mb-4">
        <Icon className="w-8 h-8 text-primary" />
      </div>
      <h3 className="text-lg font-semibold text-text-primary mb-1">{title}</h3>
      <p className="text-sm text-text-secondary max-w-md mb-6">{description}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 7: Verify API returns data**

```bash
cd web && npm run dev
# In another terminal:
curl http://localhost:3000/api/stats
```

Expected: JSON response with `stats`, `successRate`, `resumeCount`, `companiesCovered`, `recentJobs` fields from your real database.

- [ ] **Step 8: Commit**

```bash
git add web/
git commit -m "feat(web): add DB bridge, stats API, and shared UI components"
git push
```

---

## Task 4: Dashboard Page (Full)

**Files:**
- Modify: `web/app/page.tsx`
- Create: `web/components/layout/ContextPanel.tsx`
- Modify: `web/app/layout.tsx`

- [ ] **Step 1: Create `web/components/layout/ContextPanel.tsx`**

```tsx
interface ContextPanelProps {
  children: React.ReactNode;
}

export default function ContextPanel({ children }: ContextPanelProps) {
  return (
    <aside className="w-[360px] shrink-0 bg-bg-card border-l border-border-default h-full overflow-y-auto px-5 py-6">
      {children}
    </aside>
  );
}
```

- [ ] **Step 2: Rewrite `web/app/page.tsx` — full Dashboard**

```tsx
import { Briefcase, CheckCircle, Clock, Target, FileText, TrendingUp } from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import ContextPanel from '@/components/layout/ContextPanel';
import { getStats, getRecentJobs, getAllJobs } from '@/lib/db';
import { greetingByTime, timeAgo } from '@/lib/utils';
import StatusBadge from '@/components/ui/StatusBadge';
import path from 'path';
import fs from 'fs';

function getResumeStats() {
  const resumeDir = path.resolve(process.cwd(), '..', 'output', 'resumes');
  let count = 0;
  let companies = new Set<string>();
  try {
    const files = fs.readdirSync(resumeDir);
    const resumeFiles = files.filter(f => f.endsWith('.docx') || f.endsWith('.pdf'));
    count = resumeFiles.length;
    resumeFiles.forEach(f => {
      const parts = f.split('_');
      if (parts.length >= 2) companies.add(parts[0]);
    });
  } catch {}
  return { count, companies: companies.size };
}

function getProfileData() {
  try {
    const profilePath = path.resolve(process.cwd(), '..', 'config', 'profile.json');
    return JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  } catch {
    return null;
  }
}

export default function DashboardPage() {
  const stats = getStats();
  const recentJobs = getRecentJobs(10);
  const resumeStats = getResumeStats();
  const profile = getProfileData();
  const greeting = greetingByTime();
  const firstName = profile?.personal?.firstName || 'there';
  const successRate = stats.total > 0 ? Math.round((stats.applied / stats.total) * 100) : 0;
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <div className="flex h-full">
      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
        {/* Header */}
        <div>
          <h1 className="text-[28px] font-bold text-text-primary">{greeting}, {firstName}!</h1>
          <p className="text-sm text-text-secondary mt-1">{today}</p>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-4 gap-4">
          <StatCard label="Total Jobs Found" value={stats.total} icon={Briefcase} trend={`${stats.new} new in queue`} trendDirection="neutral" />
          <StatCard label="Applied" value={stats.applied} icon={CheckCircle} trend={`${successRate}% success rate`} trendDirection="up" />
          <StatCard label="Pending Review" value={stats.new + stats.pending_review} icon={Clock} trend="Ready to apply" trendDirection="neutral" />
          <StatCard label="Success Rate" value={`${successRate}%`} icon={Target} trend="applied / total" trendDirection={successRate > 20 ? 'up' : 'down'} />
        </div>

        {/* Resume Analytics */}
        <div className="bg-bg-card border border-border-default rounded-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold text-text-primary">Resume Analytics</h2>
          </div>
          <div className="flex gap-8 text-sm">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <span className="text-text-secondary">Resumes Generated</span>
              <span className="font-bold text-text-primary text-base">{resumeStats.count}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-accent-orange" />
              <span className="text-text-secondary">Companies Covered</span>
              <span className="font-bold text-text-primary text-base">{resumeStats.companies}</span>
            </div>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="bg-bg-card border border-border-default rounded-card">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-text-primary">Recent Activity</h2>
            </div>
          </div>
          <div className="divide-y divide-border-default">
            {recentJobs.length === 0 ? (
              <p className="px-5 py-8 text-sm text-text-muted text-center">No activity yet. Run a scrape to get started.</p>
            ) : (
              recentJobs.map((job: any) => (
                <div key={job.job_id} className="flex items-center justify-between px-5 py-3 hover:bg-bg-elevated transition-colors">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-text-primary truncate">{job.title}</p>
                    <p className="text-xs text-text-secondary truncate">{job.company} · {job.location || 'Unknown'}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-4">
                    <StatusBadge status={job.status} />
                    <span className="text-xs text-text-muted w-14 text-right">{timeAgo(job.updated_at || job.created_at)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Profile Panel */}
      {profile && (
        <ContextPanel>
          <div className="space-y-5">
            {/* Avatar + Name */}
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-primary flex items-center justify-center text-white text-xl font-bold mb-3">
                {firstName[0]}
              </div>
              <p className="text-base font-semibold text-text-primary">{profile.personal.fullName}</p>
              <p className="text-xs text-text-secondary">MS HCI @ Arizona State University</p>
            </div>

            <div className="h-px bg-border-default" />

            {/* Experience */}
            <div>
              <h3 className="text-sm font-semibold text-text-primary mb-3">Experience</h3>
              <div className="space-y-3">
                {profile.workHistory?.slice(0, 3).map((w: any, i: number) => (
                  <div key={i} className="flex gap-2.5">
                    <span className="w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0" />
                    <div>
                      <p className="text-[13px] font-semibold text-text-primary">{w.title}</p>
                      <p className="text-[11px] text-text-secondary">{w.company}</p>
                      <p className="text-[11px] text-text-muted">{w.startDate} – {w.isCurrent ? 'Present' : w.endDate}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="h-px bg-border-default" />

            {/* Education */}
            <div>
              <h3 className="text-sm font-semibold text-text-primary mb-3">Education</h3>
              <div className="space-y-3">
                {profile.education?.map((e: any, i: number) => (
                  <div key={i} className="flex gap-2.5">
                    <span className="w-2 h-2 rounded-full bg-accent-orange mt-1.5 shrink-0" />
                    <div>
                      <p className="text-[13px] font-semibold text-text-primary">{e.school}</p>
                      <p className="text-[11px] text-text-secondary">{e.degree} · {e.field}</p>
                      <p className="text-[11px] text-text-muted">{e.startDate} – {e.isCurrent ? 'Present' : e.endDate}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="h-px bg-border-default" />

            {/* Skills */}
            <div>
              <h3 className="text-sm font-semibold text-text-primary mb-3">Skills</h3>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ...(profile.skills?.design || []).slice(0, 4),
                  ...(profile.skills?.specialization || []).slice(0, 4),
                ].map((skill: string) => (
                  <span key={skill} className="px-2.5 py-1 rounded-full bg-primary-subtle text-primary text-xs font-medium">
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </ContextPanel>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verify Dashboard renders with real data**

```bash
cd web && npm run dev
```

Expected: Dashboard shows real stats from your SQLite DB, real profile info from profile.json, real recent jobs, resume count from output/resumes/. Dark mode toggle works. Sidebar navigation highlights "Dashboard".

- [ ] **Step 4: Commit**

```bash
git add web/
git commit -m "feat(web): complete Dashboard page with real data + profile panel"
git push
```

---

## Task 5: Jobs API + Jobs Board Page

**Files:**
- Create: `web/app/api/jobs/route.ts`
- Create: `web/app/api/jobs/[id]/route.ts`
- Create: `web/components/ui/DataTable.tsx`
- Create: `web/app/jobs/page.tsx`

- [ ] **Step 1: Create `web/app/api/jobs/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { getAllJobs, getJobsByStatus } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const search = searchParams.get('search')?.toLowerCase();
    const minScore = parseInt(searchParams.get('minScore') || '0');
    const maxScore = parseInt(searchParams.get('maxScore') || '100');
    const source = searchParams.get('source');
    const sortBy = searchParams.get('sortBy') || 'date_found';
    const sortDir = searchParams.get('sortDir') || 'desc';
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '25');

    let jobs = status ? getJobsByStatus(status) : getAllJobs();

    // Apply filters
    if (search) {
      jobs = jobs.filter((j: any) =>
        j.title.toLowerCase().includes(search) ||
        j.company.toLowerCase().includes(search) ||
        (j.location || '').toLowerCase().includes(search)
      );
    }

    if (minScore > 0 || maxScore < 100) {
      jobs = jobs.filter((j: any) => j.score >= minScore && j.score <= maxScore);
    }

    if (source === 'linkedin') {
      jobs = jobs.filter((j: any) => j.linkedin_url);
    } else if (source === 'career') {
      jobs = jobs.filter((j: any) => !j.linkedin_url);
    }

    // Sort
    jobs.sort((a: any, b: any) => {
      let aVal = a[sortBy];
      let bVal = b[sortBy];
      if (typeof aVal === 'string') aVal = aVal.toLowerCase();
      if (typeof bVal === 'string') bVal = bVal.toLowerCase();
      if (sortDir === 'asc') return aVal > bVal ? 1 : -1;
      return aVal < bVal ? 1 : -1;
    });

    const total = jobs.length;
    const offset = (page - 1) * limit;
    const paginatedJobs = jobs.slice(offset, offset + limit);

    return NextResponse.json({
      jobs: paginatedJobs,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/api/jobs/[id]/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { getJobById, updateJobStatus } from '@/lib/db';

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const { status, notes } = body;

    if (status) {
      updateJobStatus(params.id, status, notes);
    }

    const updated = getJobById(params.id);
    return NextResponse.json({ job: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 3: Create `web/components/ui/DataTable.tsx`**

```tsx
'use client';

import { useState } from 'react';
import { ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Column<T> {
  key: string;
  label: string;
  width?: string;
  sortable?: boolean;
  render?: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  total: number;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onSort?: (key: string, dir: 'asc' | 'desc') => void;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  onRowClick?: (row: T) => void;
}

export default function DataTable<T extends Record<string, any>>({
  columns, data, total, page, totalPages, onPageChange, onSort, sortBy, sortDir, onRowClick
}: DataTableProps<T>) {
  return (
    <div className="bg-bg-card border border-border-default rounded-card overflow-hidden">
      {/* Header */}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-bg-elevated border-b border-border-default">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    'px-4 py-2.5 text-left text-xs font-medium text-text-secondary',
                    col.sortable && 'cursor-pointer hover:text-text-primary select-none'
                  )}
                  style={{ width: col.width }}
                  onClick={() => col.sortable && onSort?.(col.key, sortBy === col.key && sortDir === 'asc' ? 'desc' : 'asc')}
                >
                  <span className="flex items-center gap-1">
                    {col.label}
                    {col.sortable && sortBy === col.key && (
                      sortDir === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-default">
            {data.map((row, i) => (
              <tr
                key={i}
                className={cn(
                  'hover:bg-bg-elevated transition-colors',
                  onRowClick && 'cursor-pointer'
                )}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3 text-sm text-text-primary">
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between px-4 py-3 border-t border-border-default">
        <p className="text-xs text-text-muted">
          Showing {(page - 1) * 25 + 1}–{Math.min(page * 25, total)} of {total}
        </p>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="p-1.5 rounded-lg hover:bg-bg-elevated disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4 text-text-secondary" />
          </button>
          <span className="text-xs text-text-secondary px-2">Page {page} of {totalPages}</span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="p-1.5 rounded-lg hover:bg-bg-elevated disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight className="w-4 h-4 text-text-secondary" />
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create `web/app/jobs/page.tsx`**

```tsx
'use client';

import { useState, useEffect, useCallback } from 'react';
import { Search, Briefcase, ExternalLink, MoreHorizontal } from 'lucide-react';
import DataTable, { type Column } from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import EmptyState from '@/components/ui/EmptyState';
import { TableRowSkeleton } from '@/components/ui/Skeleton';
import { cn, timeAgo, formatScore } from '@/lib/utils';
import type { Job } from '@/lib/types';

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('date_found');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      sortBy,
      sortDir,
      ...(search && { search }),
      ...(statusFilter && { status: statusFilter }),
    });
    try {
      const res = await fetch(`/api/jobs?${params}`);
      const data = await res.json();
      setJobs(data.jobs || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error('Failed to fetch jobs:', err);
    }
    setLoading(false);
  }, [page, search, statusFilter, sortBy, sortDir]);

  useEffect(() => { fetchJobs(); }, [fetchJobs]);

  const columns: Column<Job>[] = [
    {
      key: 'score',
      label: 'Score',
      width: '60px',
      sortable: true,
      render: (job) => {
        const level = formatScore(job.score);
        return (
          <span className={cn(
            'inline-flex items-center justify-center w-9 h-9 rounded-full text-xs font-bold',
            level === 'high' && 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300',
            level === 'medium' && 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300',
            level === 'low' && 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
          )}>
            {job.score}
          </span>
        );
      },
    },
    {
      key: 'title',
      label: 'Job Title',
      sortable: true,
      render: (job) => <span className="font-medium">{job.title}</span>,
    },
    { key: 'company', label: 'Company', width: '160px', sortable: true },
    {
      key: 'location',
      label: 'Location',
      width: '150px',
      render: (job) => (
        <span className="text-text-secondary">
          {(job.location || 'Unknown').includes('Remote') ? (
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-accent-green" />
              {job.location}
            </span>
          ) : (
            job.location || 'Unknown'
          )}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      width: '110px',
      sortable: true,
      render: (job) => <StatusBadge status={job.status} />,
    },
    {
      key: 'date_found',
      label: 'Found',
      width: '100px',
      sortable: true,
      render: (job) => <span className="text-text-muted text-xs">{timeAgo(job.date_found)}</span>,
    },
    {
      key: 'actions',
      label: '',
      width: '50px',
      render: (job) => (
        <a
          href={job.linkedin_url || job.job_url}
          target="_blank"
          rel="noopener noreferrer"
          className="p-1.5 rounded-lg hover:bg-bg-elevated transition-colors inline-flex"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="w-4 h-4 text-text-muted" />
        </a>
      ),
    },
  ];

  const statuses = ['', 'new', 'applied', 'pending_review', 'skipped', 'error'];

  return (
    <div className="flex h-full">
      <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-text-primary">Jobs</h1>
            <span className="text-xs font-medium text-text-muted bg-bg-elevated px-2 py-0.5 rounded-full">{total} jobs</span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search jobs..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="w-full pl-9 pr-4 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-secondary focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">All Statuses</option>
            {statuses.filter(Boolean).map((s) => (
              <option key={s} value={s}>{s === 'pending_review' ? 'In Review' : s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>

        {/* Table */}
        {loading ? (
          <div className="bg-bg-card border border-border-default rounded-card overflow-hidden">
            {Array.from({ length: 8 }).map((_, i) => <TableRowSkeleton key={i} />)}
          </div>
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="No jobs found"
            description="No jobs match your current filters. Try adjusting your search or run a new scrape."
          />
        ) : (
          <DataTable
            columns={columns}
            data={jobs}
            total={total}
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            onSort={(key, dir) => { setSortBy(key); setSortDir(dir); }}
            sortBy={sortBy}
            sortDir={sortDir}
            onRowClick={setSelectedJob}
          />
        )}
      </div>

      {/* Context Panel — Job Detail */}
      {selectedJob && (
        <aside className="w-[360px] shrink-0 bg-bg-card border-l border-border-default h-full overflow-y-auto px-5 py-6 space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-semibold text-text-primary">{selectedJob.title}</h2>
              <p className="text-sm text-text-secondary mt-0.5">{selectedJob.company}</p>
            </div>
            <span className={cn(
              'inline-flex items-center justify-center w-10 h-10 rounded-full text-sm font-bold',
              formatScore(selectedJob.score) === 'high' && 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300',
              formatScore(selectedJob.score) === 'medium' && 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300',
              formatScore(selectedJob.score) === 'low' && 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
            )}>
              {selectedJob.score}
            </span>
          </div>

          <StatusBadge status={selectedJob.status} />

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-text-secondary">Location</span>
              <span className="text-text-primary">{selectedJob.location || 'Unknown'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Found</span>
              <span className="text-text-primary">{timeAgo(selectedJob.date_found)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Source</span>
              <span className="text-text-primary">{selectedJob.linkedin_url ? 'LinkedIn' : 'Career Page'}</span>
            </div>
          </div>

          {selectedJob.matched_keywords && selectedJob.matched_keywords.length > 0 && (
            <div>
              <p className="text-xs font-medium text-text-secondary mb-2">Matched Keywords</p>
              <div className="flex flex-wrap gap-1.5">
                {selectedJob.matched_keywords.map((kw: string) => (
                  <span key={kw} className="px-2 py-0.5 rounded-full bg-primary-subtle text-primary text-xs font-medium">{kw}</span>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2 pt-2">
            {(selectedJob.linkedin_url || selectedJob.job_url) && (
              <a
                href={selectedJob.linkedin_url || selectedJob.job_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity"
              >
                <ExternalLink className="w-4 h-4" />
                Open Job Listing
              </a>
            )}
            <button
              onClick={() => setSelectedJob(null)}
              className="w-full px-4 py-2 border border-border-default rounded-lg text-sm font-medium text-text-secondary hover:bg-bg-elevated transition-colors"
            >
              Close
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Verify Jobs page loads real data**

```bash
cd web && npm run dev
```

Navigate to http://localhost:3000/jobs. Expected: Table shows real jobs from your SQLite DB, search filters work, status filter works, clicking a row opens the detail panel, pagination works.

- [ ] **Step 6: Commit**

```bash
git add web/
git commit -m "feat(web): Jobs Board page with filters, sorting, pagination, and detail panel"
git push
```

---

## Task 6: Applications Page (Kanban + Table Views)

**Files:**
- Create: `web/app/api/applications/route.ts`
- Create: `web/app/applications/page.tsx`

- [ ] **Step 1: Create `web/app/api/applications/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { getAllJobs } from '@/lib/db';

export async function GET() {
  try {
    const allJobs = getAllJobs();
    // Group by status for Kanban
    const grouped: Record<string, any[]> = {
      new: [],
      pending_review: [],
      applied: [],
      skipped: [],
      error: [],
    };

    for (const job of allJobs) {
      const status = job.status || 'new';
      if (grouped[status]) {
        grouped[status].push(job);
      } else {
        grouped[status] = [job];
      }
    }

    // Sort each group by score desc
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a: any, b: any) => b.score - a.score);
    }

    const total = allJobs.length;
    const applied = grouped.applied?.length || 0;
    const applyRate = total > 0 ? Math.round((applied / total) * 100) : 0;

    return NextResponse.json({ grouped, total, applyRate });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/applications/page.tsx`**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { LayoutGrid, Table as TableIcon } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { Skeleton } from '@/components/ui/Skeleton';
import EmptyState from '@/components/ui/EmptyState';
import { cn, timeAgo } from '@/lib/utils';
import type { Job } from '@/lib/types';

const KANBAN_COLUMNS = [
  { key: 'new', label: 'New', color: 'bg-blue-500' },
  { key: 'pending_review', label: 'Reviewing', color: 'bg-yellow-500' },
  { key: 'applied', label: 'Applied', color: 'bg-green-500' },
  { key: 'skipped', label: 'Skipped', color: 'bg-gray-400' },
  { key: 'error', label: 'Error', color: 'bg-red-500' },
];

export default function ApplicationsPage() {
  const [grouped, setGrouped] = useState<Record<string, Job[]>>({});
  const [total, setTotal] = useState(0);
  const [applyRate, setApplyRate] = useState(0);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'kanban' | 'table'>('kanban');

  useEffect(() => {
    fetch('/api/applications')
      .then(r => r.json())
      .then(data => {
        setGrouped(data.grouped || {});
        setTotal(data.total || 0);
        setApplyRate(data.applyRate || 0);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  async function updateStatus(jobId: string, newStatus: string) {
    await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    // Refetch
    const res = await fetch('/api/applications');
    const data = await res.json();
    setGrouped(data.grouped || {});
    setTotal(data.total || 0);
    setApplyRate(data.applyRate || 0);
  }

  if (loading) {
    return (
      <div className="px-7 py-6 space-y-5">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-96" />
        <div className="flex gap-4">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-64 flex-1" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="px-7 py-6 space-y-5 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-text-primary">Applications</h1>
          <span className="text-xs font-medium text-text-muted bg-bg-elevated px-2 py-0.5 rounded-full">{total} total</span>
        </div>
        <div className="flex items-center gap-1 bg-bg-elevated rounded-lg p-0.5">
          <button
            onClick={() => setView('kanban')}
            className={cn('p-1.5 rounded-md transition-colors', view === 'kanban' ? 'bg-bg-card shadow-sm' : 'hover:bg-bg-card/50')}
          >
            <LayoutGrid className="w-4 h-4 text-text-secondary" />
          </button>
          <button
            onClick={() => setView('table')}
            className={cn('p-1.5 rounded-md transition-colors', view === 'table' ? 'bg-bg-card shadow-sm' : 'hover:bg-bg-card/50')}
          >
            <TableIcon className="w-4 h-4 text-text-secondary" />
          </button>
        </div>
      </div>

      {/* Pipeline stats */}
      <p className="text-xs text-text-muted">
        {KANBAN_COLUMNS.map((col, i) => (
          <span key={col.key}>
            {col.label}: <span className="font-semibold text-text-secondary">{(grouped[col.key] || []).length}</span>
            {i < KANBAN_COLUMNS.length - 1 && ' → '}
          </span>
        ))}
        <span className="ml-4">Conversion: <span className="font-semibold text-primary">{applyRate}%</span></span>
      </p>

      {/* Kanban View */}
      {view === 'kanban' && (
        <div className="flex gap-4 flex-1 min-h-0 overflow-x-auto pb-4">
          {KANBAN_COLUMNS.map((col) => {
            const jobs = grouped[col.key] || [];
            return (
              <div key={col.key} className="flex-1 min-w-[220px] flex flex-col">
                <div className="flex items-center gap-2 mb-3 px-1">
                  <span className={cn('w-2 h-2 rounded-full', col.color)} />
                  <span className="text-sm font-medium text-text-primary">{col.label}</span>
                  <span className="text-xs text-text-muted">({jobs.length})</span>
                </div>
                <div className="space-y-2 flex-1 overflow-y-auto pr-1">
                  {jobs.slice(0, 20).map((job: Job) => (
                    <div
                      key={job.job_id}
                      className="bg-bg-card border border-border-default rounded-lg p-3 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer"
                    >
                      <p className="text-sm font-medium text-text-primary truncate">{job.title}</p>
                      <p className="text-xs text-text-secondary truncate mt-0.5">{job.company}</p>
                      <div className="flex items-center justify-between mt-2">
                        <span className={cn(
                          'text-xs font-bold',
                          job.score >= 70 ? 'text-accent-green' : job.score >= 40 ? 'text-accent-orange' : 'text-accent-red'
                        )}>
                          {job.score}/100
                        </span>
                        <span className="text-[10px] text-text-muted">{timeAgo(job.updated_at || job.date_found)}</span>
                      </div>
                    </div>
                  ))}
                  {jobs.length === 0 && (
                    <p className="text-xs text-text-muted text-center py-8">No jobs</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Table View */}
      {view === 'table' && (
        <div className="bg-bg-card border border-border-default rounded-card overflow-hidden flex-1 overflow-y-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-bg-elevated border-b border-border-default">
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Job Title</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Company</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Score</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Status</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {Object.values(grouped).flat().map((job: Job) => (
                <tr key={job.job_id} className="hover:bg-bg-elevated transition-colors">
                  <td className="px-4 py-3 text-sm font-medium text-text-primary">{job.title}</td>
                  <td className="px-4 py-3 text-sm text-text-secondary">{job.company}</td>
                  <td className="px-4 py-3 text-sm font-bold">{job.score}</td>
                  <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                  <td className="px-4 py-3 text-xs text-text-muted">{timeAgo(job.updated_at || job.date_found)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verify Applications page**

Navigate to http://localhost:3000/applications. Expected: Kanban board shows 5 columns with real job cards grouped by status. View toggle switches to table. Pipeline stats bar shows real counts.

- [ ] **Step 4: Commit**

```bash
git add web/
git commit -m "feat(web): Applications page with Kanban + Table views"
git push
```

---

## Task 7: Hiring Posts Page

**Files:**
- Create: `web/app/api/hiring-posts/route.ts`
- Create: `web/app/api/hiring-posts/[id]/route.ts`
- Create: `web/app/hiring-posts/page.tsx`

- [ ] **Step 1: Create `web/app/api/hiring-posts/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { getPendingHiringPosts, getHiringPostStats } from '@/lib/db';
import tracker from '@/lib/db';

export async function GET() {
  try {
    const db = (tracker as any).getDb ? (tracker as any).getDb() : null;
    let allPosts: any[] = [];
    if (db) {
      allPosts = db.prepare('SELECT * FROM hiring_posts ORDER BY date_found DESC').all();
    } else {
      allPosts = getPendingHiringPosts(100);
    }
    const stats = getHiringPostStats();
    return NextResponse.json({ posts: allPosts, stats });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/api/hiring-posts/[id]/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { updateHiringPostStatus } from '@/lib/db';

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    updateHiringPostStatus(params.id, body.message_sent || 'Yes');
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 3: Create `web/app/hiring-posts/page.tsx`**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { MessageSquare, ExternalLink, Check, Clock } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, timeAgo } from '@/lib/utils';
import type { HiringPost } from '@/lib/types';

export default function HiringPostsPage() {
  const [posts, setPosts] = useState<HiringPost[]>([]);
  const [stats, setStats] = useState({ total: 0, messageSent: 0, pending: 0 });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'replied'>('all');

  useEffect(() => {
    fetch('/api/hiring-posts')
      .then(r => r.json())
      .then(data => { setPosts(data.posts || []); setStats(data.stats || {}); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  async function toggleReplied(postId: string, current: string) {
    const newStatus = current === 'Yes' ? 'No' : 'Yes';
    await fetch(`/api/hiring-posts/${postId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_sent: newStatus }),
    });
    setPosts(prev => prev.map(p => p.post_id === postId ? { ...p, message_sent: newStatus } : p));
    setStats(prev => ({
      ...prev,
      messageSent: prev.messageSent + (newStatus === 'Yes' ? 1 : -1),
      pending: prev.pending + (newStatus === 'Yes' ? -1 : 1),
    }));
  }

  const filtered = posts.filter(p => {
    if (filter === 'pending') return p.message_sent !== 'Yes';
    if (filter === 'replied') return p.message_sent === 'Yes';
    return true;
  });

  if (loading) {
    return (
      <div className="px-7 py-6 space-y-4">
        <Skeleton className="h-6 w-48" />
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 w-full" />)}
      </div>
    );
  }

  return (
    <div className="px-7 py-6 space-y-5 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-text-primary">Hiring Posts</h1>
          <span className="text-xs font-medium text-text-muted bg-bg-elevated px-2 py-0.5 rounded-full">{stats.total} total</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2 py-1 bg-accent-orange/10 text-accent-orange rounded-full font-medium">{stats.pending} Pending</span>
          <span className="px-2 py-1 bg-accent-green/10 text-accent-green rounded-full font-medium">{stats.messageSent} Replied</span>
        </div>
      </div>

      {/* Filter */}
      <div className="flex gap-1 bg-bg-elevated rounded-lg p-0.5 w-fit">
        {(['all', 'pending', 'replied'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn('px-3 py-1.5 rounded-md text-xs font-medium transition-colors', filter === f ? 'bg-bg-card shadow-sm text-text-primary' : 'text-text-secondary hover:text-text-primary')}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {/* Posts Feed */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No hiring posts"
          description="No hiring posts match your filter. Run a scrape with 'LinkedIn hiring posts' to discover people posting about open roles."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map(post => (
            <div key={post.post_id} className="bg-bg-card border border-border-default rounded-card p-5 hover:shadow-sm transition-shadow">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary-subtle flex items-center justify-center text-primary font-bold text-sm">
                    {post.poster_name?.[0] || '?'}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-text-primary">{post.poster_name}</p>
                    {post.poster_headline && <p className="text-xs text-text-secondary">{post.poster_headline}</p>}
                    {post.location && <p className="text-xs text-text-muted mt-0.5">{post.location}</p>}
                  </div>
                </div>
                <span className="text-xs text-text-muted">{timeAgo(post.date_found)}</span>
              </div>

              {post.post_preview && (
                <p className="text-sm text-text-secondary mt-3 leading-relaxed">
                  "{post.post_preview.slice(0, 250)}{post.post_preview.length > 250 ? '...' : ''}"
                </p>
              )}

              <div className="flex items-center gap-2 mt-4">
                <a
                  href={post.post_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-border-default rounded-lg text-xs font-medium text-text-secondary hover:bg-bg-elevated transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in LinkedIn
                </a>
                <button
                  onClick={() => toggleReplied(post.post_id, post.message_sent)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                    post.message_sent === 'Yes'
                      ? 'bg-accent-green/10 text-accent-green'
                      : 'bg-accent-orange/10 text-accent-orange hover:bg-accent-green/10 hover:text-accent-green'
                  )}
                >
                  {post.message_sent === 'Yes' ? <Check className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  {post.message_sent === 'Yes' ? 'Replied' : 'Mark Replied'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verify and commit**

```bash
cd web && npm run dev
```

Navigate to http://localhost:3000/hiring-posts. Expected: Card feed with real hiring posts, filter tabs work, Mark Replied toggles update DB.

```bash
git add web/
git commit -m "feat(web): Hiring Posts page with card feed and reply toggle"
git push
```

---

## Task 8: Saved Resumes Page

**Files:**
- Create: `web/app/api/resumes/route.ts`
- Create: `web/app/api/resumes/[filename]/route.ts`
- Create: `web/app/saved-resumes/page.tsx`

- [ ] **Step 1: Create `web/app/api/resumes/route.ts`**

```ts
import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';

export async function GET() {
  try {
    const resumeDir = path.resolve(process.cwd(), '..', 'output', 'resumes');
    const files = fs.readdirSync(resumeDir);

    const resumes = files
      .filter(f => f.endsWith('.docx') || f.endsWith('.pdf'))
      .map(filename => {
        const filePath = path.join(resumeDir, filename);
        const stat = fs.statSync(filePath);
        const ext = path.extname(filename).slice(1) as 'docx' | 'pdf';
        const nameWithoutExt = filename.replace(/\.(docx|pdf)$/, '');
        const parts = nameWithoutExt.split('_');
        const company = parts[0] || 'Unknown';
        const title = parts.slice(1).join(' ') || 'Resume';

        return {
          filename,
          company,
          title,
          format: ext,
          sizeBytes: stat.size,
          createdAt: stat.birthtime.toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Group by name (so DOCX+PDF pairs are together)
    const grouped: Record<string, any> = {};
    for (const r of resumes) {
      const key = r.filename.replace(/\.(docx|pdf)$/, '');
      if (!grouped[key]) {
        grouped[key] = { ...r, formats: [r.format] };
      } else {
        grouped[key].formats.push(r.format);
      }
    }

    const uniqueCompanies = new Set(resumes.map(r => r.company));

    return NextResponse.json({
      resumes: Object.values(grouped),
      total: Object.keys(grouped).length,
      companies: uniqueCompanies.size,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/api/resumes/[filename]/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';

export async function GET(request: NextRequest, { params }: { params: { filename: string } }) {
  try {
    const resumeDir = path.resolve(process.cwd(), '..', 'output', 'resumes');
    const filePath = path.join(resumeDir, params.filename);

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }

    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(params.filename).toLowerCase();
    const contentType = ext === '.pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${params.filename}"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 3: Create `web/app/saved-resumes/page.tsx`**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { FolderOpen, Download, Grid, List, FileText } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, timeAgo } from '@/lib/utils';

interface ResumeEntry {
  filename: string;
  company: string;
  title: string;
  format: string;
  formats: string[];
  sizeBytes: number;
  createdAt: string;
}

export default function SavedResumesPage() {
  const [resumes, setResumes] = useState<ResumeEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [companies, setCompanies] = useState(0);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetch('/api/resumes')
      .then(r => r.json())
      .then(data => { setResumes(data.resumes || []); setTotal(data.total || 0); setCompanies(data.companies || 0); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const filtered = resumes.filter(r =>
    r.company.toLowerCase().includes(search.toLowerCase()) ||
    r.title.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <div className="px-7 py-6 space-y-4">
        <Skeleton className="h-6 w-48" />
        <div className="grid grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="px-7 py-6 space-y-5 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-text-primary">Saved Resumes</h1>
          <span className="text-xs font-medium text-text-muted bg-bg-elevated px-2 py-0.5 rounded-full">{total} resumes</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-bg-elevated rounded-lg p-0.5">
            <button onClick={() => setView('grid')} className={cn('p-1.5 rounded-md transition-colors', view === 'grid' ? 'bg-bg-card shadow-sm' : '')}>
              <Grid className="w-4 h-4 text-text-secondary" />
            </button>
            <button onClick={() => setView('list')} className={cn('p-1.5 rounded-md transition-colors', view === 'list' ? 'bg-bg-card shadow-sm' : '')}>
              <List className="w-4 h-4 text-text-secondary" />
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <p className="text-xs text-text-muted">{total} Resumes · {companies} Companies</p>

      {/* Search */}
      <input
        type="text"
        placeholder="Search by company or title..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="w-full max-w-sm px-4 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
      />

      {filtered.length === 0 ? (
        <EmptyState icon={FolderOpen} title="No resumes found" description="No resumes match your search. Go to Resume Tailor to generate one." />
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {filtered.map(r => (
            <div key={r.filename} className="bg-bg-card border border-border-default rounded-card p-4 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 group">
              <div className="w-12 h-14 bg-primary-subtle rounded-lg flex items-center justify-center mb-3 mx-auto">
                <FileText className="w-6 h-6 text-primary" />
              </div>
              <p className="text-sm font-medium text-text-primary truncate text-center">{r.company}</p>
              <p className="text-xs text-text-secondary truncate text-center mt-0.5">{r.title}</p>
              <div className="flex items-center justify-center gap-1.5 mt-2">
                {r.formats.map((fmt: string) => (
                  <span key={fmt} className="px-1.5 py-0.5 bg-bg-elevated rounded text-[10px] font-medium text-text-muted uppercase">{fmt}</span>
                ))}
              </div>
              <p className="text-[10px] text-text-muted text-center mt-1.5">{timeAgo(r.createdAt)}</p>
              <div className="flex justify-center gap-1 mt-3 opacity-0 group-hover:opacity-100 transition-opacity">
                {r.formats.map((fmt: string) => (
                  <a
                    key={fmt}
                    href={`/api/resumes/${r.filename.replace(/\.(docx|pdf)$/, '')}.${fmt}`}
                    className="flex items-center gap-1 px-2 py-1 bg-primary text-white rounded text-[10px] font-medium hover:opacity-90"
                  >
                    <Download className="w-3 h-3" />
                    {fmt.toUpperCase()}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-bg-card border border-border-default rounded-card overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-bg-elevated border-b border-border-default">
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Company</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Title</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Format</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Generated</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-text-secondary">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {filtered.map(r => (
                <tr key={r.filename} className="hover:bg-bg-elevated transition-colors">
                  <td className="px-4 py-3 text-sm font-medium text-text-primary">{r.company}</td>
                  <td className="px-4 py-3 text-sm text-text-secondary">{r.title}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {r.formats.map((fmt: string) => (
                        <span key={fmt} className="px-1.5 py-0.5 bg-bg-elevated rounded text-[10px] font-medium text-text-muted uppercase">{fmt}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-text-muted">{timeAgo(r.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {r.formats.map((fmt: string) => (
                        <a key={fmt} href={`/api/resumes/${r.filename.replace(/\.(docx|pdf)$/, '')}.${fmt}`} className="p-1.5 rounded hover:bg-bg-elevated transition-colors">
                          <Download className="w-4 h-4 text-primary" />
                        </a>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verify and commit**

Navigate to http://localhost:3000/saved-resumes. Expected: Grid shows all 90+ resume cards with company names, formats, download on hover. List view works. Search filters.

```bash
git add web/
git commit -m "feat(web): Saved Resumes page with grid/list views and download"
git push
```

---

## Task 9: Analytics Page with Charts

**Files:**
- Create: `web/app/api/analytics/route.ts`
- Create: `web/app/analytics/page.tsx`

- [ ] **Step 1: Create `web/app/api/analytics/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { getAllJobs, getStats } from '@/lib/db';

export async function GET() {
  try {
    const stats = getStats();
    const allJobs = getAllJobs();

    // Applications over time (by month)
    const byMonth: Record<string, { found: number; applied: number }> = {};
    for (const job of allJobs) {
      const date = new Date(job.date_found);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      if (!byMonth[key]) byMonth[key] = { found: 0, applied: 0 };
      byMonth[key].found++;
      if (job.status === 'applied') byMonth[key].applied++;
    }
    const overTime = Object.entries(byMonth)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, data]) => ({ month, ...data }));

    // Top companies
    const companyCount: Record<string, number> = {};
    for (const job of allJobs) {
      companyCount[job.company] = (companyCount[job.company] || 0) + 1;
    }
    const topCompanies = Object.entries(companyCount)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([company, count]) => ({ company, count }));

    // Source breakdown
    const linkedinCount = allJobs.filter((j: any) => j.linkedin_url).length;
    const careerCount = allJobs.length - linkedinCount;

    // Score distribution
    const scoreRanges = [
      { range: '0-19', min: 0, max: 19, count: 0 },
      { range: '20-39', min: 20, max: 39, count: 0 },
      { range: '40-59', min: 40, max: 59, count: 0 },
      { range: '60-79', min: 60, max: 79, count: 0 },
      { range: '80-100', min: 80, max: 100, count: 0 },
    ];
    for (const job of allJobs) {
      const bucket = scoreRanges.find(r => job.score >= r.min && job.score <= r.max);
      if (bucket) bucket.count++;
    }

    // Location breakdown
    const locationCount: Record<string, number> = {};
    for (const job of allJobs) {
      const loc = job.location || 'Unknown';
      locationCount[loc] = (locationCount[loc] || 0) + 1;
    }
    const topLocations = Object.entries(locationCount)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 15)
      .map(([location, count]) => ({ location, count }));

    // Funnel
    const funnel = [
      { stage: 'Jobs Found', count: stats.total },
      { stage: 'Applied', count: stats.applied },
      { stage: 'Skipped', count: stats.skipped },
      { stage: 'Errors', count: stats.error },
    ];

    const applyRate = stats.total > 0 ? Math.round((stats.applied / stats.total) * 100) : 0;

    return NextResponse.json({
      stats,
      applyRate,
      overTime,
      topCompanies,
      source: { linkedin: linkedinCount, career: careerCount },
      scoreDistribution: scoreRanges,
      topLocations,
      funnel,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/analytics/page.tsx`**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell, CartesianGrid } from 'recharts';
import { Briefcase, CheckCircle, XCircle, AlertTriangle, Target } from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import { Skeleton } from '@/components/ui/Skeleton';

const CHART_COLORS = {
  primary: '#7054C7',
  teal: '#33BFA6',
  orange: '#F29933',
  red: '#E54D4D',
  green: '#21B873',
};

export default function AnalyticsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/analytics')
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="px-7 py-6 space-y-5">
        <Skeleton className="h-6 w-32" />
        <div className="grid grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  const { stats, applyRate, overTime, topCompanies, source, scoreDistribution, topLocations } = data;

  return (
    <div className="px-7 py-6 space-y-6 overflow-y-auto h-full">
      <h1 className="text-lg font-semibold text-text-primary">Analytics</h1>

      {/* Stat Cards */}
      <div className="grid grid-cols-5 gap-4">
        <StatCard label="Total Jobs Found" value={stats.total} icon={Briefcase} />
        <StatCard label="Applied" value={stats.applied} icon={CheckCircle} trendDirection="up" />
        <StatCard label="Skipped" value={stats.skipped} icon={XCircle} />
        <StatCard label="Errors" value={stats.error} icon={AlertTriangle} />
        <StatCard label="Apply Rate" value={`${applyRate}%`} icon={Target} trendDirection={applyRate > 20 ? 'up' : 'down'} />
      </div>

      {/* Row 2: Over Time + Top Companies */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-bg-card border border-border-default rounded-card p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Applications Over Time</h2>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={overTime}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="found" fill={CHART_COLORS.primary} radius={[4, 4, 0, 0]} name="Found" />
              <Bar dataKey="applied" fill={CHART_COLORS.teal} radius={[4, 4, 0, 0]} name="Applied" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-bg-card border border-border-default rounded-card p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Top Companies</h2>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={topCompanies} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} />
              <YAxis type="category" dataKey="company" tick={{ fontSize: 11, fill: 'var(--color-text-secondary)' }} width={120} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="count" fill={CHART_COLORS.primary} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Row 3: Source + Score Distribution */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-bg-card border border-border-default rounded-card p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Jobs by Source</h2>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={[
                  { name: 'LinkedIn', value: source.linkedin },
                  { name: 'Career Pages', value: source.career },
                ]}
                cx="50%" cy="50%"
                innerRadius={60} outerRadius={90}
                paddingAngle={4}
                dataKey="value"
                label={({ name, value }) => `${name}: ${value}`}
              >
                <Cell fill={CHART_COLORS.primary} />
                <Cell fill={CHART_COLORS.teal} />
              </Pie>
              <Tooltip contentStyle={{ backgroundColor: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-bg-card border border-border-default rounded-card p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Score Distribution</h2>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={scoreDistribution}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis dataKey="range" tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {scoreDistribution.map((entry: any, idx: number) => (
                  <Cell key={idx} fill={['#E54D4D', '#F29933', '#F29933', '#21B873', '#21B873'][idx]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Row 4: Top Locations */}
      <div className="bg-bg-card border border-border-default rounded-card p-5">
        <h2 className="text-sm font-semibold text-text-primary mb-4">Top Locations</h2>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={topLocations} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
            <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} />
            <YAxis type="category" dataKey="location" tick={{ fontSize: 11, fill: 'var(--color-text-secondary)' }} width={180} />
            <Tooltip contentStyle={{ backgroundColor: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12 }} />
            <Bar dataKey="count" fill={CHART_COLORS.teal} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify and commit**

Navigate to http://localhost:3000/analytics. Expected: 5 stat cards + 5 charts all rendering with real data. Dark mode works with chart colors.

```bash
git add web/
git commit -m "feat(web): Analytics page with Recharts — 5 stat cards + 5 interactive charts"
git push
```

---

## Task 10: Settings Page (Tabbed)

**Files:**
- Create: `web/app/api/settings/profile/route.ts`
- Create: `web/app/api/settings/keywords/route.ts`
- Create: `web/app/api/answers/route.ts`
- Create: `web/app/settings/page.tsx`

- [ ] **Step 1: Create `web/app/api/settings/profile/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';

const PROFILE_PATH = path.resolve(process.cwd(), '..', 'config', 'profile.json');

export async function GET() {
  try {
    const data = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'));
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    fs.writeFileSync(PROFILE_PATH, JSON.stringify(body, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/api/settings/keywords/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';

const KEYWORDS_PATH = path.resolve(process.cwd(), '..', 'config', 'keywords.json');

export async function GET() {
  try {
    const data = JSON.parse(fs.readFileSync(KEYWORDS_PATH, 'utf8'));
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    fs.writeFileSync(KEYWORDS_PATH, JSON.stringify(body, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 3: Create `web/app/api/answers/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { getAllStoredAnswers, getAnswerStats } from '@/lib/db';

export async function GET() {
  try {
    const answers = getAllStoredAnswers();
    const count = getAnswerStats();
    return NextResponse.json({ answers, count });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 4: Create `web/app/settings/page.tsx`**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from 'sonner';

const TABS = ['Profile', 'Search & Keywords', 'API Keys', 'Scheduler', 'Answers'];

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState(0);
  const [profile, setProfile] = useState<any>(null);
  const [keywords, setKeywords] = useState<any>(null);
  const [answers, setAnswers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/settings/profile').then(r => r.json()),
      fetch('/api/settings/keywords').then(r => r.json()),
      fetch('/api/answers').then(r => r.json()),
    ]).then(([p, k, a]) => {
      setProfile(p);
      setKeywords(k);
      setAnswers(a.answers || []);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  async function saveProfile() {
    await fetch('/api/settings/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile) });
    toast.success('Profile saved');
  }

  async function saveKeywords() {
    await fetch('/api/settings/keywords', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(keywords) });
    toast.success('Keywords saved');
  }

  if (loading) {
    return (
      <div className="px-7 py-6 space-y-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-full max-w-lg" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="px-7 py-6 space-y-6 overflow-y-auto h-full">
      <h1 className="text-lg font-semibold text-text-primary">Settings</h1>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border-default">
        {TABS.map((tab, i) => (
          <button
            key={tab}
            onClick={() => setActiveTab(i)}
            className={cn(
              'px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === i ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab: Profile */}
      {activeTab === 0 && profile && (
        <div className="space-y-6 max-w-2xl">
          <section>
            <h2 className="text-sm font-semibold text-text-primary mb-3">Personal Information</h2>
            <div className="grid grid-cols-2 gap-4">
              {[
                ['First Name', 'firstName'], ['Last Name', 'lastName'],
                ['Email', 'email'], ['Phone', 'phone'],
                ['LinkedIn', 'linkedinUrl'], ['Portfolio', 'portfolioUrl'],
              ].map(([label, key]) => (
                <div key={key}>
                  <label className="text-xs font-medium text-text-secondary mb-1 block">{label}</label>
                  <input
                    value={profile.personal?.[key] || ''}
                    onChange={e => setProfile({ ...profile, personal: { ...profile.personal, [key]: e.target.value } })}
                    className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-text-primary mb-3">Work Authorization</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-text-secondary mb-1 block">Visa Status</label>
                <input
                  value={profile.legal?.visaStatus || ''}
                  onChange={e => setProfile({ ...profile, legal: { ...profile.legal, visaStatus: e.target.value } })}
                  className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
          </section>

          <button onClick={saveProfile} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity">
            Save Profile
          </button>
        </div>
      )}

      {/* Tab: Search & Keywords */}
      {activeTab === 1 && keywords && (
        <div className="space-y-6 max-w-2xl">
          <section>
            <h2 className="text-sm font-semibold text-text-primary mb-3">Search Terms</h2>
            <div className="space-y-2">
              {keywords.searchTerms?.map((term: string, i: number) => (
                <div key={i} className="flex gap-2">
                  <input
                    value={term}
                    onChange={e => {
                      const updated = [...keywords.searchTerms];
                      updated[i] = e.target.value;
                      setKeywords({ ...keywords, searchTerms: updated });
                    }}
                    className="flex-1 px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-text-primary mb-3">Negative Keywords</h2>
            <div className="flex flex-wrap gap-1.5">
              {keywords.negativeKeywords?.map((kw: string, i: number) => (
                <span key={i} className="px-2.5 py-1 bg-accent-red/10 text-accent-red rounded-full text-xs font-medium">{kw}</span>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-text-primary mb-3">Scoring Weights</h2>
            <div className="space-y-3">
              {Object.entries(keywords.scoringWeights || {}).map(([key, val]) => (
                <div key={key} className="flex items-center gap-3">
                  <label className="text-xs font-medium text-text-secondary w-32">{key}</label>
                  <input
                    type="range" min="0" max="100"
                    value={val as number}
                    onChange={e => setKeywords({ ...keywords, scoringWeights: { ...keywords.scoringWeights, [key]: parseInt(e.target.value) } })}
                    className="flex-1 accent-primary"
                  />
                  <span className="text-xs font-bold text-text-primary w-8 text-right">{val as number}</span>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-text-primary mb-3">Minimum Score</h2>
            <input
              type="number"
              value={keywords.minimumScore || 30}
              onChange={e => setKeywords({ ...keywords, minimumScore: parseInt(e.target.value) })}
              className="w-24 px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </section>

          <button onClick={saveKeywords} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity">
            Save Keywords
          </button>
        </div>
      )}

      {/* Tab: API Keys */}
      {activeTab === 2 && (
        <div className="space-y-4 max-w-2xl">
          <p className="text-sm text-text-secondary">API keys are stored in <code className="text-xs bg-bg-elevated px-1.5 py-0.5 rounded">.env</code> and cannot be edited from the web UI for security. Edit the <code className="text-xs bg-bg-elevated px-1.5 py-0.5 rounded">.env</code> file directly.</p>
          <div className="space-y-3">
            {['GEMINI_API_KEY', 'GROQ_API_KEY', 'GOOGLE_SCRIPT_URL'].map(key => (
              <div key={key} className="flex items-center gap-3 p-3 bg-bg-card border border-border-default rounded-lg">
                <span className="text-sm font-medium text-text-primary">{key}</span>
                <span className="text-xs text-accent-green font-medium ml-auto">Configured</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Scheduler */}
      {activeTab === 3 && keywords && (
        <div className="space-y-4 max-w-2xl">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Cron Expression</label>
              <input
                value={keywords.scheduler?.cronExpression || '0 */8 * * *'}
                onChange={e => setKeywords({ ...keywords, scheduler: { ...keywords.scheduler, cronExpression: e.target.value } })}
                className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Max Jobs Per Run</label>
              <input
                type="number"
                value={keywords.scheduler?.maxJobsPerRun || 400}
                onChange={e => setKeywords({ ...keywords, scheduler: { ...keywords.scheduler, maxJobsPerRun: parseInt(e.target.value) } })}
                className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
          <button onClick={saveKeywords} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity">
            Save Scheduler Settings
          </button>
        </div>
      )}

      {/* Tab: Answers */}
      {activeTab === 4 && (
        <div className="space-y-3">
          <p className="text-xs text-text-muted">{answers.length} saved answers from previous applications</p>
          <div className="bg-bg-card border border-border-default rounded-card overflow-hidden">
            {answers.map((a: any, i: number) => (
              <div key={i} className="px-4 py-3 border-b border-border-default last:border-0 hover:bg-bg-elevated transition-colors">
                <p className="text-sm text-text-primary">{a.question_text}</p>
                <div className="flex items-center justify-between mt-1">
                  <p className="text-xs text-primary font-medium">Answer: {a.answer_text}</p>
                  <span className="text-[10px] text-text-muted">Used {a.times_used}x</span>
                </div>
              </div>
            ))}
            {answers.length === 0 && (
              <p className="px-4 py-8 text-sm text-text-muted text-center">No saved answers yet. They appear after you apply to jobs.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Verify and commit**

Navigate to http://localhost:3000/settings. Expected: 5 tabs working. Profile tab shows real data from profile.json. Keywords tab shows search terms, negative keywords, scoring weights sliders. Answers tab shows stored answers from DB. Save buttons trigger toast notifications.

```bash
git add web/
git commit -m "feat(web): Settings page with 5 tabs — Profile, Keywords, API Keys, Scheduler, Answers"
git push
```

---

## Task 11: Resume Tailor Page

**Files:**
- Create: `web/app/api/resume/generate/route.ts`
- Create: `web/app/resume-tailor/page.tsx`

- [ ] **Step 1: Create `web/app/api/resume/generate/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { company, title, jobDescription, mode } = body;

    if (!company || !title || !jobDescription) {
      return NextResponse.json({ error: 'Missing required fields: company, title, jobDescription' }, { status: 400 });
    }

    const resumeTailor = require(path.resolve(process.cwd(), '..', 'src', 'resume-tailor'));

    if (mode === 'local') {
      const result = await resumeTailor.tailorResumeLocal(company, title, jobDescription);
      return NextResponse.json({ success: true, ...result });
    } else {
      const result = await resumeTailor.tailorResume(company, title, jobDescription);
      return NextResponse.json({ success: true, ...result });
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Create `web/app/resume-tailor/page.tsx`**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { FileText, Sparkles, Loader2, Download, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { Job } from '@/lib/types';

export default function ResumeTailorPage() {
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const [jd, setJd] = useState('');
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');

  useEffect(() => {
    fetch('/api/jobs?limit=50&sortBy=score&sortDir=desc')
      .then(r => r.json())
      .then(data => setJobs(data.jobs || []))
      .catch(() => {});
  }, []);

  function selectJob(jobId: string) {
    const job = jobs.find(j => j.job_id === jobId);
    if (job) {
      setCompany(job.company);
      setTitle(job.title);
      setSelectedJobId(jobId);
    }
  }

  async function generate() {
    if (!company || !title || !jd) {
      toast.error('Please fill in company, title, and job description');
      return;
    }

    setGenerating(true);
    setResult(null);
    try {
      const res = await fetch('/api/resume/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company, title, jobDescription: jd, mode: 'auto' }),
      });
      const data = await res.json();
      if (data.error) {
        toast.error(data.error);
      } else {
        setResult(data);
        toast.success('Resume generated successfully!');
      }
    } catch (err: any) {
      toast.error(err.message);
    }
    setGenerating(false);
  }

  return (
    <div className="flex h-full">
      {/* Input Panel */}
      <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5 border-r border-border-default">
        <h1 className="text-lg font-semibold text-text-primary">Resume Tailor</h1>

        {/* Job Selection */}
        <div>
          <label className="text-xs font-medium text-text-secondary mb-1 block">Select from saved jobs (optional)</label>
          <select
            value={selectedJobId}
            onChange={e => selectJob(e.target.value)}
            className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">— Pick a job —</option>
            {jobs.map(j => (
              <option key={j.job_id} value={j.job_id}>{j.company} — {j.title} [{j.score}/100]</option>
            ))}
          </select>
        </div>

        {/* Manual Input */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Company</label>
            <input
              value={company}
              onChange={e => setCompany(e.target.value)}
              placeholder="e.g. Meta"
              className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Job Title</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Product Designer"
              className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-text-secondary mb-1 block">Job Description</label>
          <textarea
            value={jd}
            onChange={e => setJd(e.target.value)}
            placeholder="Paste the full job description here..."
            rows={14}
            className="w-full px-3 py-2 bg-bg-card border border-border-default rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
          />
        </div>

        <button
          onClick={generate}
          disabled={generating || !company || !title || !jd}
          className="flex items-center justify-center gap-2 w-full px-4 py-3 bg-primary text-white rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {generating ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Generating...</>
          ) : (
            <><Sparkles className="w-4 h-4" /> Generate Tailored Resume</>
          )}
        </button>
      </div>

      {/* Preview Panel */}
      <div className="flex-1 overflow-y-auto px-7 py-6 bg-bg-elevated/50">
        {!result && !generating && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-primary-subtle flex items-center justify-center mb-4">
              <FileText className="w-8 h-8 text-primary" />
            </div>
            <h3 className="text-base font-semibold text-text-primary mb-1">Resume Preview</h3>
            <p className="text-sm text-text-secondary max-w-sm">
              Fill in the job details on the left and click Generate. Your tailored resume will appear here.
            </p>
          </div>
        )}

        {generating && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <Loader2 className="w-8 h-8 text-primary animate-spin mb-4" />
            <p className="text-sm text-text-secondary">Generating your tailored resume...</p>
            <p className="text-xs text-text-muted mt-1">This may take 15-30 seconds</p>
          </div>
        )}

        {result && (
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent-green" />
              <h2 className="text-base font-semibold text-text-primary">Resume Generated</h2>
            </div>

            {result.outputPath && (
              <div className="bg-bg-card border border-border-default rounded-card p-4 space-y-3">
                <p className="text-sm text-text-secondary">
                  Saved to: <code className="text-xs bg-bg-elevated px-1.5 py-0.5 rounded">{result.outputPath}</code>
                </p>
                {result.atsScore !== undefined && (
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-text-secondary">ATS Score:</span>
                    <span className="text-lg font-bold text-primary">{result.atsScore}%</span>
                  </div>
                )}
                <a
                  href={`/api/resumes/${encodeURIComponent(result.outputPath?.split(/[\\/]/).pop() || '')}`}
                  className="flex items-center justify-center gap-2 w-full px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90"
                >
                  <Download className="w-4 h-4" /> Download DOCX
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify and commit**

Navigate to http://localhost:3000/resume-tailor. Expected: Split panel layout, job dropdown loads real jobs, company/title auto-fill on selection, JD textarea, Generate button calls API, result shows with download link.

```bash
git add web/
git commit -m "feat(web): Resume Tailor page with split panel, job selector, and AI generation"
git push
```

---

## Task 12: Command Palette + Final Polish

**Files:**
- Create: `web/components/layout/CommandPalette.tsx`
- Modify: `web/app/layout.tsx`

- [ ] **Step 1: Create `web/components/layout/CommandPalette.tsx`**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard, Briefcase, FileCheck, MessageSquare,
  FileText, FolderOpen, BarChart3, Settings, Moon, Sun,
} from 'lucide-react';
import { useTheme } from 'next-themes';

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(o => !o);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  function navigate(href: string) {
    router.push(href);
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div className="relative max-w-lg mx-auto mt-[20vh]">
        <Command className="bg-bg-card border border-border-default rounded-xl shadow-2xl overflow-hidden">
          <Command.Input
            placeholder="Type a command or search..."
            className="w-full px-4 py-3 text-sm text-text-primary bg-transparent border-b border-border-default outline-none placeholder:text-text-muted"
          />
          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-sm text-text-muted">No results found.</Command.Empty>

            <Command.Group heading="Navigation" className="text-[10px] font-medium text-text-muted uppercase tracking-wider px-2 py-1.5">
              {[
                { label: 'Dashboard', href: '/', icon: LayoutDashboard },
                { label: 'Jobs', href: '/jobs', icon: Briefcase },
                { label: 'Applications', href: '/applications', icon: FileCheck },
                { label: 'Hiring Posts', href: '/hiring-posts', icon: MessageSquare },
                { label: 'Resume Tailor', href: '/resume-tailor', icon: FileText },
                { label: 'Saved Resumes', href: '/saved-resumes', icon: FolderOpen },
                { label: 'Analytics', href: '/analytics', icon: BarChart3 },
                { label: 'Settings', href: '/settings', icon: Settings },
              ].map(item => (
                <Command.Item
                  key={item.href}
                  onSelect={() => navigate(item.href)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-text-primary cursor-pointer data-[selected]:bg-primary-subtle"
                >
                  <item.icon className="w-4 h-4 text-text-secondary" />
                  {item.label}
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="Actions" className="text-[10px] font-medium text-text-muted uppercase tracking-wider px-2 py-1.5 mt-2">
              <Command.Item
                onSelect={() => { setTheme(theme === 'dark' ? 'light' : 'dark'); setOpen(false); }}
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-text-primary cursor-pointer data-[selected]:bg-primary-subtle"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-text-secondary" /> : <Moon className="w-4 h-4 text-text-secondary" />}
                Toggle {theme === 'dark' ? 'Light' : 'Dark'} Mode
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Update `web/app/layout.tsx` to include CommandPalette**

Replace full content:

```tsx
import type { Metadata } from 'next';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import { themeConfig } from '@/lib/theme';
import Sidebar from '@/components/layout/Sidebar';
import CommandPalette from '@/components/layout/CommandPalette';
import './globals.css';

export const metadata: Metadata = {
  title: 'AutoApply — Job Application Dashboard',
  description: 'AI-powered job application tracking and resume tailoring',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider {...themeConfig}>
          <div className="flex h-screen overflow-hidden">
            <Sidebar />
            <main className="flex-1 overflow-y-auto">
              {children}
            </main>
          </div>
          <CommandPalette />
          <Toaster position="bottom-right" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
```

- [ ] **Step 3: Add placeholder pages for any missing routes**

Create `web/app/jobs/page.tsx`, `web/app/applications/page.tsx`, etc. if they don't exist from prior tasks (they should all exist by now).

- [ ] **Step 4: Final verification**

```bash
cd web && npm run dev
```

Test all pages:
1. http://localhost:3000 — Dashboard with stats, activity, profile
2. http://localhost:3000/jobs — Jobs table with filters, detail panel
3. http://localhost:3000/applications — Kanban + table views
4. http://localhost:3000/hiring-posts — Card feed with reply toggle
5. http://localhost:3000/saved-resumes — Grid/list of 90+ resumes
6. http://localhost:3000/analytics — 5 charts with real data
7. http://localhost:3000/settings — 5 tabs with editable config
8. http://localhost:3000/resume-tailor — Split panel with generation
9. Cmd+K — Command palette opens, navigate between pages
10. Dark mode toggle — all pages render correctly in both themes
11. Sidebar collapse — works on all pages

- [ ] **Step 5: Commit**

```bash
git add web/
git commit -m "feat(web): add Command Palette (Cmd+K) and final layout integration"
git push
```

---

## Summary

| Task | What It Builds | Estimated Steps |
|------|---------------|-----------------|
| 1 | Project scaffold + Tailwind + theme tokens | 14 |
| 2 | Sidebar navigation + layout shell | 6 |
| 3 | DB bridge + stats API + shared UI components | 8 |
| 4 | Dashboard page (full) | 4 |
| 5 | Jobs API + Jobs Board page | 6 |
| 6 | Applications page (Kanban + Table) | 4 |
| 7 | Hiring Posts page | 4 |
| 8 | Saved Resumes page | 4 |
| 9 | Analytics page with Recharts | 3 |
| 10 | Settings page (5 tabs) | 5 |
| 11 | Resume Tailor page | 3 |
| 12 | Command Palette + final polish | 5 |
| **Total** | **8 pages + design system + API layer** | **66 steps** |
