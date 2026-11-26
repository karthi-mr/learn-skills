// Phase 2 — Movie Search App (reference solution)
import { useEffect, useRef, useState } from 'react';

export default function MovieSearch({ apiUrl = '/api/movies' }) {
  const [query, setQuery] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | success | error
  const [results, setResults] = useState([]);
  const [validation, setValidation] = useState('');
  const [favourites, setFavourites] = useState([]);
  const inputRef = useRef(null);
  const controllerRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    return () => controllerRef.current?.abort();
  }, []);

  async function search(term) {
    controllerRef.current?.abort();               // cancel any older request
    const controller = new AbortController();
    controllerRef.current = controller;
    setLastQuery(term);
    setStatus('loading');
    try {
      const res = await fetch(`${apiUrl}?q=${encodeURIComponent(term)}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (controllerRef.current !== controller) return;   // a newer search started meanwhile
      setResults(data);
      setStatus('success');
    } catch (err) {
      if (err.name === 'AbortError' || controllerRef.current !== controller) return;
      setResults([]);
      setStatus('error');
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    const term = query.trim();
    if (!term) {
      setValidation('Please enter a search term');
      return;
    }
    setValidation('');
    search(term);
  }

  function handleClear() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setQuery('');
    setResults([]);
    setStatus('idle');
    setValidation('');
    inputRef.current?.focus();
  }

  const isFavourite = (movie) => favourites.some((f) => f.id === movie.id);
  function toggleFavourite(movie) {
    setFavourites((list) => (list.some((f) => f.id === movie.id) ? list.filter((f) => f.id !== movie.id) : [...list, movie]));
  }

  return (
    <div className="movie-search">
      <form onSubmit={handleSubmit} role="search">
        <label htmlFor="movie-q">Search movies</label>{' '}
        <input id="movie-q" ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit">Search</button>
        <button type="button" onClick={handleClear}>Clear</button>
      </form>
      {validation && <p className="validation">{validation}</p>}

      {status === 'loading' && <p role="status">Loading…</p>}
      {status === 'error' && (
        <div role="alert">
          Something went wrong. <button onClick={() => search(lastQuery)}>Retry</button>
        </div>
      )}
      {status === 'success' && results.length === 0 && <p>No movies found for "{lastQuery}"</p>}
      {status === 'success' && results.length > 0 && (
        <ul aria-label="Results">
          {results.map((movie) => (
            <li key={movie.id}>
              {movie.title} ({movie.year}){' '}
              <button onClick={() => toggleFavourite(movie)}>
                {isFavourite(movie) ? `Remove ${movie.title} from favourites` : `Add ${movie.title} to favourites`}
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2>Favourites ({favourites.length})</h2>
      <ul aria-label="Favourites">
        {favourites.map((movie) => <li key={movie.id}>{movie.title}</li>)}
      </ul>
    </div>
  );
}
