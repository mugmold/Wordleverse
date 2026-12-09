export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <a className="home-link" href={import.meta.env.BASE_URL}>
          <span className="arrow-icon arrow-icon-back" aria-hidden="true" />
          Back to home
        </a>
        <a className="site-title" href={import.meta.env.BASE_URL}>Wordleverse</a>
      </div>
    </header>
  )
}
