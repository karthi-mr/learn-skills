// Phase 9 — SEO metadata (reference solution). React 19 hoists these into <head>.
export function Seo({ title, description, canonical, image }) {
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      {canonical && <link rel="canonical" href={canonical} />}
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      {image && <meta property="og:image" content={image} />}
    </>
  );
}
