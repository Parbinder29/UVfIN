// Security test for the database: applies every migration to a throwaway
// PostgreSQL (with a small stand-in for Supabase's auth/storage schemas) and
// checks that RLS and privileges behave as intended for each role.
// Run: cd supabase/tests && npm install && npm test
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const here = path.dirname(fileURLToPath(import.meta.url))
const M = path.join(here, '../migrations/')
const db = new EmbeddedPostgres({ databaseDir: path.join(here, '.pgdata'), user: 'postgres', password: 'pw', port: 54329, persistent: false })
await db.initialise(); await db.start()
const c = new pg.Client({ host:'localhost', port:54329, user:'postgres', password:'pw', database:'postgres' })
await c.connect()
let fails=0
const ok=(n)=>console.log('PASS', n)
const bad=(n,e)=>{fails++;console.log('FAIL', n, e??'')}
try {
  await c.query(fs.readFileSync(path.join(here, 'shim.sql'),'utf8'))
  for (const f of fs.readdirSync(M).sort()) { await c.query(fs.readFileSync(M+f,'utf8')); console.log('applied', f) }
  const MGR='11111111-1111-1111-1111-111111111111', DIR='22222222-2222-2222-2222-222222222222', NOP='33333333-3333-3333-3333-333333333333'
  await c.query(`insert into auth.users values ('${MGR}','m@x'),('${DIR}','d@x'),('${NOP}','n@x');
    insert into public.profiles(id, full_name, role) values ('${MGR}','Manager','finance_manager'),('${DIR}','Director','director');`)
  const as = async (uid, role, sql, params) => {
    await c.query('begin')
    try {
      await c.query(`set local role ${role}`)
      if (uid) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid])
      const r = await c.query(sql, params); await c.query('commit'); return r
    } catch (e) { await c.query('rollback'); throw e }
  }
  const expectFail = async (name, fn) => { try { const r = await fn(); if (r && r.rowCount===0 && /update|delete/i.test(name)) ok(name+' (0 rows)'); else bad(name, 'succeeded: '+JSON.stringify(r?.rows)) } catch(e) { ok(name+' -> '+e.message) } }
  // Manager insert, with spoofed created_by
  const ins = await as(MGR,'authenticated',`insert into expenses(expense_date, amount, category, payee, created_by) values ('2026-09-10', 100, 'Rent', 'Landlord', '${DIR}') returning id, created_by`)
  const eid = ins.rows[0].id
  ins.rows[0].created_by===MGR ? ok('created_by forced to caller') : bad('created_by spoofed')
  await as(MGR,'authenticated',`insert into earnings(earning_date, amount, source) values ('2026-09-12', 500, 'Services')`).then(()=>ok('earning without client allowed (optional)')).catch(e=>console.log('note', e.message))
  await as(MGR,'authenticated',`insert into earnings(earning_date, amount, source, client_name) values ('2026-09-12', 500, 'Services', 'Acme')`)
  const inv = await as(MGR,'authenticated',`insert into investors(full_name) values ('Alice') returning id`)
  const iid = inv.rows[0].id
  await as(MGR,'authenticated',`insert into investments(investor_id, amount, invested_at) values ($1, 1000, '2026-09-30T20:00:00Z')`, [iid])
  // Director cannot write
  await expectFail('director insert expense', ()=>as(DIR,'authenticated',`insert into expenses(expense_date, amount, category, payee) values ('2026-09-10', 1, 'Rent', 'x')`))
  await expectFail('director update expense', ()=>as(DIR,'authenticated',`update expenses set amount = 1 where id = $1`, [eid]))
  await expectFail('director delete expense', ()=>as(DIR,'authenticated',`delete from expenses where id = $1`, [eid]))
  await expectFail('director insert investor', ()=>as(DIR,'authenticated',`insert into investors(full_name) values ('x')`))
  await expectFail('director update investor', ()=>as(DIR,'authenticated',`update investors set full_name='y' where id=$1`,[iid]))
  await expectFail('director update investment', ()=>as(DIR,'authenticated',`update investments set amount=1`))
  await expectFail('director update own profile role', ()=>as(DIR,'authenticated',`update profiles set role='finance_manager' where id=$1`,[DIR]))
  await expectFail('director insert audit', ()=>as(DIR,'authenticated',`insert into audit_log(table_name, action) values ('x','INSERT')`))
  await expectFail('director upload', ()=>as(DIR,'authenticated',`insert into storage.objects(bucket_id, name) values ('attachments','expenses/a/b.pdf')`))
  // Manager cannot hard delete / truncate / touch audit
  await expectFail('manager delete expense', ()=>as(MGR,'authenticated',`delete from expenses where id = $1`, [eid]))
  await expectFail('manager truncate', ()=>as(MGR,'authenticated',`truncate expenses`))
  await expectFail('manager update audit', ()=>as(MGR,'authenticated',`update audit_log set action='X'`))
  await expectFail('manager delete audit', ()=>as(MGR,'authenticated',`delete from audit_log`))
  await expectFail('manager insert profile', ()=>as(MGR,'authenticated',`insert into profiles values ($1,'n','finance_manager')`,[NOP]))
  await expectFail('manager upload outside folder', ()=>as(MGR,'authenticated',`insert into storage.objects(bucket_id, name) values ('attachments','evil/b.pdf')`))
  await as(MGR,'authenticated',`insert into storage.objects(bucket_id, name) values ('attachments','expenses/${eid}/a.pdf')`).then(()=>ok('manager upload ok'))
  await expectFail('manager delete object', ()=>as(MGR,'authenticated',`delete from storage.objects`))
  await expectFail('manager update object', ()=>as(MGR,'authenticated',`update storage.objects set name='expenses/x.pdf'`))
  await expectFail('manager overflow text', ()=>as(MGR,'authenticated',`update expenses set description=repeat('a',2000) where id=$1`,[eid]))
  // Manager update keeps created_by
  await as(MGR,'authenticated',`update expenses set amount = 150, created_by = $2, created_at = '2000-01-01' where id = $1`, [eid, DIR])
  const chk = await c.query('select created_by, created_at, amount from expenses where id=$1',[eid])
  chk.rows[0].created_by===MGR && chk.rows[0].created_at.getFullYear()>2000 ? ok('update cannot rewrite ownership') : bad('ownership rewritten', chk.rows[0])
  // Soft delete then frozen
  await as(MGR,'authenticated',`update expenses set is_deleted = true where id = $1`, [eid])
  await expectFail('update soft-deleted row', ()=>as(MGR,'authenticated',`update expenses set is_deleted=false where id=$1`,[eid]))
  // Investor deactivate, then contribution blocked
  await as(MGR,'authenticated',`update investors set is_active=false where id=$1`,[iid])
  await expectFail('contribution to inactive investor', ()=>as(MGR,'authenticated',`insert into investments(investor_id, amount) values ($1, 5)`,[iid]))
  await as(MGR,'authenticated',`update investments set notes='edit ok', investor_id=investor_id`).then(()=>ok('edit contribution of inactive investor')).catch(e=>bad('edit inactive', e.message))
  // Anon sees nothing
  await expectFail('anon select expenses', ()=>as(null,'anon',`select * from expenses`))
  await expectFail('anon rpc', ()=>as(null,'anon',`select dashboard_summary()`))
  // No-profile user sees nothing
  const np = await as(NOP,'authenticated',`select count(*)::int n from expenses`); np.rows[0].n===0 ? ok('no-profile user sees 0 rows') : bad('no-profile sees rows')
  // Director reads
  const dr = await as(DIR,'authenticated',`select count(*)::int n from expenses`); dr.rows[0].n===1 ? ok('director reads expenses (incl. deleted row at db level)') : bad('director read', dr.rows)
  const pr = await as(DIR,'authenticated',`select count(*)::int n from profiles`); pr.rows[0].n===2 ? ok('director reads profile names') : bad('profiles', pr.rows)
  // Audit
  const au = await c.query(`select table_name, action, changed_by from audit_log order by id`)
  console.log(au.rows.map(r=>`${r.table_name}:${r.action}:${r.changed_by===MGR?'MGR':r.changed_by}`).join(' | '))
  au.rows.some(r=>r.action==='SOFT_DELETE' && r.table_name==='expenses') && au.rows.some(r=>r.action==='SOFT_DELETE' && r.table_name==='investors') ? ok('audit soft deletes') : bad('audit')
  // Dashboard
  const ds = await as(DIR,'authenticated',`select dashboard_summary('2026-09-01','2026-10-31')`); console.log(JSON.stringify(ds.rows[0].dashboard_summary))
  const ft = await as(DIR,'authenticated',`select filtered_total('investments', '2026-10-01', '2026-10-01') t`); Number(ft.rows[0].t)===1000 ? ok('IST date bucket for investment at 20:00Z') : bad('tz', ft.rows)
  const is = await as(DIR,'authenticated',`select full_name, total_invested, contribution_count from investor_summary`); console.log('INVESTORS', JSON.stringify(is.rows))
  const ns = await as(NOP,'authenticated',`select count(*)::int n from investor_summary`); ns.rows[0].n===0 ? ok('view respects RLS') : bad('view leaks')

  // ---------------------------------------------------------------- investor portal (008)
  await c.query(fs.readFileSync(M+'008_investor_portal.sql','utf8')); ok('008 can be run twice')
  await c.query(`update auth.users set email='manager@company.com' where id=$1; `.replace('$1',`'${MGR}'`)); await c.query(`update auth.users set email='director@company.com' where id='${DIR}'`)
  const PW='Strong-Pass-123!'
  const bob = (await as(MGR,'authenticated',`insert into investors(full_name) values ('Bob') returning id, interest_rate`)).rows[0]
  Number(bob.interest_rate)===12 ? ok('default interest rate is 12%') : bad('default rate', bob.interest_rate)
  const carol = (await as(MGR,'authenticated',`insert into investors(full_name) values ('Carol') returning id`)).rows[0].id
  await as(MGR,'authenticated',`insert into investments(investor_id, amount, invested_at) values ($1, 5000, '2026-01-05T06:00:00Z'), ($1, 5000, '2026-02-05T06:00:00Z')`, [bob.id])
  await as(MGR,'authenticated',`insert into investments(investor_id, amount) values ($1, 777)`, [carol])
  await expectFail('investor rate above 100%', ()=>as(MGR,'authenticated',`update investors set interest_rate=150 where id=$1`,[bob.id]))
  await expectFail('director creates investor login', ()=>as(DIR,'authenticated',`select create_investor_login($1,'bob@x.com',$2)`,[bob.id, PW]))
  await expectFail('anon creates investor login', ()=>as(null,'anon',`select create_investor_login($1,'bob@x.com',$2)`,[bob.id, PW]))
  await expectFail('investor login with weak password', ()=>as(MGR,'authenticated',`select create_investor_login($1,'bob@x.com','short')`,[bob.id]))
  await expectFail('investor login reusing a staff email', ()=>as(MGR,'authenticated',`select create_investor_login($1,'Manager@Company.com',$2)`,[bob.id, PW]))
  const cr = await as(MGR,'authenticated',`select create_investor_login($1,' Bob@X.com ',$2) r`,[bob.id, PW])
  cr.rows[0].r==='created' ? ok('manager creates investor login') : bad('create login', cr.rows)
  const BOB = (await c.query(`select user_id from investor_accounts where investor_id=$1`,[bob.id])).rows[0].user_id
  const bu = (await c.query(`select email, encrypted_password from auth.users where id=$1`,[BOB])).rows[0]
  bu.email==='bob@x.com' && bu.encrypted_password && bu.encrypted_password!==PW ? ok('login email normalised, password hashed') : bad('auth row', bu)
  await expectFail('second investor reusing a login email', ()=>as(MGR,'authenticated',`select create_investor_login($1,'bob@x.com',$2)`,[carol, PW]))
  // What the investor sees
  const portal = (await as(BOB,'authenticated',`select investor_portal() p`)).rows[0].p
  portal?.full_name==='Bob' && portal.contributions.length===2 && !JSON.stringify(portal).includes('777') ? ok('investor sees only their own contributions') : bad('portal', portal)
  const myid = (await as(BOB,'authenticated',`select my_investor_id() i`)).rows[0].i; myid===bob.id ? ok('my_investor_id') : bad('my_investor_id', myid)
  for (const t of ['expenses','earnings','investors','investments','investor_summary','investor_accounts','audit_log','profiles']) {
    const r = await as(BOB,'authenticated',`select count(*)::int n from ${t}`); r.rows[0].n===0 ? ok(`investor sees 0 rows in ${t}`) : bad(`investor reads ${t}`, r.rows)
  }
  const bd = await as(BOB,'authenticated',`select dashboard_summary() d`); Number(bd.rows[0].d.total_invested)===0 ? ok('investor gets an empty main dashboard') : bad('dashboard leak', bd.rows[0].d)
  await expectFail('investor inserts investment', ()=>as(BOB,'authenticated',`insert into investments(investor_id, amount) values ($1, 1)`,[bob.id]))
  await expectFail('investor links themselves to another investor', ()=>as(BOB,'authenticated',`insert into investor_accounts(investor_id, user_id, login_email) values ($1,$2,'x@x.com')`,[carol, BOB]))
  await expectFail('investor rewrites their link', ()=>as(BOB,'authenticated',`update investor_accounts set investor_id=$1`,[carol]))
  await expectFail('investor resets own password via function', ()=>as(BOB,'authenticated',`select create_investor_login($1,'bob@x.com',$2)`,[bob.id, PW]))
  await expectFail('investor removes a login', ()=>as(BOB,'authenticated',`select remove_investor_login($1)`,[bob.id]))
  const st = (await as(NOP,'authenticated',`select investor_portal() p`)).rows[0].p; st===null ? ok('non-investor gets no portal data') : bad('portal leak', st)
  const sp = (await as(MGR,'authenticated',`select investor_portal() p`)).rows[0].p; sp===null ? ok('staff get no portal data') : bad('staff portal', sp)
  const ms = await as(MGR,'authenticated',`select login_email, interest_rate from investor_summary where id=$1`,[bob.id]); ms.rows[0].login_email==='bob@x.com' ? ok('manager sees login on investor list') : bad('summary login', ms.rows)
  // Reset ends sessions; remove deletes the login but keeps the money
  await c.query(`insert into auth.sessions(user_id) values ($1)`,[BOB])
  const rs = await as(MGR,'authenticated',`select create_investor_login($1,'bob2@x.com','Another-Pass-456?') r`,[bob.id])
  const sess = (await c.query(`select count(*)::int n from auth.sessions where user_id=$1`,[BOB])).rows[0].n
  rs.rows[0].r==='reset' && sess===0 ? ok('password reset ends sessions') : bad('reset', {r: rs.rows, sess})
  await as(MGR,'authenticated',`select remove_investor_login($1)`,[bob.id])
  const gone = (await c.query(`select (select count(*) from auth.users where id=$1)::int u, (select count(*) from investments where investor_id=$2)::int i`,[BOB, bob.id])).rows[0]
  gone.u===0 && gone.i===2 ? ok('remove login deletes account, keeps contributions') : bad('remove', gone)
  const pa = await c.query(`select new_data from audit_log where table_name='investors' and record_id=$1 and new_data ? 'portal_login' order by id`,[bob.id])
  pa.rows.length===3 && !JSON.stringify(pa.rows).includes(PW) ? ok('login changes audited without passwords') : bad('login audit', pa.rows)
  await as(MGR,'authenticated',`select create_investor_login($1,'director@company.com',$2)`,[bob.id, PW]).then(()=>bad('hijack director email')).catch(()=>ok('cannot take over a staff account by email'))
  // Self-service: saving an investor's email prepares a sign-in with no password
  const dave = (await as(MGR,'authenticated',`insert into investors(full_name, email) values ('Dave', ' Dave@Mail.com ') returning id`)).rows[0].id
  const dl = (await c.query(`select a.login_email, u.encrypted_password from investor_accounts a join auth.users u on u.id=a.user_id where a.investor_id=$1`,[dave])).rows[0]
  dl?.login_email==='dave@mail.com' && dl.encrypted_password==='' ? ok('email on new investor prepares a password-less sign-in') : bad('pending login', dl)
  const dst = (await as(MGR,'authenticated',`select investor_login_status($1) s`,[dave])).rows[0].s
  dst.has_password===false && dst.login_email==='dave@mail.com' ? ok('status shows waiting for password') : bad('status', dst)
  const ddir = (await as(DIR,'authenticated',`select investor_login_status($1) s`,[dave])).rows[0].s; ddir ? ok('director can read login status') : bad('director status')
  const dnp = (await as(NOP,'authenticated',`select investor_login_status($1) s`,[dave])).rows[0].s; dnp===null ? ok('no-profile user gets no login status') : bad('status leak', dnp)
  await as(MGR,'authenticated',`update investors set email='dave.new@mail.com' where id=$1`,[dave])
  const dm = (await c.query(`select u.email from investor_accounts a join auth.users u on u.id=a.user_id where a.investor_id=$1`,[dave])).rows[0]
  dm?.email==='dave.new@mail.com' ? ok('changing the email moves the sign-in') : bad('move', dm)
  const eve = (await as(MGR,'authenticated',`insert into investors(full_name, email) values ('Eve', 'director@company.com') returning id`)).rows[0].id
  const el = (await c.query(`select count(*)::int n from investor_accounts where investor_id=$1`,[eve])).rows[0].n
  const est = (await as(MGR,'authenticated',`select investor_login_status($1) s`,[eve])).rows[0].s
  el===0 && est.email_taken===true ? ok('investor with a staff email gets no sign-in (flagged)') : bad('staff email linked', {el, est})
  const dupe = (await as(MGR,'authenticated',`insert into investors(full_name, email) values ('Dave twin', 'dave.new@mail.com') returning id`)).rows[0].id
  ;(await c.query(`select count(*)::int n from investor_accounts where investor_id=$1`,[dupe])).rows[0].n===0 ? ok('second investor with same email gets no sign-in') : bad('dupe linked')
  await as(MGR,'authenticated',`select remove_investor_login($1)`,[dave])
  await as(MGR,'authenticated',`update investors set notes='edited', email=email where id=$1`,[dave])
  ;(await c.query(`select count(*)::int n from investor_accounts where investor_id=$1`,[dave])).rows[0].n===0 ? ok('editing details does not bring back a removed sign-in') : bad('removed login recreated')
  await as(MGR,'authenticated',`update investors set email=null where id=$1`,[dupe])
  await as(MGR,'authenticated',`update investors set email=null where id=$1`,[eve])
  const fr = (await as(MGR,'authenticated',`insert into investors(full_name, email) values ('Fran', 'fran@mail.com') returning id`)).rows[0].id
  await as(MGR,'authenticated',`update investors set email=null where id=$1`,[fr])
  ;(await c.query(`select count(*)::int n from auth.users where lower(email)='fran@mail.com'`)).rows[0].n===0 ? ok('clearing the email deletes an unused sign-in') : bad('unused login kept')
  const reg = async (e) => (await as(null,'anon',`select investor_email_registered($1) r`,[e])).rows[0].r
  ;(await reg(' Dave.New@mail.com '))===false && (await reg('bob2@x.com'))===false ? ok('removed / unknown emails are not listed') : bad('listed check removed')
  const gid = (await as(MGR,'authenticated',`insert into investors(full_name, email) values ('Gina', 'gina@mail.com') returning id`)).rows[0].id
  ;(await reg('GINA@mail.com '))===true && (await reg('director@company.com'))===false ? ok('anon can check if an email is a listed investor (staff emails are not)') : bad('listed check')
  await expectFail('anon reads investor_accounts', ()=>as(null,'anon',`select * from investor_accounts`))
  // Removed sign-in can be given back with the same email; reset can move the email
  await as(MGR,'authenticated',`select remove_investor_login($1)`,[gid])
  const back = (await as(MGR,'authenticated',`select create_investor_login($1,'gina@mail.com',$2) r`,[gid, PW])).rows[0].r
  const gl = (await c.query(`select a.login_email, u.encrypted_password<>'' pw from investor_accounts a join auth.users u on u.id=a.user_id where a.investor_id=$1`,[gid])).rows[0]
  back==='created' && gl?.login_email==='gina@mail.com' && gl.pw ? ok('removed sign-in can be created again with the same email') : bad('recreate', {back, gl})
  const mv = (await as(MGR,'authenticated',`select create_investor_login($1,'gina.new@mail.com',$2) r`,[gid, PW])).rows[0].r
  const gm = (await c.query(`select i.email ie, a.login_email le from investors i join investor_accounts a on a.investor_id=i.id where i.id=$1`,[gid])).rows[0]
  mv==='reset' && gm.ie==='gina.new@mail.com' && gm.le==='gina.new@mail.com' ? ok('manager reset with a new email updates investor and sign-in') : bad('move on reset', {mv, gm})
  const noemail = (await as(MGR,'authenticated',`insert into investors(full_name) values ('Hal') returning id`)).rows[0].id
  const hs = (await as(MGR,'authenticated',`select investor_login_status($1) s`,[noemail])).rows[0].s
  hs.login_email===null && hs.email_taken===false ? ok('investor without email: no sign-in, not flagged') : bad('no email status', hs)
  await expectFail('investor calls internal helper', ()=>as(BOB,'authenticated',`select _create_auth_user('x@y.com','x')`))
  await expectFail('manager calls internal helper', ()=>as(MGR,'authenticated',`select ensure_investor_login($1)`,[dave]))
} catch (e) { bad('harness', e.message) }
await c.end(); await db.stop()
console.log(fails ? `${fails} FAILURES` : 'ALL PASSED')
fs.rmSync(path.join(here, '.pgdata'), { recursive: true, force: true })
process.exit(fails ? 1 : 0)
