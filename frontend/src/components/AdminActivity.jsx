// Admin → Activity: every change an admin made (prices, coupons, course access, courses, the admin account itself),
// newest first. Only admins can open it; the server keeps the log (backend/app/audit.py).
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, History } from 'lucide-react'
import { api } from '../api'
import { Loader } from './ui'

const PAGE = 50
const KINDS = [['', 'Everything'], ['course', 'Courses'], ['coupon', 'Coupons'], ['price', 'Prices'], ['access', 'Course access'], ['pass', 'Passes'], ['profile', 'Public profiles'], ['admin', 'Admin account'], ['content', 'Content reloads'], ['image', 'Lesson pictures'], ['announcement', 'Announcements']]
const LABEL = {
  'admin.create': 'Created the admin account', 'admin.promote': 'Made an account admin', 'admin.revoke': 'Removed admin rights',
  'course.create': 'Created a course', 'course.update': 'Edited a course', 'course.publish': 'Published a course',
  'course.unpublish': 'Unpublished a course', 'course.delete': 'Deleted a course draft',
  'coupon.create': 'Created a coupon', 'coupon.update': 'Changed a coupon', 'coupon.delete': 'Deleted a coupon',
  'price.mode': 'Switched paid courses', 'price.set': 'Set a course price', 'price.reset': 'Reset a course price',
  'pass.give': 'Gave a learner an all-access pass', 'pass.take': 'Took back an all-access pass', 'profile.hide': 'Hid a public profile', 'profile.show': 'Allowed a public profile again', 'pass.price': 'Changed an all-access pass',
  'access.grant': 'Opened a course for a learner', 'access.revoke': 'Took a course away from a learner',
  'content.reload': 'Reloaded course content', 'course.duplicate': 'Duplicated a course', 'course.import': 'Imported a course',
  'image.upload': 'Uploaded a lesson picture',
  'announcement.create': 'Posted an announcement', 'announcement.end': 'Ended an announcement', 'announcement.delete': 'Deleted an announcement',
}
const when = (s) => new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function AdminActivity() {
  const [q, setQ] = useState({ action: '', offset: 0 })
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    api.adminActivity({ ...q, limit: PAGE }).then((r) => alive && setData(r)).catch((e) => alive && setError(e.message))
    return () => { alive = false }
  }, [q])
  const last = data ? Math.min(data.total, q.offset + data.items.length) : 0

  return (
    <section className="card insights-card">
      <div className="row between center-v wrap admin-users-head">
        <h2 className="section-title"><History size={18} /> Admin activity {data && <span className="muted small">· {data.total}</span>}</h2>
        <div className="row center-v admin-filters">
          <select value={q.action} onChange={(e) => { setData(null); setQ({ action: e.target.value, offset: 0 }) }} aria-label="Show activity of one kind">
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>
      <p className="muted small cb-lead">Every change made from the Admin page or the server's admin command, and who made it. Only admins can see this.</p>
      {error ? <div className="form-error">{error}</div> : !data ? <Loader variant="inline" /> : data.items.length ? (
        <>
          <div className="admin-table-wrap">
            <table className="insights-table">
              <thead><tr><th>When</th><th>Admin</th><th>What</th><th>On</th><th>Details</th></tr></thead>
              <tbody>{data.items.map((i) => (
                <tr key={i.id}>
                  <td className="admin-nowrap">{when(i.at)}</td>
                  <td className="small">{i.admin}</td>
                  <td>{LABEL[i.action] || i.action}</td>
                  <td><strong>{i.target || '—'}</strong></td>
                  <td className="muted small">{i.detail}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {data.total > PAGE && (
            <div className="row center-v admin-pager">
              <span className="muted small">{q.offset + 1}–{last} of {data.total}</span>
              <button type="button" className="icon-btn" disabled={q.offset === 0} onClick={() => setQ({ ...q, offset: Math.max(0, q.offset - PAGE) })} aria-label="Previous page"><ChevronLeft size={16} /></button>
              <button type="button" className="icon-btn" disabled={last >= data.total} onClick={() => setQ({ ...q, offset: q.offset + PAGE })} aria-label="Next page"><ChevronRight size={16} /></button>
            </div>
          )}
        </>
      ) : <p className="muted">Nothing here yet — changes to prices, coupons, course access and courses show up as they happen.</p>}
    </section>
  )
}
