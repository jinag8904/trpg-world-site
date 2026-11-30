// 아직 열리지 않은 기능을 알리는 안내 상자.
export default function Notice({ title, children }) {
  return (
    <div className="notice" role="note">
      <strong className="notice-title">{title}</strong>
      <div className="notice-body">{children}</div>
    </div>
  )
}
