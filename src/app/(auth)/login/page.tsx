import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Logo } from '@/components/layout/Wordmark'
import { SignInChooser } from './SignInChooser'

export const metadata = { title: 'Sign in · UVfIN' }

export default async function LoginPage(props: PageProps<'/login'>) {
  const { as } = await props.searchParams
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="flex justify-center text-4xl">
            <Logo />
          </CardTitle>
          <CardDescription>Who is signing in?</CardDescription>
        </CardHeader>
        <CardContent>
          <SignInChooser initial={as === 'staff' ? 'staff' : 'investor'} />
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">UVIN Group · uvingroup.com</p>
    </main>
  )
}
