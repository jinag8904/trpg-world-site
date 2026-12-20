import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import world, { sectionId } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'

// 자료 페이지(/about/탭): 종족, 능력·기술, 용어를 탭으로 묶는다. (빈칸 지도는 README에만 두고 사이트에서는 뺐다, 2026-12-20)
// 위키처럼 읽는다: 맨 위 찾기 칸(종족·능력·용어를 한꺼번에), PC는 왼쪽 목차.
// 탭은 주소로 고른다. 예전 주소 /about/races, /about/abilities도 그대로 열린다.
const TABS = [
  { id: 'races', label: '종족', file: 'races.md', key: 'races' },
  { id: 'abilities', label: '능력·기술', file: 'abilities.md', key: 'abilities' },
  { id: 'glossary', label: '용어', file: 'README.md', section: '용어' },
]

// 마크다운 표 줄을 칸 배열로 나눈다(머리줄·구분줄 포함).
function tableRows(md) {
  return (md || '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
}

// 용어 표(용어 | 설명 | 원본 파일)를 항목으로. 용어 이름의 링크는 원본 자료로 간다.
function glossaryItems() {
  return tableRows(world.readme.glossary)
    .slice(2)
    .filter((c) => c.length >= 2)
    .map(([term, desc, src]) => ({ title: term, markdown: desc, target: (/\]\(([^)]+)\)/.exec(src || '') || [])[1] }))
}

// 항목 하나: 작은 제목 + 그 아래 내용
function sectionItems(key) {
  return (world[key] || []).map((s) => ({
    title: s.title,
    markdown: s.markdown,
    subs: [...s.markdown.matchAll(/^###\s+(.+)$/gm)].map((m) => m[1].trim()),
  }))
}

const plain = (md) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

export default function AboutPage() {
  const { doc } = useParams()
  const tab = TABS.find((t) => t.id === doc) || TABS[0]
  if (doc && !TABS.some((t) => t.id === doc)) console.warn(`[AboutPage] 없는 탭이에요: ${doc}`)
  // 찾기 글자는 탭과 함께 기억해서, 탭을 바꾸면 저절로 비게 한다.
  const [search, setSearch] = useState({ tab: tab.id, text: '' })
  const query = search.tab === tab.id ? search.text.trim() : ''

  const groups = useMemo(() => {
    const all = [
      { tab: TABS[0], items: sectionItems('races') },
      { tab: TABS[1], items: sectionItems('abilities') },
      { tab: TABS[2], items: glossaryItems() },
    ]
    if (!query) return all.filter((g) => g.tab === tab)
    const q = query.toLowerCase()
    return all
      .map((g) => ({ ...g, items: g.items.filter((it) => `${it.title}\n${plain(it.markdown)}`.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length)
  }, [query, tab])

  const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <section className="page">
      <h1 className="page-title">자료</h1>
      <div className="char-tabs" role="tablist" aria-label="자료 나누어 보기">
        {TABS.map((t) => (
          <Link key={t.id} to={`/about/${t.id}`} role="tab" aria-selected={t === tab} className={t === tab ? 'char-tab active' : 'char-tab'} replace>
            {t.label}
          </Link>
        ))}
      </div>
      <input
        className="list-search wiki-search"
        type="search"
        value={search.tab === tab.id ? search.text : ''}
        onChange={(e) => setSearch({ tab: tab.id, text: e.target.value })}
        placeholder="종족·능력·용어 찾기"
        aria-label="종족·능력·용어 찾기"
      />

        <div className="wiki">
          <nav className="wiki-toc" aria-label="목차">
            {groups.map((g) => (
              <div key={g.tab.id}>
                {query && <p className="wiki-toc-group">{g.tab.label}</p>}
                <ul>
                  {g.items.map((it) => (
                    <li key={it.title}>
                      <button type="button" onClick={() => goTo(sectionId(it.title))}>{it.title}</button>
                      {!query && it.subs?.length > 0 && (
                        <ul>
                          {it.subs.map((sub) => (
                            <li key={sub}>
                              <button type="button" onClick={() => goTo(sectionId(sub))}>{sub}</button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="wiki-body">
            {groups.length === 0 && <p className="muted">'{query}'가 들어간 자료가 없습니다.</p>}
            {groups.map((g) => (
              <div key={g.tab.id} className="wiki-group">
                {query && <p className="wiki-group-label">{g.tab.label}</p>}
                {g.items.map((it) => (
                  <article key={it.title} className="wiki-item" id={sectionId(it.title)}>
                    <h2 className="wiki-item-title">
                      {it.target ? (
                        <Markdown sourceFile="README.md" className="inline" highlight={query}>{`[${it.title}](${it.target})`}</Markdown>
                      ) : query ? (
                        <Markdown sourceFile={g.tab.file} className="inline" highlight={query}>{it.title}</Markdown>
                      ) : (
                        it.title
                      )}
                    </h2>
                    <Markdown sourceFile={g.tab.file} highlight={query}>{it.markdown}</Markdown>
                  </article>
                ))}
              </div>
            ))}
          </div>
        </div>
    </section>
  )
}
