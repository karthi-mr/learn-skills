// Prism's language files (prism-python, prism-sql…) add themselves to a global `Prism`. Vite 8's bundler can run them
// before prismjs has set that global, so it is set here first; ES modules run in import order, so a module that imports
// this one and then the languages always has Prism ready (see prismLanguages.js).
import Prism from 'prismjs'

globalThis.Prism = Prism

export default Prism
