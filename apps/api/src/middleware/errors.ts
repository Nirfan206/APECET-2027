import type {Request,Response,NextFunction} from "express";
export const notFound=(_req:Request,res:Response)=>res.status(404).json({error:{code:"NOT_FOUND"}});
export const errorHandler=(e:unknown,_req:Request,res:Response,_next:NextFunction)=>{
 console.error(e);res.status(500).json({error:{code:"INTERNAL_ERROR",message:e instanceof Error?e.message:"Unexpected error"}});
};
