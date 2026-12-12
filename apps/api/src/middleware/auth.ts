import type {Request,Response,NextFunction} from "express";
import {userClient} from "../lib/supabase.js";
export async function requireAuth(req:Request,res:Response,next:NextFunction){
 try{
  const h=req.headers.authorization;
  if(!h?.startsWith("Bearer ")) return res.status(401).json({error:{code:"UNAUTHORIZED",message:"Bearer token required"}});
  const token=h.slice(7).trim(); const db=userClient(token);
  const {data,error}=await db.auth.getUser(token);
  if(error||!data.user) return res.status(401).json({error:{code:"INVALID_TOKEN",message:"Session invalid or expired"}});
  req.user=data.user;req.supabase=db;next();
 }catch(e){next(e);}
}
