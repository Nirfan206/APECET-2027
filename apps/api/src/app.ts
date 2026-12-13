import express from "express";import cors from "cors";import helmet from "helmet";import rateLimit from "express-rate-limit";
import {env} from "./config/env.js";import routes from "./routes/index.js";import {notFound,errorHandler} from "./middleware/errors.js";
export const app=express();app.disable("x-powered-by");app.set("trust proxy",1);app.use(helmet());app.use(cors({origin:env.FRONTEND_URL.split(",").map(x=>x.trim()),credentials:true}));app.use(express.json({limit:"1mb"}));app.use(rateLimit({windowMs:60000,limit:120,standardHeaders:true,legacyHeaders:false}));
app.get("/health",(_req,res)=>res.json({status:"ok",service:"ap-ecet-2027-api",time:new Date().toISOString()}));
app.use("/api/v1",routes);app.use(notFound);app.use(errorHandler);
