// ProfileCard.
import { Avatar } from './Avatar.jsx'
import { SkillTag } from './SkillTag.jsx'

const isExternal = (href) => /^https?:\/\//.test(href);

export function ProfileCard({ name, title, avatarUrl, skills = [], links = [], children }) {
  return (
    <article className="profile-card">
      <Avatar src={avatarUrl} name={name} />
      <h2>{name}</h2>
      <p>{title}</p>
      {skills.length > 0 && (
        <ul aria-label="Skills">
          {skills.map((skill) => (
            <li key={skill.label}><SkillTag label={skill.label} level={skill.level} /></li>
          ))}
        </ul>
      )}
      {links.length > 0 && (
        <nav aria-label="Links">
          {links.map((link) =>
            isExternal(link.href) ? (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
            ) : (
              <a key={link.href} href={link.href}>{link.label}</a>
            ),
          )}
        </nav>
      )}
      <footer>{children}</footer>
    </article>
  );
}
