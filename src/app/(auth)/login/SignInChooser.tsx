'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BriefcaseBusiness, PiggyBank } from 'lucide-react'
import { cn } from '@/lib/utils'
import { LoginForm } from './LoginForm'

export type Audience = 'investor' | 'staff'

const OPTIONS: { value: Audience; label: string; icon: typeof PiggyBank }[] = [
  { value: 'investor', label: 'Investor', icon: PiggyBank },
  { value: 'staff', label: 'Finance team', icon: BriefcaseBusiness },
]

/** Asks who is signing in, then shows the matching form and help. */
export function SignInChooser({ initial }: { initial: Audience }) {
  const [audience, setAudience] = useState<Audience>(initial)

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="I am signing in as" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={audience === value}
            onClick={() => setAudience(value)}
            className={cn(
              'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              audience === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <LoginForm key={audience} audience={audience} />

      {audience === 'investor' ? (
        <div className="rounded-md border border-dashed p-3 text-center text-sm">
          <p className="text-muted-foreground">First time here, or forgot your password?</p>
          <Link href="/set-password" className="font-medium text-primary underline-offset-4 hover:underline">
            Create your password
          </Link>
        </div>
      ) : (
        <p className="text-center text-xs text-muted-foreground">
          Staff accounts are created by the administrator. Forgot your password? Ask them to reset it.
        </p>
      )}
    </div>
  )
}
