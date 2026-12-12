import type {Request,Response,NextFunction} from "express";
import type {ZodType} from "zod";
export const validateBody=(schema:ZodType)=>(req:Request,res:Response,next:NextFunction)=>{
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:{code:"VALIDATION_ERROR",details:parsed.error.flatten()}});
 req.body=parsed.data;next();
};
