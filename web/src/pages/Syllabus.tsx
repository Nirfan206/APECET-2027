import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Circle, CircleDashed } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../state/AuthContext";
type Topic={id:number;code:string;name:string;subject_id:number;questions:number;priority:string|null;subjects?:{name:string;code:string}};
type Progress={topic_id:number;status:string;first_pass_done:boolean;pyq_done:boolean;revision_done:boolean;weak:boolean};
const subjects=[{id:1,code:"ENG",name:"Engineering"},{id:2,code:"MATH",name:"Mathematics"},{id:3,code:"PHY",name:"Physics"},{id:4,code:"CHEM",name:"Chemistry"}];
export default function Syllabus(){
 const {demoMode}=useAuth();const [topics,setTopics]=useState<Topic[]>([]);const [progress,setProgress]=useState<Progress[]>([]);const [subject,setSubject]=useState(1);const [error,setError]=useState("");
 useEffect(()=>{if(demoMode)return;Promise.all([api<Topic[]>("/reference/topics"),api<Progress[]>("/student/topic-progress")]).then(([t,p])=>{setTopics(t);setProgress(p);}).catch(e=>setError(e.message));},[demoMode]);
 const filtered=topics.filter(t=>t.subject_id===subject);const done=filtered.filter(t=>progress.find(p=>p.topic_id===t.id)?.status==="completed").length;
 async function update(topicId:number,status:string){try{await api(`/student/topic-progress/${topicId}`,{method:"PATCH",body:JSON.stringify({status})});setProgress(p=>[...p.filter(x=>x.topic_id!==topicId),{topic_id:topicId,status,first_pass_done:status==="completed",pyq_done:false,revision_done:false,weak:false}]);}catch(e){setError(e instanceof Error?e.message:"Could not update progress");}}
 return <div className="page-stack"><section className="page-title-row"><div><span className="eyebrow">COVERAGE & REVISION</span><h1>Syllabus tracker</h1><p className="muted">Track topic completion and identify what needs another pass.</p></div><div className="date-chip"><BookOpen size={17}/>{topics.length} topics</div></section>
 {demoMode&&<div className="info-banner">Your syllabus list will populate from the reference tables after Stage 3 seed import.</div>}
 {error&&<div className="error-banner">{error}</div>}
 <div className="subject-tabs">{subjects.map(s=><button key={s.id} onClick={()=>setSubject(s.id)} className={subject===s.id?"active":""}>{s.name}</button>)}</div>
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">{subjects.find(s=>s.id===subject)?.code}</span><h2>{subjects.find(s=>s.id===subject)?.name}</h2></div><strong className="progress-count">{done}/{filtered.length} complete</strong></div>
 <div className="progress-track"><span style={{width:`${filtered.length?done/filtered.length*100:0}%`}}/></div>
 <div className="topic-list">{filtered.map(t=>{const p=progress.find(x=>x.topic_id===t.id);return <div className="topic-row" key={t.id}><div className="topic-status">{p?.status==="completed"?<CheckCircle2/>:p?.status==="in_progress"?<CircleDashed/>:<Circle/>}</div><div className="topic-main"><strong>{t.name}</strong><small>{t.code} · {t.questions} planned questions {t.priority?`· ${t.priority} priority`:""}</small></div><select value={p?.status??"not_started"} onChange={e=>update(t.id,e.target.value)}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></div>;})}
 {!filtered.length&&<div className="empty-state">No topic records loaded for this subject yet.</div>}</div></div>
 </div>;
}
