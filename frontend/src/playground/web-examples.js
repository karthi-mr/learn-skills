// Starting points for the Playground's HTML & CSS tab.
export const BLANK = {
  html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My page</title>
</head>
<body>
  <h1>Hello, web!</h1>
  <p>Edit the HTML and CSS — the preview updates as you type.</p>
</body>
</html>`,
  css: `body {
  font-family: system-ui, sans-serif;
  margin: 2rem;
  line-height: 1.5;
}

h1 {
  color: #7c5cff;
}`,
}

export const WEB_EXAMPLES = [
  {
    id: 'profile', label: 'Profile card',
    html: `<article class="card">
  <img src="https://picsum.photos/seed/skillforge/160" alt="Portrait of Asha Rao" width="80" height="80">
  <h2>Asha Rao</h2>
  <p class="role">Front-end developer · Chennai</p>
  <p>I build accessible, fast websites with semantic HTML and modern CSS.</p>
  <a class="btn" href="mailto:asha@example.com">Say hello</a>
</article>`,
    css: `body {
  font-family: system-ui, sans-serif;
  background: #f3f1ff;
  display: grid;
  place-items: center;
  min-height: 100vh;
  margin: 0;
}

.card {
  background: white;
  max-width: 320px;
  padding: 2rem;
  border-radius: 16px;
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.1);
  text-align: center;
}

.card img { border-radius: 50%; }
.card h2 { margin: 0.5rem 0 0; }
.role { color: #6b6b80; margin-top: 0.25rem; }

.btn {
  display: inline-block;
  padding: 0.6rem 1.2rem;
  border-radius: 999px;
  background: #7c5cff;
  color: white;
  text-decoration: none;
  transition: transform 0.2s;
}
.btn:hover { transform: translateY(-2px); }`,
  },
  {
    id: 'navbar', label: 'Flexbox navbar',
    html: `<header class="site-header">
  <a class="logo" href="#">Brew&amp;Co</a>
  <nav aria-label="Main">
    <ul>
      <li><a href="#menu">Menu</a></li>
      <li><a href="#about">About</a></li>
      <li><a href="#visit">Visit us</a></li>
    </ul>
  </nav>
</header>
<main>
  <h1 id="menu">Coffee, slowly.</h1>
  <p>Resize the preview (Mobile / Tablet / Laptop) to see the navigation wrap.</p>
</main>`,
    css: `* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; }

.site-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.5rem;
  background: #2b1d14;
}

.logo { color: #f6c177; font-weight: 800; font-size: 1.4rem; text-decoration: none; }

nav ul {
  display: flex;
  gap: 1.25rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

nav a { color: #fbeee0; text-decoration: none; }
nav a:hover { text-decoration: underline; }

main { padding: 2rem 1.5rem; }`,
  },
  {
    id: 'grid', label: 'Responsive grid',
    html: `<h1>Gallery</h1>
<ul class="gallery">
  <li><img src="https://picsum.photos/seed/a/400/300" alt="A mountain lake"></li>
  <li><img src="https://picsum.photos/seed/b/400/300" alt="A city at night"></li>
  <li><img src="https://picsum.photos/seed/c/400/300" alt="A forest path"></li>
  <li><img src="https://picsum.photos/seed/d/400/300" alt="A beach at sunset"></li>
  <li><img src="https://picsum.photos/seed/e/400/300" alt="Desert dunes"></li>
  <li><img src="https://picsum.photos/seed/f/400/300" alt="Snowy peaks"></li>
</ul>`,
    css: `body { font-family: system-ui, sans-serif; margin: 1.5rem; }

.gallery {
  list-style: none;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 1rem;
}

.gallery img {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border-radius: 12px;
  display: block;
}`,
  },
  {
    id: 'form', label: 'Sign-up form',
    html: `<form class="signup">
  <h2>Create your account</h2>
  <label for="name">Full name</label>
  <input id="name" name="name" autocomplete="name" required>

  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="email" required>

  <label for="pw">Password <small>(8+ characters)</small></label>
  <input id="pw" name="password" type="password" minlength="8" required>

  <label class="check"><input type="checkbox" name="news"> Send me the newsletter</label>
  <button>Sign up</button>
</form>`,
    css: `body { font-family: system-ui, sans-serif; background: #f6f7fb; margin: 0; padding: 2rem; }

.signup {
  max-width: 360px;
  margin: auto;
  display: grid;
  gap: 0.4rem;
  background: white;
  padding: 1.5rem;
  border-radius: 12px;
}

input:not([type="checkbox"]) {
  padding: 0.55rem 0.7rem;
  border: 1px solid #c9cbe0;
  border-radius: 8px;
  font: inherit;
  margin-bottom: 0.6rem;
}

input:user-invalid { border-color: crimson; }
input:focus-visible { outline: 3px solid #7c5cff55; border-color: #7c5cff; }

.check { display: flex; gap: 0.5rem; align-items: center; }

button {
  margin-top: 0.8rem;
  padding: 0.7rem;
  border: 0;
  border-radius: 8px;
  background: #7c5cff;
  color: white;
  font: inherit;
  font-weight: 600;
}`,
  },
  {
    id: 'motion', label: 'Animation',
    html: `<div class="stage">
  <div class="ball"></div>
  <button class="pulse">Hover me</button>
</div>`,
    css: `body { margin: 0; font-family: system-ui, sans-serif; }

.stage {
  height: 260px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #1e1b4b, #4c1d95);
}

.ball {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: #f472b6;
  animation: bounce 1s ease-in-out infinite alternate;
}

@keyframes bounce {
  from { transform: translateY(-40px); }
  to   { transform: translateY(40px) scale(1.1, 0.9); }
}

.pulse {
  padding: 0.7rem 1.4rem;
  border: 0;
  border-radius: 999px;
  background: white;
  font: inherit;
  transition: transform 0.2s, box-shadow 0.2s;
}
.pulse:hover { transform: scale(1.06); box-shadow: 0 0 0 6px #ffffff33; }

@media (prefers-reduced-motion: reduce) {
  .ball { animation: none; }
}`,
  },
]
