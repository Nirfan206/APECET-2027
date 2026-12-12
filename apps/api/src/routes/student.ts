import {Router} from "express";import {z} from "zod";
import {requireAuth} from "../middleware/auth.js";import {validateBody} from "../middleware/validate.js";
const r=Router();r.use(requireAuth);
r.post("/sync-plan",async(req,res,next)=>{try{
 const {data,error}=await req.supabase!.rpc("sync_my_plan");
 if(error)return res.status(400).json({error:{message:error.message}});
 res.json({data:{synced:data??0}});
}catch(e){next(e);}});

r.get("/profile",async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("profiles").select("*").eq("id",req.user!.id).maybeSingle();if(error)return res.status(400).json({error:{message:error.message}});res.json({data});}catch(e){next(e);}});
r.patch("/profile",validateBody(z.object({display_name:z.string().max(100).nullable().optional(),timezone:z.string().max(80).optional(),exam_date:z.string().date().nullable().optional()})),async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("profiles").update(req.body).eq("id",req.user!.id).select("*").single();if(error)return res.status(400).json({error:{message:error.message}});res.json({data});}catch(e){next(e);}});
r.get("/timetable-entries",async(req,res,next)=>{try{let q=req.supabase!.from("user_timetable_entries").select("*").eq("user_id",req.user!.id).order("entry_date").order("start_time");if(typeof req.query.from==="string")q=q.gte("entry_date",req.query.from);if(typeof req.query.to==="string")q=q.lte("entry_date",req.query.to);const {data,error}=await q;if(error)return res.status(400).json({error:{message:error.message}});res.json({data});}catch(e){next(e);}});
r.patch("/timetable-entries/:id",validateBody(z.object({entry_date:z.string().date().optional(),title:z.string().min(1).max(200).optional(),status:z.enum(["scheduled","in_progress","completed","missed","rescheduled"]).optional(),edited:z.boolean().optional()})),async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("user_timetable_entries").update({...req.body,updated_at:new Date().toISOString()}).eq("id",req.params.id).eq("user_id",req.user!.id).select("*").single();if(error)return res.status(400).json({error:{message:error.message}});res.json({data});}catch(e){next(e);}});
r.get("/topic-progress",async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("topic_progress").select("*,syllabus_topics(id,code,name,subject_id)").eq("user_id",req.user!.id);if(error)return res.status(400).json({error:{message:error.message}});res.json({data});}catch(e){next(e);}});
r.patch("/topic-progress/:topicId",validateBody(z.object({status:z.enum(["not_started","in_progress","completed"]).optional(),first_pass_done:z.boolean().optional(),pyq_done:z.boolean().optional(),revision_done:z.boolean().optional(),weak:z.boolean().optional(),notes:z.string().max(2000).nullable().optional()})),async(req,res,next)=>{try{const {data,error}=await req.supabase!.from("topic_progress").update(req.body).eq("user_id",req.user!.id).eq("topic_id",Number(req.params.topicId)).select("*").single();if(error)return res.status(400).json({error:{message:error.message}});res.json({data});}catch(e){next(e);}});
export default r;
