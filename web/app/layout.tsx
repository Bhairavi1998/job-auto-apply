import type { Metadata } from 'next'
import { ThemeProvider } from 'next-themes'
import { Toaster } from 'sonner'
import Sidebar from '@/components/layout/Sidebar'
import TitleBar from '@/components/layout/TitleBar'
import IpcNavigator from '@/components/layout/IpcNavigator'
import './globals.css'

export const metadata: Metadata = {
  title: 'AutoApply',
  description: 'Job application automation dashboard',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <IpcNavigator />
          <div className="flex flex-col h-screen overflow-hidden">
            <TitleBar />
            <div className="flex flex-1 overflow-hidden">
              <Sidebar />
              <main className="flex-1 overflow-y-auto bg-bg-page">
                {children}
              </main>
            </div>
          </div>
          <Toaster richColors position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  )
}
