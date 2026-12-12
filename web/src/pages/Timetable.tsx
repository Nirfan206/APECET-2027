import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../state/AuthContext";
type Day={plan_date:string;day_type:string;eng_target:number|null;math_target:number|null;sci_target:number|null;target_text:string|null;recall_note:string|null};
type Block={id:number;slot:string;start_time:string|null;end_time:string|null;title:string;detail:string|null};
const demoDays:Day[]=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i);return {plan_date:d.toISOString().slice(0,10),day_type:["H","M","P","T","R","L","D"][i],eng_target:20,math_target:10,sci_target:10,target_text:"Sample target — replace with verified PDF seed data.",recall_note:null};});
export default function Timetable(){
 const {demoMode}=useAuth();const [days,setDays]=useState<Day[]>(demoDays);const [selected,setSelected]=useState(demoDays[0]!.plan_date);const [blocks,setBlocks]=useState<Block[]>([]);
 useEffect(()=>{if(demoMode)return;api<Day[]>("/reference/days").then(d=>{setDays(d);if(d[0])setSelected(d[0].plan_date);}).catch(console.error);},[demoMode]);
 useEffect(()=>{if(demoMode){setBlocks([{id:1,slot:"ENG",start_time:"07:00",end_time:"09:00",title:"Engineering practice",detail:"Demo content only."},{id:2,slot:"MATH",start_time:"10:00",end_time:"11:30",title:"Mathematics",detail:"Demo content only."}]);return;}api<Block[]>(`/reference/days/${selected}/blocks`).then(setBlocks).catch(console.error);},[selected,demoMode]);
 const active=days.find(d=>d.plan_date===selected);
 const index=days.findIndex(d=>d.plan_date===selected);
 return <div className="page-stack"><section className="page-title-row"><div><span className="eyebrow">DAILY EXECUTION</span><h1>Study timetable</h1><p className="muted">Your planned sessions, organized by date.</p></div><div className="date-chip"><CalendarDays size={17}/>{days.length} plan days</div></section>
 {demoMode&&<div className="info-banner">Sample timetable preview. The real 110-day plan appears after the verified seed data is imported.</div>}
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">SELECT A DATE</span><h2>Plan calendar</h2></div><div className="stepper"><button className="icon-button" disabled={index<=0} onClick={()=>setSelected(days[index-1]!.plan_date)}><ChevronLeft/></button><button className="icon-button" disabled={index<0||index>=days.length-1} onClick={()=>setSelected(days[index+1]!.plan_date)}><ChevronRight/></button></div></div>
 <div className="date-strip">{days.slice(Math.max(0,index-3),Math.min(days.length,index+4)).map(d=><button key={d.plan_date} onClick={()=>setSelected(d.plan_date)} className={`date-tile ${d.plan_date===selected?"selected":""}`}><small>{new Date(d.plan_date+"T00:00:00").toLocaleDateString("en-IN",{weekday:"short"})}</small><strong>{new Date(d.plan_date+"T00:00:00").getDate()}</strong><span>{d.day_type}</span></button>)}</div>
 </div>
 {active&&<div className="summary-grid"><div className="mini-stat"><small>ENGINEERING TARGET</small><strong>{active.eng_target??"—"}</strong></div><div className="mini-stat"><small>MATHS TARGET</small><strong>{active.math_target??"—"}</strong></div><div className="mini-stat"><small>SCIENCE TARGET</small><strong>{active.sci_target??"—"}</strong></div><div className="mini-stat"><small>DAY TYPE</small><strong>{active.day_type}</strong></div></div>}
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">{selected}</span><h2>Sessions for this day</h2></div></div>
 <div className="timeline">{blocks.map(b=><div className="timeline-row" key={b.id}><div className="timeline-time"><Clock3 size={14}/>{b.start_time?.slice(0,5)??"—"}<small>{b.end_time?.slice(0,5)??""}</small></div><div className={`timeline-bar bar-${b.slot.toLowerCase()}`}/><div className="timeline-content"><strong>{b.title}</strong><small>{b.slot} {b.detail?`· ${b.detail}`:""}</small></div></div>)}{!blocks.length&&<div className="empty-state">No sessions have been seeded for this date.</div>}</div>
 {active?.target_text&&<div className="source-note"><strong>Plan note</strong><p>{active.target_text}</p></div>}
 </div></div>;
}
