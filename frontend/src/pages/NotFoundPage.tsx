import { useEffect } from "react";
import { Link } from "react-router";

export function NotFoundPage() {
  useEffect(() => {
    document.title = "Not found • The Good Trip";
  }, []);
  return (
    <div className="panel">
      <h2>Page not found</h2>
      <p>There's nothing at this address.</p>
      <Link to="/">← All trips</Link>
    </div>
  );
}
