/* Re-mounted on every navigation: a quiet fade between routes. */
export default function Template({children}:{children:React.ReactNode}) {
  return <div className="page-enter">{children}</div>
}
