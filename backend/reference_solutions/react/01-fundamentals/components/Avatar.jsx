// Avatar.

export function Avatar({ src, name, size = 64 }) {
  if (src) return <img src={src} alt={name} width={size} height={size} style={{ borderRadius: '50%' }} />;
  const initials = name.split(/\s+/).filter(Boolean).map((part) => part[0].toUpperCase()).join('');
  return (
    <div role="img" aria-label={name}
      style={{ width: size, height: size, borderRadius: '50%', display: 'grid', placeItems: 'center', background: '#7c5cff', color: '#fff', fontWeight: 700 }}>
      {initials}
    </div>
  );
}
