// 배경(장점·단점, 시노비가미): 인물 파일 '## 배경 이야기' 칸 맨 아래 '### 배경' 소제목 아래에 적는다 (2026-12-16).
//   ### 배경
//   - + 쌍둥이 (7): 정보원으로서의 모습과는 다른 전투 형태를 갖추고 있다.
//     - 자신이 습득할 수 있는 공격 인법이나 …   (효과. 여러 줄이면 하위 줄 여러 개)
//   - − 체념 (2): 마음이 얼어붙었다. …
// '+'는 장점, '−'(또는 '-')는 단점. 괄호 속 숫자는 공적점, ':' 뒤는 설명 한 줄. 셋 다 없어도 된다.
// 사이트에는 '장점·단점' 글자 없이 색으로만 나눈다.
export const BG_HEADING = '### 배경'
const ITEM = /^- ([+−-])\s+(.+?)(?:\s+\((\d{1,3})\))?(?::\s*(.*))?$/
const SUB = /^\s+- (.*)$/

// 칸 글을 { story, items }로 나눈다. story는 '### 배경' 앞의 배경 이야기 글.
export function splitBackgrounds(markdown) {
  const lines = (markdown || '').split('\n')
  const at = lines.findIndex((l) => l.trim() === BG_HEADING)
  if (at < 0) return { story: (markdown || '').trim(), items: [] }
  const items = []
  for (const line of lines.slice(at + 1)) {
    if (!line.trim()) continue
    const m = ITEM.exec(line)
    if (m) {
      items.push({ plus: m[1] === '+', name: m[2].trim(), points: m[3] || '', desc: (m[4] || '').trim(), effect: '' })
      continue
    }
    const s = SUB.exec(line)
    if (s && items.length) {
      const last = items[items.length - 1]
      last.effect = last.effect ? `${last.effect}\n${s[1]}` : s[1]
      continue
    }
    console.warn('[backgrounds] 배경 줄 모양을 알아보지 못해 건너뛰어요:', line)
  }
  return { story: lines.slice(0, at).join('\n').trim(), items }
}

// 다시 칸 글로 합친다. 이름이 빈 배경은 뺀다.
export function joinBackgrounds(story, items) {
  const kept = items.filter((b) => b.name.trim())
  if (kept.length === 0) return story
  const out = kept.map((b) => {
    const head = `- ${b.plus ? '+' : '−'} ${b.name.trim().replace(/[:()]/g, '')}${b.points ? ` (${b.points})` : ''}${b.desc.trim() ? `: ${b.desc.trim().replace(/\n+/g, ' ')}` : ''}`
    const subs = b.effect.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => `  - ${l}`)
    return [head, ...subs].join('\n')
  })
  return `${story.trim()}\n\n${BG_HEADING}\n${out.join('\n')}`.trim()
}
