import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { loadSiteCharacters } from './lib/siteCharacters.js'
import { loadSiteEvents } from './lib/siteEvents.js'
import './styles/global.css'

// 사이트에서 만든·지운 인물과 사건을 목록에 먼저 합친 뒤에 페이지들을 불러온다.
// (페이지들이 인물 목록을 불러올 때 한 번 읽어 두기 때문)
async function start() {
  await Promise.all([loadSiteCharacters(), loadSiteEvents()])
  const [{ default: App }, { AuthProvider }, { CharacterEditsProvider }, { ThemeSongProvider }] = await Promise.all([
    import('./App.jsx'),
    import('./lib/auth.jsx'),
    import('./lib/characterEdits.jsx'),
    import('./lib/themeSong.jsx'),
  ])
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
}
start()
