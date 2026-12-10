import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Logo } from '@/components/layout/Wordmark'
import { LoginForm } from './LoginForm'

export const metadata = { title: 'Sign in · UVfIN' }

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="flex justify-center text-4xl">
            <Logo />
          </CardTitle>
          <CardDescription>Sign in to the UVIN Group finance dashboard</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
          <div className="mt-6 space-y-2 text-center text-xs text-muted-foreground">
            <p>
              Investor, first time here or forgot your password?{' '}
              <Link href="/set-password" className="font-medium text-foreground underline-offset-4 hover:underline">
                Set your password
              </Link>
            </p>
            <p>Staff accounts are created by the administrator. Forgot your password? Ask them to reset it.</p>
          </div>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">UVIN Group · uvingroup.com</p>
    </main>
  )
}
