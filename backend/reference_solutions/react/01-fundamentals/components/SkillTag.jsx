// SkillTag.

export function SkillTag({ label, level = 'beginner' }) {
  return <span className={`tag tag-${level}`}>{label}</span>;
}
