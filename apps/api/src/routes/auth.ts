import {Router} from "express";import {z} from "zod";
import {publicClient} from "../lib/supabase.js";import {requireAuth} from "../middleware/auth.js";import {validateBody} from "../middleware/validate.js";
const r=Router();
r.post("/signup",validateBody(z.object({email:z.string().email(),password:z.string().min(8),displayName:z.string().max(80).optional()})),async(req,res,next)=>{
 try{const b=req.body as {email:string;password:string;displayName?:string};
 const {data,error}=await publicClient().auth.signUp({email:b.email,password:b.password,options:{data:{display_name:b.displayName??""}}});
 if(error)return res.status(400).json({error:{code:"SIGNUP_FAILED",message:error.message}});
 res.status(201).json({data:{user:data.user,session:data.session,confirmationRequired:!data.session}});
 }catch(e){next(e);}
});
r.post("/login",validateBody(z.object({email:z.string().email(),password:z.string().min(1)})),async(req,res,next)=>{
 try{const b=req.body as {email:string;password:string};const {data,error}=await publicClient().auth.signInWithPassword(b);
 if(error)return res.status(401).json({error:{code:"LOGIN_FAILED",message:error.message}});
 res.json({data});
 }catch(e){next(e);}
});
r.get("/me",requireAuth,(req,res)=>res.json({data:{user:req.user}}));
r.post("/logout",requireAuth,async(req,res,next)=>{try{const {error}=await req.supabase!.auth.signOut();if(error)return res.status(400).json({error:{message:error.message}});res.json({data:{loggedOut:true}});}catch(e){next(e);}});
export default r;
