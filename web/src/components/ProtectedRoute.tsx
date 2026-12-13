import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../state/AuthContext";
export default function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-center">Loading your preparation space…</div>;
  return user ? <Outlet /> : <Navigate to="/welcome" replace />;
}
