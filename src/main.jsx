import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './lib/auth.jsx'
import { CharacterEditsProvider } from './lib/characterEdits.jsx'
import { ThemeSongProvider } from './lib/themeSong.jsx'
import './styles/global.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <AuthProvider>
        <CharacterEditsProvider>
          <ThemeSongProvider>
            <App />
          </ThemeSongProvider>
        </CharacterEditsProvider>
      </AuthProvider>
    </HashRouter>
  </StrictMode>,
)
