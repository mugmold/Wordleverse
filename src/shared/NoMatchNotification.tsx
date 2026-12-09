export function NoMatchNotification({ detail }: { detail: string }) {
  return (
    <div className="solve-notification" aria-hidden="true">
      <strong>NOT POSSIBLE</strong>
      <span>{detail}</span>
    </div>
  )
}
