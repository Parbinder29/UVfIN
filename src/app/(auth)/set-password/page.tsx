import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Logo } from '@/components/layout/Wordmark'
import { SetPasswordForm } from './SetPasswordForm'

export const metadata = { title: 'Set your password · UVfIN' }

export default function SetPasswordPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="flex justify-center text-4xl">
            <Logo />
          </CardTitle>
          <CardDescription>
            Investors: set your password, or choose a new one if you forgot it. Use the email UVIN Group has on file for you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SetPasswordForm />
          <p className="mt-6 text-center text-xs text-muted-foreground">
            Already have a password?{' '}
            <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">UVIN Group · uvingroup.com</p>
    </main>
  )
}
