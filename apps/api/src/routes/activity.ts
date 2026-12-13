import {sendDbError,HttpError,notFound,unwrap,wrap,pageParams,pageMeta} from "../lib/http.js";
import {Router} from "express";import {z} from "zod";import {requireAuth} from "../middleware/auth.js";import {validateBody} from "../middleware/validate.js";
const r=Router();r.use(requireAuth);
r.get("/study-sessions",async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("study_sessions").select("*").eq("user_id",req.user!.id).order("started_at",{ascending:false}).limit(100);if(error)return sendDbError(res,error);res.json({data});}catch(e){next(e);}});
r.post("/study-sessions",validateBody(z.object({planned_seconds:z.number().int().min(60).max(86400),entry_id:z.string().uuid().nullable().optional(),subject_id:z.number().int().nullable().optional(),topic_id:z.number().int().nullable().optional()})),async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("study_sessions").insert({...req.body,user_id:req.user!.id}).select("*").single();if(error)return sendDbError(res,error);res.status(201).json({data});}catch(e){next(e);}});
r.get("/test-results",async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("test_results").select("*,test_section_results(*)").eq("user_id",req.user!.id).order("taken_at",{ascending:false});if(error)return sendDbError(res,error);res.json({data});}catch(e){next(e);}});

const uuid=z.string().uuid();
r.get("/mcq-logs",async(req,res,next)=>{try{const p=pageParams(req.query,100);let q=req.supabase!.from("mcq_logs").select("*,syllabus_topics(id,name,code,subject_id)",{count:"exact"}).eq("user_id",req.user!.id).order("log_date",{ascending:false}).order("id");
 if(typeof req.query.topic_id==="string")q=q.eq("topic_id",Number(req.query.topic_id));if(typeof req.query.from==="string")q=q.gte("log_date",req.query.from);if(typeof req.query.to==="string")q=q.lte("log_date",req.query.to);
 const {data,error,count}=await q.range(p.from,p.to);if(error)return sendDbError(res,error);res.json({data,meta:pageMeta(p,count)});}catch(e){next(e);}});
const mcqBody=z.object({session_id:uuid.nullable().optional(),topic_id:z.number().int().positive().nullable().optional(),log_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),planned:z.number().int().min(0).max(1000).optional(),attempted:z.number().int().min(0).max(1000),correct:z.number().int().min(0).max(1000),incorrect:z.number().int().min(0).max(1000),skipped:z.number().int().min(0).max(1000),seconds_spent:z.number().int().min(0).max(86400).nullable().optional()}).strict()
 .refine(b=>b.correct+b.incorrect<=b.attempted,{message:"Correct plus incorrect answers cannot exceed attempted questions.",path:["attempted"]});
r.post("/mcq-logs",validateBody(mcqBody),wrap(async(req,res)=>{const db=req.supabase!,userId=req.user!.id;const b=req.body as z.infer<typeof mcqBody>;
 if(b.session_id){const s=await unwrap(db.from("study_sessions").select("id").eq("id",b.session_id).eq("user_id",userId).maybeSingle());if(!s)throw new HttpError(422,"INVALID_SESSION","That study session does not belong to you.");}
 if(b.topic_id){const t=await unwrap(db.from("syllabus_topics").select("id").eq("id",b.topic_id).maybeSingle());if(!t)throw new HttpError(422,"INVALID_TOPIC","Unknown topic.");}
 res.status(201).json({data:await unwrap(db.from("mcq_logs").insert({...b,user_id:userId}).select("*").single())});}));
r.delete("/mcq-logs/:id",wrap(async(req,res)=>{const id=String(req.params.id);if(!uuid.safeParse(id).success)throw new HttpError(400,"VALIDATION_ERROR","Invalid id.");
 const gone=await unwrap(req.supabase!.from("mcq_logs").delete().eq("id",id).eq("user_id",req.user!.id).select("id"));if(!gone?.length)throw notFound("MCQ log");res.status(204).end();}));
export default r;
