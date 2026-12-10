import Link from 'next/link'
import { KeyRound, LogOut } from 'lucide-react'
import { logout } from '@/actions/auth'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Logo } from '@/components/layout/Wordmark'
import { Button } from '@/components/ui/button'
import { requireInvestor } from '@/lib/auth'

/** The investor portal: no staff navigation, only the investor's own pages. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireInvestor()

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-6">
        <Link href="/portal" className="text-xl">
          <Logo tagline={false} />
        </Link>
        <span className="hidden text-sm text-muted-foreground sm:inline">Investor portal</span>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2 hidden max-w-48 truncate text-sm text-muted-foreground md:inline">{user.email}</span>
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm">
            <Link href="/portal/account">
              <KeyRound />
              <span className="hidden sm:inline">Password</span>
            </Link>
          </Button>
          <form action={logout}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOut />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </form>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-6">
        {children}
      </main>
      <footer className="border-t px-4 py-3 text-center text-xs text-muted-foreground lg:px-6">UVIN Group · uvingroup.com</footer>
    </div>
  )
}
