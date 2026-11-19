import { Navigate, useLocation } from "react-router-dom";

/** Redirect an old URL to its new path, keeping the query string (e.g. ?add=1). */
export default function RedirectKeepQuery({ to }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search || ""}`} replace />;
}
