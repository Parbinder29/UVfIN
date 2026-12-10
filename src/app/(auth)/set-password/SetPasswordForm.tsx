'use client'

import { useState, useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, Check, Circle, Loader2, MailCheck } from 'lucide-react'
import { sendPasswordCode, setPasswordWithCode } from '@/actions/auth'
import { PasswordInput } from '@/components/forms/PasswordInput'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  PASSWORD_RULES,
  passwordCodeRequestSchema,
  setPasswordWithCodeSchema,
  type SetPasswordWithCodeInput,
} from '@/lib/validators'
import { cn } from '@/lib/utils'

/** Step 1: email → a code is sent. Step 2: code + new password → signed in to the portal. */
export function SetPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const form = useForm<SetPasswordWithCodeInput>({
    resolver: zodResolver(setPasswordWithCodeSchema),
    defaultValues: { email: '', code: '', password: '', confirm: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' }) ?? ''

  const requestCode = () => {
    setError(null)
    const email = form.getValues('email')
    const check = passwordCodeRequestSchema.safeParse({ email })
    if (!check.success) {
      form.setError('email', { message: 'Enter a valid email address' })
      return
    }
    startTransition(async () => {
      const result = await sendPasswordCode({ email })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setSentTo(check.data.email)
      setNotice(result.data ?? null)
    })
  }

  const onSubmit = (values: SetPasswordWithCodeInput) => {
    setError(null)
    startTransition(async () => {
      // On success the action redirects to the portal.
      const result = await setPasswordWithCode(values)
      if (result && !result.ok) {
        Object.entries(result.fieldErrors ?? {}).forEach(
          ([n, m]) => m?.[0] && form.setError(n as keyof SetPasswordWithCodeInput, { message: m[0] })
        )
        setError(result.error)
      }
    })
  }

  return (
    <Form {...form}>
      <form
        onSubmit={sentTo ? form.handleSubmit(onSubmit) : (e) => (e.preventDefault(), requestCode())}
        className="space-y-4"
        noValidate
      >
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertCircle />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {notice && sentTo && (
          <Alert role="status">
            <MailCheck />
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Your email</FormLabel>
              <FormControl>
                <Input type="email" autoComplete="username" readOnly={!!sentTo} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {!sentTo ? (
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Email me a code
          </Button>
        ) : (
          <>
            <FormField
              control={form.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Code from the email</FormLabel>
                  <FormControl>
                    <Input inputMode="numeric" autoComplete="one-time-code" maxLength={10} {...field} />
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
                  <FormLabel>New password</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" aria-describedby="set-password-rules" {...field} />
                  </FormControl>
                  <FormMessage />
                  <ul id="set-password-rules" className="grid gap-1 text-xs">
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
            <FormField
              control={form.control}
              name="confirm"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm new password</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="w-full" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Save password and sign in
            </Button>
            <div className="flex justify-between text-xs">
              <button
                type="button"
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() => {
                  setSentTo(null)
                  setNotice(null)
                  setError(null)
                  form.reset({ email: form.getValues('email'), code: '', password: '', confirm: '' })
                }}
              >
                Use a different email
              </button>
              <button
                type="button"
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={requestCode}
                disabled={pending}
              >
                Send a new code
              </button>
            </div>
          </>
        )}
      </form>
    </Form>
  )
}
