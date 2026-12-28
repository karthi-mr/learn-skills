// /terms, /privacy, /refund, /contact — the public legal pages. No account needed. The site's details (who runs it,
// how to reach them, the refund window) come from the server's .env through GET /api/legal (backend/app/routers/
// legal.py), and the privacy policy lists only the outside services this copy actually uses.
// When the wording here changes, update POLICIES_UPDATED in legal.py. This is a sensible starting point, not legal
// advice: have it checked before taking payments at scale.
import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router'
import { AlertTriangle } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'
import { LEGAL_DOCS } from '../components/LegalLinks'

const DOCS = LEGAL_DOCS

const longDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

export default function LegalPage({ doc }) {
  const { user } = useAuth()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const meta = DOCS[doc]

  useEffect(() => { api.legal().then(setInfo).catch((e) => setError(e.message)) }, [])
  useEffect(() => { document.title = `${meta.title} — ${info?.app_name || 'SkillForge'}` }, [meta.title, info])

  return (
    <div className="catalog legal-page">
      <header className="catalog-top">
        <Link to={user ? '/' : '/courses'} className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></Link>
        <div className="row center-v catalog-top-actions">
          <ThemeSwitch />
          {user
            ? <Link className="btn btn-primary btn-sm" to="/">Go to your dashboard</Link>
            : <Link className="btn btn-ghost btn-sm" to="/courses">Courses</Link>}
        </div>
      </header>

      <main className="legal-wrap">
        <nav className="seg legal-tabs" aria-label="Legal pages">
          {Object.entries(DOCS).map(([k, d]) => <NavLink key={k} to={d.path} className={({ isActive }) => (isActive ? 'on' : '')}>{d.title}</NavLink>)}
        </nav>
        <article className="card legal-card">
          <h1>{meta.title}</h1>
          {error && <div className="form-error">{error}</div>}
          {!info ? (!error && <div className="loader-wrap"><div className="spinner" /></div>) : (<>
            <p className="muted small">Last updated {longDate(info.updated)}</p>
            {!info.configured && (
              <div className="legal-missing" role="note">
                <AlertTriangle size={16} aria-hidden />
                <span>Some details on this page aren&apos;t filled in yet. The site owner sets {info.missing.join(', ')} in
                  the server&apos;s <code>.env</code>.</span>
              </div>
            )}
            {doc === 'terms' && <Terms i={info} />}
            {doc === 'privacy' && <Privacy i={info} />}
            {doc === 'refund' && <Refund i={info} />}
            {doc === 'contact' && <Contact i={info} />}
          </>)}
        </article>
      </main>
    </div>
  )
}

/** A detail from the server's .env, or a visible placeholder when it isn't set. */
function V({ v, name }) {
  return v ? <>{v}</> : <span className="legal-blank">[{name} not set]</span>
}
const Owner = ({ i }) => <V v={i.legal_name} name="LEGAL_NAME" />
const Email = ({ i }) => (i.contact_email ? <a href={`mailto:${i.contact_email}`}>{i.contact_email}</a> : <V name="CONTACT_EMAIL" />)
const Site = ({ i }) => <a href={i.site}>{i.site.replace(/^https?:\/\//, '')}</a>

function Terms({ i }) {
  return (<>
    <p>These terms are an agreement between you and <Owner i={i} /> (&ldquo;we&rdquo;, &ldquo;us&rdquo;), who
      runs {i.app_name} at <Site i={i} />. By creating an account or buying a course you accept them. If you
      don&apos;t agree, please don&apos;t use the site.</p>

    <h2>1. Who can use {i.app_name}</h2>
    <ul>
      <li>You must be <strong>18 or older</strong> to create an account; you confirm this when you sign up. If we
        learn that an account belongs to someone under 18, we&apos;ll close it and delete its data.</li>
      <li>One account per person. Keep your password private; you&apos;re responsible for what happens in your
        account. Tell us at once if you think someone else has used it.</li>
      <li>Give us a real name and an email address you can read: certificates carry your name, and we use the email
        to confirm your account, reset your password and send receipts.</li>
    </ul>

    <h2>2. Courses and payments</h2>
    <ul>
      <li>Module 1 of every course is a free preview. The rest of a paid course is unlocked by a one-time payment, by
        spending XP you&apos;ve earned, or with a coupon.</li>
      <li>Prices are in Indian rupees (₹) and <strong>include GST</strong> where it applies. The price shown at
        checkout is the price you pay. Payments are processed by our payment partner (Razorpay); we never see or
        store your card, UPI or bank details.</li>
      <li>An unlocked course stays available to you for as long as we run {i.app_name}. If we ever close the service
        we&apos;ll give at least 30 days&apos; notice by email, and you can download your data (Account → Your data → Download my data).</li>
      <li>Course content may be updated or improved over time. We won&apos;t remove a course you&apos;ve paid for
        without offering a refund or a comparable course.</li>
      <li>Refunds are covered by our <Link to="/refund">Refund &amp; Cancellation policy</Link>.</li>
    </ul>

    <h2>3. Fair use</h2>
    <p>The code playground runs your code on our servers in an isolated sandbox. You agree not to:</p>
    <ul>
      <li>try to break out of the sandbox, attack, overload or probe the site or other people&apos;s accounts;</li>
      <li>run anything harmful or unrelated to learning (for example malware, crypto-mining, spam or scraping other
        websites);</li>
      <li>copy, resell, publish or share course lessons, quizzes, tests, projects or solutions, or share your account;</li>
      <li>cheat on quizzes, tests, projects or exams, or submit someone else&apos;s work as your own.</li>
    </ul>
    <p>We may suspend or close an account that breaks these rules, and revoke certificates obtained by cheating.</p>

    <h2>4. Certificates</h2>
    <p>When you complete a course and pass its final exam you get a certificate with your name, the course and the
      date. Each certificate has a public verification link so employers can check it; anyone with the link can see
      those three details.</p>
    <p>You can also turn on a public profile (Account → Profile). Keep its text and link honest and lawful, and don&apos;t
      pretend to be someone else. We may hide a profile that breaks these rules.</p>

    <h2>5. Your work and our content</h2>
    <ul>
      <li>Code, notes and notebooks you write are yours. You allow us to store and run them to provide the service.</li>
      <li>Lessons, quizzes, tests, projects, images and the site&apos;s design belong to us or our licensors. Your
        purchase gives you a personal, non-transferable right to use them for your own learning.</li>
      {i.services.ai_explain && <li>&ldquo;Explain this error&rdquo; uses an AI model. Its explanations can be wrong:
        treat them as hints, not guaranteed answers.</li>}
    </ul>

    <h2>6. No guarantees, and limits on liability</h2>
    <p>We work hard to keep {i.app_name} accurate and available, but it&apos;s provided &ldquo;as is&rdquo;. We
      don&apos;t promise it will always be available or error-free, or that a course will lead to a job or result. As
      far as the law allows, we aren&apos;t liable for indirect or consequential losses, and our total liability to
      you is limited to the amount you paid us in the 12 months before the claim. Nothing here limits rights you
      have under the Consumer Protection Act, 2019 that can&apos;t be limited.</p>

    <h2>7. Closing your account</h2>
    <p>You can delete your account at any time from Account settings; this removes your data as described in our{' '}
      <Link to="/privacy">Privacy Policy</Link>. Deleting an account doesn&apos;t by itself give a refund.</p>

    <h2>8. Changes to these terms</h2>
    <p>We may update these terms. The date at the top shows the latest version; for important changes we&apos;ll
      email you or show a notice on the site before they apply. Continuing to use the site after that means you
      accept the new terms.</p>

    <h2>9. Law and disputes</h2>
    <p>These terms are governed by the laws of India. Please contact us first, and we&apos;ll try to resolve any problem
      quickly. Disputes that can&apos;t be resolved go to the courts at <V v={i.jurisdiction} name="LEGAL_JURISDICTION" />.</p>

    <h2>10. Contact</h2>
    <p>Questions about these terms: <Email i={i} />. See <Link to="/contact">Contact us</Link> for all the ways to
      reach us.</p>
  </>)
}

function Privacy({ i }) {
  return (<>
    <p>This policy explains what personal data {i.app_name} (<Site i={i} />) collects, why, and the choices you
      have. <Owner i={i} /> is responsible for your data (the &ldquo;Data Fiduciary&rdquo; under India&apos;s Digital
      Personal Data Protection Act, 2023). When you sign up you confirm you&apos;re 18 or older and consent to the
      processing described here (we record when, and which version of this policy); you can withdraw that consent at
      any time by deleting your account.</p>

    <h2>1. What we collect</h2>
    <table className="legal-table">
      <thead><tr><th>Data</th><th>Why</th></tr></thead>
      <tbody>
        <tr><td>Name, email address, password (stored only as a secure hash)</td><td>To create your account, sign you in, put your name on certificates and email you about your account</td></tr>
        <tr><td>Two-step sign-in and passkey settings (passkeys store only a public key)</td><td>To keep your account secure</td></tr>
        <tr><td>Learning activity: progress, quiz/test/exam answers and scores, projects, code, notebooks, notes, flashcards, study plans, XP and certificates</td><td>To run the courses, grade your work, show your progress and issue certificates</td></tr>
        <tr><td>Signed-in devices: browser type, IP address and times</td><td>To show your active sessions, alert you to new sign-ins and protect against attacks</td></tr>
        {i.services.payments && <tr><td>Payment records: course, amount, coupon, payment and order IDs</td><td>To unlock what you bought, issue receipts and refunds, and keep tax records</td></tr>}
        <tr><td>Server logs: IP address, pages requested, errors</td><td>To keep the site secure and working</td></tr>
      </tbody>
    </table>
    <p>We <strong>don&apos;t</strong> collect your card, UPI or bank details, we don&apos;t use advertising or
      third-party tracking, and we <strong>never sell</strong> your data.</p>

    <h2>2. Cookies and browser storage</h2>
    <p>We use one cookie that keeps you signed in (strictly necessary; it isn&apos;t readable by scripts and
      isn&apos;t shared). Your browser also stores a few preferences, such as the colour theme and editor layout.
      There are no advertising or analytics cookies.</p>

    <h2>3. Who else handles your data</h2>
    <p>Only these services, and only what they need:</p>
    <ul>
      <li><strong>Hosting provider</strong>: the servers that run the site and store its database and backups.</li>
      {i.services.email && <li><strong>Email delivery provider</strong>: to send verification, password-reset, sign-in alert and receipt emails (your name and email address).</li>}
      {i.services.payments && <li><strong>Razorpay</strong> (payment gateway, India): processes your payment under its own privacy policy. We receive only the result and the IDs listed above.</li>}
      {i.services.ai_explain && <li><strong>Anthropic</strong> (AI provider, USA): only when you click &ldquo;Explain this error&rdquo;, the code you&apos;re running and its error message are sent to get an explanation. Don&apos;t put personal information in code you ask it to explain.</li>}
    </ul>
    <p>We may also disclose data when Indian law requires it (for example a valid order from a court or government
      authority). Some of these providers may store data outside India; we use only reputable providers with
      appropriate security.</p>

    <h2>4. How long we keep it</h2>
    <ul>
      <li>Your account and learning data: until you delete your account.</li>
      <li>When you delete your account, it&apos;s removed from the live database immediately, and from backups as
        they expire (within about a week).</li>
      {i.services.payments && <li>Payment and invoice records: as long as Indian tax law requires, even after the account is deleted.</li>}
      <li>Server logs: up to 180 days, as required by India&apos;s cyber-security rules (CERT-In).</li>
      <li>Certificates: a certificate&apos;s public verification link shows your name, the course and the date, and
        stops working when you delete your account.</li>
      <li>Public profile: off unless you turn it on. While it&apos;s on, anyone with the link can see your name, the
        text and link you add, your certificates and, if you choose, your finished projects with scores and your badges.
        It stops working when you turn it off or delete your account.</li>
    </ul>

    <h2>5. Your rights</h2>
    <p>Under the DPDP Act you can:</p>
    <ul>
      <li><strong>Access</strong> your data: Account → Your data → “Download my data” gives you a copy of what we hold about you.</li>
      <li><strong>Correct</strong> it: change your name in Account settings; for anything else, such as your email address, ask us.</li>
      <li><strong>Erase</strong> it: Account → “Delete account”, or ask us.</li>
      <li><strong>Withdraw consent</strong> at any time (by deleting your account; we then stop processing your data, except what the law requires us to keep).</li>
      <li><strong>Nominate</strong> someone to exercise these rights if you die or can&apos;t act yourself: email us.</li>
      <li><strong>Complain</strong>: contact our Grievance Officer below. If you&apos;re not satisfied, you may complain to the Data Protection Board of India.</li>
    </ul>

    <h2>6. Children</h2>
    <p>{i.app_name} accounts are for adults only: you confirm you&apos;re 18 or older when you sign up, and we keep a
      record of when you did. We don&apos;t knowingly collect data from anyone under 18; if we learn that an account
      belongs to a child, we&apos;ll close it and delete its data.</p>

    <h2>7. Security</h2>
    <p>Data is encrypted in transit (HTTPS); passwords are hashed; two-step sign-in and passkeys are available; code
      you run is isolated in a sandbox; and the database is backed up every night. No system is perfectly secure: if a
      breach affects your personal data, we&apos;ll tell you and the Data Protection Board as the law requires.</p>

    <h2>8. Grievance Officer</h2>
    <p><V v={i.grievance_officer} name="GRIEVANCE_OFFICER" /><br />Email: <Email i={i} /><br />
      Address: <V v={i.contact_address} name="CONTACT_ADDRESS" /><br />We aim to reply within 7 days and resolve
      complaints within 30 days.</p>

    <h2>9. Changes</h2>
    <p>We&apos;ll update the date at the top when this policy changes, and email you about important changes.</p>
  </>)
}

function Refund({ i }) {
  const days = i.refund_days
  return (<>
    <p>We want you to be happy with every course on {i.app_name}. Module 1 of every course is free, so you can try a
      course before paying for it.</p>

    <h2>1. When you can get a refund</h2>
    {days > 0 ? (
      <p>You can ask for a <strong>full refund within {days} day{days === 1 ? '' : 's'}</strong> of buying a course,
        as long as you haven&apos;t <strong>passed that course&apos;s final exam or received its certificate</strong>.</p>
    ) : (
      <p>Course purchases are <strong>non-refundable</strong> once the course is unlocked, except in the cases in
        section 2, because Module 1 lets you try every course for free first.</p>
    )}

    <h2>2. Always refunded</h2>
    <ul>
      <li>You were <strong>charged but the course didn&apos;t unlock</strong>: write to us and we&apos;ll unlock it or
        refund you in full, whichever you prefer.</li>
      <li>You were <strong>charged twice</strong> for the same course: we refund the extra payment in full.</li>
      <li>We remove a course you paid for without offering a comparable one.</li>
    </ul>

    <h2>3. Not refundable</h2>
    <ul>
      <li>Requests after the {days > 0 ? `${days}-day window` : 'course is unlocked'} (except section 2).</li>
      <li>Courses whose final exam you&apos;ve passed or whose certificate you&apos;ve received.</li>
      <li>Courses unlocked with XP or a 100% coupon (no money was paid).</li>
      <li>Accounts closed for breaking the <Link to="/terms">Terms of Service</Link>.</li>
    </ul>

    <h2>4. How to ask</h2>
    <p>Email <Email i={i} /> from the address on your account, with the course name and the payment ID from your
      receipt (or the date and amount). We reply within 2 working days.</p>

    <h2>5. How refunds are paid</h2>
    <p>Approved refunds go back to the <strong>original payment method</strong> (card, UPI, net banking or wallet)
      through our payment partner. They usually reach you in <strong>5–7 working days</strong>, depending on your bank.
      There&apos;s no cancellation fee. After a refund, access to the paid part of that course is removed; your progress
      in Module 1 stays.</p>

    <h2>6. Cancellation</h2>
    <p>Courses are a one-time purchase, not a subscription: there&apos;s nothing to cancel and no automatic charges.
      You can delete your account at any time from Account settings.</p>

    <h2>7. Delivery</h2>
    <p>Everything we sell is digital. A course unlocks in your account <strong>immediately</strong> after a successful
      payment; nothing is shipped. If it hasn&apos;t unlocked within a few minutes, contact us.</p>
  </>)
}

function Contact({ i }) {
  return (<>
    <p>We&apos;re happy to help with questions about courses, your account, payments, refunds or your data.</p>
    <dl className="legal-contact">
      <dt>Run by</dt><dd><Owner i={i} /></dd>
      <dt>Email</dt><dd><Email i={i} /> <span className="muted small">· we reply within 2 working days</span></dd>
      {i.contact_phone && <><dt>Phone</dt><dd><a href={`tel:${i.contact_phone.replace(/\s/g, '')}`}>{i.contact_phone}</a></dd></>}
      <dt>Address</dt><dd><V v={i.contact_address} name="CONTACT_ADDRESS" /></dd>
      <dt>Grievance Officer</dt><dd><V v={i.grievance_officer} name="GRIEVANCE_OFFICER" /> (<Email i={i} />)</dd>
      <dt>Website</dt><dd><Site i={i} /></dd>
    </dl>
    <h2>Before you write</h2>
    <ul>
      <li><strong>Can&apos;t sign in?</strong> Use &ldquo;Forgot password?&rdquo; on the <Link to="/login">log-in page</Link>.</li>
      <li><strong>Payment or refund?</strong> Include the payment ID from your receipt. See the <Link to="/refund">Refund policy</Link>.</li>
      <li><strong>Your data?</strong> You can export or delete it yourself in Account settings. See the <Link to="/privacy">Privacy Policy</Link>.</li>
    </ul>
  </>)
}
