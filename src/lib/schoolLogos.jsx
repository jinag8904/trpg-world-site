// 유파·하위 유파 심볼 (12-20). 그림은 public/school-logos/, 이름 → 파일 표는 settings.json의 schoolLogos.
// 이름이 조금 달라도 찾는다: 띄어쓰기 무시, 괄호 설명 무시, 한쪽이 다른 쪽을 품으면 가장 짧은 것('하스바' → 하스바 닌군, '학생회' → 오토기 학원 학생회).
import settings from '../data/settings.json'

const table = settings.schoolLogos || {}
const norm = (s) => String(s || '').replace(/\(.*?\)/g, '').replace(/\s+/g, '').trim()
const entries = Object.entries(table).map(([name, file]) => [norm(name), file])

export function schoolLogoUrl(name) {
  const n = norm(name)
  if (!n) return null
  const hit = entries.find(([k]) => k === n) || entries.filter(([k]) => k.includes(n) || n.includes(k)).sort((a, b) => a[0].length - b[0].length)[0]
  return hit ? `${import.meta.env.BASE_URL}school-logos/${encodeURIComponent(hit[1])}` : null
}

// 심볼은 검은 그림이라 CSS mask로 쓰고 색은 currentColor로 칠한다.
export function SchoolLogo({ name, className = '' }) {
  const url = schoolLogoUrl(name)
  if (!url) return null
  return <span className={`school-logo ${className}`.trim()} style={{ '--logo': `url("${url}")` }} aria-hidden="true" />
}
