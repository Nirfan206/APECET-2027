import { useEffect, useState } from "react";
import { ArrowUpRight, BookOpen, CalendarCheck, CheckCircle2, Clock3, Flame, Target, Timer } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../state/AuthContext";

type Overview = { todayEntries: Array<{id:string;title:string;start_time:string|null;status:string;slot:string}>; topicProgress:Array<{status:string;first_pass_done:boolean}>; upcomingTests:Array<{id:number;label:string;test_date:string;kind:string}>; streak:{current_streak:number;best_streak:number}|null };
const demo:Overview={todayEntries:[{id:"1",title:"Engineering subject practice",start_time:"07:00",status:"scheduled",slot:"ENG"},{id:"2",title:"Mathematics problem solving",start_time:"10:00",status:"scheduled",slot:"MATH"},{id:"3",title:"Physics revision",start_time:"16:00",status:"scheduled",slot:"SCI"}],topicProgress:[{status:"completed",first_pass_done:true},{status:"in_progress",first_pass_done:false},{status:"not_started",first_pass_done:false}],upcomingTests:[{id:1,label:"Diagnostic assessment",test_date:"2026-12-14",kind:"diagnostic"},{id:2,label:"PYQ practice",test_date:"2026-12-19",kind:"pyq_practice"}],streak:{current_streak:0,best_streak:0}};
function prettyTime(t:string|null){return t?t.slice(0,5):"Time not set";}
export default function Dashboard(){
 const {demoMode}=useAuth();const [data,setData]=useState<Overview|null>(demoMode?demo:null);const [error,setError]=useState("");
 useEffect(()=>{if(demoMode)return;api<Overview>("/dashboard/overview").then(setData).catch(e=>setError(e.message));},[demoMode]);
 const total=data?.topicProgress.length??0;const completed=data?.topicProgress.filter(x=>x.status==="completed").length??0;
 return <div className="page-stack">
  <section className="welcome-row"><div><span className="eyebrow">YOUR DAILY COMMAND CENTRE</span><h1>Good to see you.</h1><p className="muted">Small, consistent sessions make a big difference. Focus on today's plan.</p></div><div className="date-chip"><CalendarCheck size={17}/>{new Date().toLocaleDateString("en-IN",{weekday:"short",day:"2-digit",month:"short",year:"numeric"})}</div></section>
  {error&&<div className="error-banner">{error}</div>}
  {demoMode&&<div className="info-banner">You are viewing sample interface data. Connect Supabase and import your verified study plan to see your actual schedule.</div>}
  <section className="stat-grid">
   <Stat icon={<Target/>} label="Topics completed" value={`${completed}/${total}`} note="Syllabus progress"/>
   <Stat icon={<Flame/>} label="Current streak" value={`${data?.streak?.current_streak??0} days`} note="Keep showing up"/>
   <Stat icon={<Clock3/>} label="Today's sessions" value={`${data?.todayEntries.length??0}`} note="Planned study blocks"/>
   <Stat icon={<CheckCircle2/>} label="Best streak" value={`${data?.streak?.best_streak??0} days`} note="Personal best"/>
  </section>
  <section className="content-grid">
   <div className="panel">
    <div className="panel-heading"><div><span className="eyebrow">TODAY</span><h2>Your study plan</h2></div><Link to="/timetable" className="text-link">Full timetable <ArrowUpRight size={15}/></Link></div>
    <div className="schedule-list">{(data?.todayEntries??[]).map((item,i)=><div className="schedule-item" key={item.id}><div className="schedule-time">{prettyTime(item.start_time)}</div><div className={`schedule-dot dot-${i%3}`}/><div className="schedule-detail"><strong>{item.title}</strong><small>{item.slot} · {item.status.replace("_"," ")}</small></div><span className="status-pill">{item.status}</span></div>)}
    {!data?.todayEntries.length&&<div className="empty-state">No timetable blocks found for today.</div>}</div>
   </div>
   <div className="panel focus-panel"><div className="focus-icon"><Timer size={23}/></div><span className="eyebrow">FOCUS MODE</span><h2>One session at a time.</h2><p className="muted">Start a focused study block and record your actual study time.</p><Link className="primary-button" to="/timetable">Open timetable <ArrowUpRight size={16}/></Link></div>
  </section>
  <section className="panel"><div className="panel-heading"><div><span className="eyebrow">UP NEXT</span><h2>Upcoming tests</h2></div><Link to="/tests" className="text-link">View all <ArrowUpRight size={15}/></Link></div>
   <div className="test-list">{(data?.upcomingTests??[]).map(t=><div className="test-row" key={t.id}><div className="test-icon"><BookOpen size={18}/></div><div className="test-name"><strong>{t.label}</strong><small>{t.kind.replace("_"," ")}</small></div><time>{new Date(t.test_date+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short"})}</time></div>)}
   {!data?.upcomingTests.length&&<div className="empty-state">No upcoming tests available.</div>}</div>
  </section>
 </div>;
}
function Stat({icon,label,value,note}:{icon:React.ReactNode;label:string;value:string;note:string}){return <div className="stat-card"><div className="stat-icon">{icon}</div><span>{label}</span><strong>{value}</strong><small>{note}</small></div>}
