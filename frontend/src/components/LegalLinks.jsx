// Links to the public legal pages (pages/LegalPage.jsx): in footers, under the sign-up form and at checkout.
// Kept apart from LegalPage so the small link list doesn't pull the whole page into the main bundle.
import { Link } from 'react-router'

export const LEGAL_DOCS = {
  terms: { path: '/terms', title: 'Terms of Service' },
  privacy: { path: '/privacy', title: 'Privacy Policy' },
  refund: { path: '/refund', title: 'Refund & Cancellation' },
  contact: { path: '/contact', title: 'Contact us' },
}

export default function LegalLinks({ className = '' }) {
  return (
    <nav className={`legal-links ${className}`} aria-label="Legal">
      {Object.values(LEGAL_DOCS).map((d) => <Link key={d.path} to={d.path}>{d.title}</Link>)}
    </nav>
  )
}
