import { PageHeader } from '@/components/shared/PageHeader'
import { ChangePasswordForm } from '@/components/settings/ChangePasswordForm'
import { SignOutEverywhere } from '@/components/settings/SignOutEverywhere'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { requireInvestor } from '@/lib/auth'

export const metadata = { title: 'Password · UVfIN' }

export default async function PortalAccountPage() {
  const user = await requireInvestor()
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Your password" description={`Signed in as ${user.email}`} />
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>You&rsquo;ll stay signed in here. Any other phone or computer you use will be signed out.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm email={user.email} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Security</CardTitle>
          <CardDescription>Signed in on a shared device, or think someone knows your password? Sign out everywhere and change it.</CardDescription>
        </CardHeader>
        <CardContent>
          <SignOutEverywhere />
        </CardContent>
      </Card>
    </div>
  )
}
