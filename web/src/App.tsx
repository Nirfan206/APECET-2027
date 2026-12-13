import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";

const Landing = lazy(() => import("./pages/Landing"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword").then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import("./pages/ForgotPassword").then((m) => ({ default: m.ResetPassword })));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Timetable = lazy(() => import("./pages/Timetable"));
const Syllabus = lazy(() => import("./pages/Syllabus"));
const Study = lazy(() => import("./pages/Study"));
const Practice = lazy(() => import("./pages/Practice"));
const Revision = lazy(() => import("./pages/Revision"));
const Tests = lazy(() => import("./pages/Tests"));
const Notes = lazy(() => import("./pages/Notes"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Alarms = lazy(() => import("./pages/Alarms"));
const Settings = lazy(() => import("./pages/Settings"));

function PageLoader() {
  return <div className="page-loading"><span className="loading-spinner" />Preparing your workspace…</div>;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/welcome" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="timetable" element={<Timetable />} />
            <Route path="syllabus" element={<Syllabus />} />
            <Route path="study" element={<Study />} />
            <Route path="practice" element={<Practice />} />
            <Route path="revision" element={<Revision />} />
            <Route path="tests" element={<Tests />} />
            <Route path="notes" element={<Notes />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="alarms" element={<Alarms />} />
            <Route path="settings" element={<Settings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
