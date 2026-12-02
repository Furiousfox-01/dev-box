import { mount } from 'svelte'
import './app.css'

// theme before first paint: saved choice, else the OS preference
try {
  const t = localStorage.getItem('devbox.theme')
  document.documentElement.dataset.theme = t ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
} catch {}
import App from './App.svelte'

const app = mount(App, { target: document.getElementById('app')! })

export default app
