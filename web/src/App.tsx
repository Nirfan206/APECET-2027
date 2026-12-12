import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Timetable = lazy(() => import("./pages/Timetable"));
const Syllabus = lazy(() => import("./pages/Syllabus"));
const Tests = lazy(() => import("./pages/Tests"));
const Notes = lazy(() => import("./pages/Notes"));

function PageLoader() {
  return <div className="page-loading"><span className="loading-spinner" />Preparing your workspace…</div>;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="timetable" element={<Timetable />} />
            <Route path="syllabus" element={<Syllabus />} />
            <Route path="tests" element={<Tests />} />
            <Route path="notes" element={<Notes />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
