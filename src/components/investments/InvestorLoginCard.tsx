'use client'

import { useState, useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Circle, KeyRound, Loader2, UserPlus, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { removeInvestorLogin, saveInvestorLogin } from '@/actions/investors'
import { ConfirmDelete } from '@/components/forms/ConfirmDelete'
import { PasswordInput } from '@/components/forms/PasswordInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format'
import type { InvestorLoginStatus } from '@/lib/queries'
import { investorLoginSchema, PASSWORD_RULES, type InvestorLoginInput } from '@/lib/validators'
import { cn } from '@/lib/utils'

/** Finance managers: create, change or remove an investor's sign-in for the investor portal. */
export function InvestorLoginCard({
  investorId,
  investorName,
  investorEmail,
  status,
}: {
  investorId: string
  investorName: string
  investorEmail: string | null
  status: InvestorLoginStatus | null
}) {
  const [formOpen, setFormOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const loginEmail = status?.login_email ?? null
  const active = !!loginEmail && status?.has_password

  let state: React.ReactNode
  if (!status) {
    state = <p className="text-sm text-muted-foreground">Run migration 008 in Supabase to turn on investor sign-ins.</p>
  } else if (active) {
    state = (
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <Badge className="bg-accent text-accent-foreground">Active</Badge>
          <span className="truncate">{loginEmail}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Last sign-in: {status.last_sign_in_at ? formatDateTime(status.last_sign_in_at) : 'never'}
        </p>
        <EmailMismatch investorEmail={investorEmail} loginEmail={loginEmail} />
      </div>
    )
  } else if (loginEmail) {
    state = (
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <Badge variant="outline">Waiting for password</Badge>
          <span className="truncate">{loginEmail}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Ask {investorName} to choose <span className="font-medium text-foreground">Investor</span> on the sign-in page,
          click <span className="font-medium text-foreground">Create your password</span> and use this email. They get a code there.
        </p>
        <EmailMismatch investorEmail={investorEmail} loginEmail={loginEmail} />
      </div>
    )
  } else {
    state = (
      <div className="min-w-0 space-y-0.5">
        <Badge variant="outline">No sign-in</Badge>
        <p className="text-xs text-muted-foreground">
          {status.email_taken
            ? `${investorEmail} already belongs to another account. Give ${investorName} a different email.`
            : investorEmail
              ? 'The sign-in was removed. Create one to let them back in.'
              : 'Add an email to this investor (Edit) and they can set their own password.'}
        </p>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Investor portal sign-in</CardTitle>
        <CardDescription>
          With a sign-in, {investorName} sees only their own contributions, interest and growth.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        {state}
        {status && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
              {active ? <KeyRound /> : <UserPlus />}
              {active ? 'Set new password' : 'Set password for them'}
            </Button>
            {loginEmail && (
              <Button variant="outline" size="sm" onClick={() => setRemoveOpen(true)}>
                <UserX />
                Remove sign-in
              </Button>
            )}
          </div>
        )}
      </CardContent>

      <LoginDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        investorId={investorId}
        investorName={investorName}
        defaultEmail={loginEmail ?? investorEmail ?? ''}
        exists={!!active}
      />
      <ConfirmDelete
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={`Remove ${investorName}'s sign-in?`}
        description="They are signed out and can no longer open the investor portal or set a password. Their contributions are kept. To let them back in, use Set password for them."
        confirmLabel="Remove sign-in"
        successMessage="Sign-in removed"
        onConfirm={() => removeInvestorLogin(investorId)}
      />
    </Card>
  )
}

function LoginDialog({
  open,
  onOpenChange,
  investorId,
  investorName,
  defaultEmail,
  exists,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  investorId: string
  investorName: string
  defaultEmail: string
  exists: boolean
}) {
  const [pending, startTransition] = useTransition()
  const defaults = { email: defaultEmail, password: '' }
  const form = useForm<InvestorLoginInput>({ resolver: zodResolver(investorLoginSchema), defaultValues: defaults })
  const password = useWatch({ control: form.control, name: 'password' }) ?? ''

  const close = (next: boolean) => {
    if (!next) form.reset(defaults)
    onOpenChange(next)
  }

  const onSubmit = (values: InvestorLoginInput) =>
    startTransition(async () => {
      const result = await saveInvestorLogin(investorId, values)
      if (!result.ok) {
        Object.entries(result.fieldErrors ?? {}).forEach(
          ([n, m]) => m?.[0] && form.setError(n as keyof InvestorLoginInput, { message: m[0] })
        )
        toast.error(result.error)
        return
      }
      toast.success(
        result.data === 'reset'
          ? 'Password changed. They were signed out on their devices.'
          : 'Password set. Share it with the investor privately.'
      )
      close(false)
    })

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{exists ? 'Set a new password' : 'Set password for them'}</DialogTitle>
          <DialogDescription>
            For {investorName}. Usually they set their own password with an emailed code; use this only if they can&rsquo;t.
            Give them the password in person or by phone. Changing the email here also changes the investor&rsquo;s email.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Sign-in email *</FormLabel>
                  <FormControl>
                    <Input type="email" maxLength={200} autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{exists ? 'New password *' : 'Password *'}</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" aria-describedby="investor-password-rules" {...field} />
                  </FormControl>
                  <FormMessage />
                  <ul id="investor-password-rules" className="grid gap-1 text-xs sm:grid-cols-2">
                    {PASSWORD_RULES.map((rule) => {
                      const met = rule.test(password)
                      return (
                        <li key={rule.label} className={cn('flex items-center gap-1.5', met ? 'text-brand-accent' : 'text-muted-foreground')}>
                          {met ? <Check className="size-3.5" aria-hidden /> : <Circle className="size-3" aria-hidden />}
                          {rule.label}
                          <span className="sr-only">{met ? '(done)' : '(missing)'}</span>
                        </li>
                      )
                    })}
                  </ul>
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                {exists ? 'Save new password' : 'Set password'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

/** The investor's email was changed to one that belongs to another account, so the sign-in kept the old one. */
function EmailMismatch({ investorEmail, loginEmail }: { investorEmail: string | null; loginEmail: string | null }) {
  if (!investorEmail || !loginEmail || investorEmail.trim().toLowerCase() === loginEmail) return null
  return (
    <p className="text-xs text-destructive">
      The sign-in still uses {loginEmail}, because {investorEmail} already belongs to another account.
    </p>
  )
}
