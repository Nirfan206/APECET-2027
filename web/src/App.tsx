import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Timetable from "./pages/Timetable";
import Syllabus from "./pages/Syllabus";
import Tests from "./pages/Tests";
import Notes from "./pages/Notes";

export default function App(){
 return <Routes>
  <Route path="/login" element={<Login/>}/>
  <Route element={<ProtectedRoute/>}><Route element={<Layout/>}>
   <Route index element={<Dashboard/>}/>
   <Route path="timetable" element={<Timetable/>}/>
   <Route path="syllabus" element={<Syllabus/>}/>
   <Route path="tests" element={<Tests/>}/>
   <Route path="notes" element={<Notes/>}/>
  </Route></Route>
  <Route path="*" element={<Navigate to="/" replace/>}/>
 </Routes>;
}
