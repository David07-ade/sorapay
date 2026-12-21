import Link from "next/link";
import { SiteShell } from "@/components/shell.tsx";
export default function NotFound() {
  return <SiteShell><div className="page"><h1>There&rsquo;s nothing here.</h1><p className="lead">The link may be old or mistyped.</p><p className="row"><Link className="go" href="/">Go to the home page</Link><Link className="plain" href="/app">Open the app</Link></p></div></SiteShell>;
}
