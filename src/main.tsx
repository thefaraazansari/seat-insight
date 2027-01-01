import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { pathSlug, stadiumSlugs } from './stadiums/catalog'

// ?stadium=<slug> or a stadium's own path opens it; without either (or with an unknown one) the landing page lets you pick.
const slug = pathSlug || (new URLSearchParams(location.search).get('stadium') ?? '')
const Root = stadiumSlugs.includes(slug)
  ? (await import('./App.tsx')).default
  : (await import('./ui/Landing.tsx')).default

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
