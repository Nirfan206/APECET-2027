import { useEffect, useState } from "react";
import { ClipboardCheck, FileCheck2 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../state/AuthContext";
type Test={id:number;test_date:string;label:string;kind:string;paper_code:string|null;is_synthetic:boolean;total_qs:number|null;duration_min:number|null};
export default function Tests(){const {demoMode}=useAuth();const [tests,setTests]=useState<Test[]>([]);const [error,setError]=useState("");
useEffect(()=>{if(demoMode)return;api<Test[]>("/reference/tests").then(setTests).catch(e=>setError(e.message));},[demoMode]);
return <div className="page-stack"><section className="page-title-row"><div><span className="eyebrow">ASSESSMENT CENTRE</span><h1>Tests & mock exams</h1><p className="muted">Review the planned assessments and record your results.</p></div><div className="date-chip"><ClipboardCheck size={17}/>Practice tracker</div></section>
{demoMode&&<div className="info-banner">Assessment dates shown here will come from your verified PDF seed data.</div>}{error&&<div className="error-banner">{error}</div>}
<div className="panel"><div className="panel-heading"><div><span className="eyebrow">ASSESSMENT PLAN</span><h2>Scheduled tests</h2></div></div>
<div className="test-list">{tests.map(t=><div className="test-row" key={t.id}><div className="test-icon"><FileCheck2/></div><div className="test-name"><strong>{t.label}</strong><small>{t.kind.replaceAll("_"," ")}{t.paper_code?` · ${t.paper_code}`:""}{t.is_synthetic?" · Synthetic placeholder":""}</small></div><div className="test-meta"><strong>{t.total_qs??"—"} Qs</strong><small>{t.duration_min?`${t.duration_min} min`:"Duration not set"}</small></div><time>{new Date(t.test_date+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})}</time></div>)}{!tests.length&&<div className="empty-state">No assessment schedule loaded yet.</div>}</div></div>
</div>;}
