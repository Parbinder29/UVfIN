# Investor portal

Investors can sign in with their own email and password and see **only their own** money:
the amount they invested (principal), what it is worth today with interest, the interest
earned, their rate, a growth chart, what they invested each month, and every contribution.
They can't open the main dashboard or any other page, and the database refuses them every
other figure.

Interest: each contribution earns the investor's yearly rate (12% unless changed),
**compounded monthly** from the date it was made. A month's interest is added once that
full month has passed (5 Jan → 5 Feb). Value = amount × (1 + rate ÷ 12) ^ months.

## One-time setup (administrator, about 15 minutes)

### 1. Run the database update

Supabase → **SQL Editor** → **New query** → paste all of `supabase/migrations/008_investor_portal.sql`
→ **Run**. It's safe to run again. Investors who already have an email are given a sign-in
(with no password yet) straight away.

Then run `supabase/migrations/009_investor_email_check.sql` the same way. It lets the
"Create your password" page tell someone their email is **not listed as an investor**
(note: this means the page reveals whether an email is on the investor list).

### 2. Let Supabase send emails to investors

The code an investor gets by email is sent by Supabase. Supabase's built-in sender only
delivers to members of your Supabase team, so connect a free email sender. Example with
[Resend](https://resend.com) (free: 3,000 emails a month):

1. Create a Resend account, add and verify the domain `uvingroup.com` (Resend shows the DNS
   records to add), then create an **API key**.
2. Supabase → **Authentication → Emails → SMTP Settings** → turn on **Custom SMTP**:
   - Sender email: `no-reply@uvingroup.com`, sender name: `UVIN Group`
   - Host `smtp.resend.com`, port `465`, username `resend`, password: the Resend API key
3. Supabase → **Authentication → Rate Limits**: set **emails per hour** to e.g. `30`.

### 3. Put the code in the email

Supabase → **Authentication → Emails → Templates → Magic Link** (the one used for codes).
Replace the body with:

```html
<h2>Your UVfIN code</h2>
<p>Enter this code on the "Create your password" page:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>It expires in 1 hour. If you didn't ask for it, ignore this email.</p>
```

Subject: `Your UVfIN code`. Save. (The code is 6 digits by default; anything from 6 to 10
works in the app.)

Leave **Allow new users to sign up** turned **off**. Codes are only sent to emails that
already have a sign-in.

## Day to day

**Adding an investor (Finance Manager):** Investments → Investors → **Add investor**. Enter
their **email** and check the interest rate (12% by default). That's all. Then tell the
investor:

> Go to the UVfIN sign-in page, choose **Investor**, click **Create your password**, enter
> this email, and type in the code we email you. After that, sign in as **Investor** with
> your email and password.

**Every month:** record each contribution as before (Investments → Add contribution). The
investor's portal updates straight away.

**On the investor's page** (Investors → their name) managers see the same figures and chart
the investor sees, plus a **Portal sign-in** card:

| Status | Meaning |
|---|---|
| Waiting for password | The investor hasn't set a password yet |
| Active | They have a password; shows their last sign-in |
| No sign-in | No email, the email belongs to another account (staff or another investor), or the sign-in was removed |

- **Set password for them / Set new password**: backup for an investor who can't use the
  emailed code. Give them the password in person or by phone. It signs them out everywhere.
- **Remove sign-in**: ends their access straight away. Their contributions are kept.
- Changing an investor's email moves their sign-in to the new email.

**Forgotten password (investor):** they use **Create your password** again.

**Messages on "Create your password":**

| Message | What to do |
|---|---|
| This email is not listed as an investor | Add the email on the investor (Investors → Edit), or check it's typed the same |
| Setup problem (error: …) | The email sender isn't working. Check SMTP Settings in Supabase; the error code shows why |
| Too many codes were requested | Wait a few minutes (Supabase's email rate limit) |

## Who can see what

| | Main dashboard and all sections | Investor portal |
|---|---|---|
| Finance Manager, Director (existing users) | Yes, as before | No |
| Investor | No, sent to their portal | Their own figures only |

An investor sign-in has no row in `profiles`, so it fails every existing access rule.
`supabase/tests` checks this, including that an investor sees 0 rows in every table.
