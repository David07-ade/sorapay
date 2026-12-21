import Link from "next/link";
export default function NotFound() {
  return <div className="page"><h1>There&rsquo;s nothing here.</h1><p className="lead">The link may be old or mistyped.</p><Link className="button" href="/">Go to the live payday</Link></div>;
}
