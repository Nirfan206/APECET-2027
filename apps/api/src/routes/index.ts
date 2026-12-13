import {Router} from "express";import rateLimit from "express-rate-limit";
import auth from "./auth.js";import reference from "./reference.js";import student from "./student.js";import timer from "./timer.js";import activity from "./activity.js";import tests from "./tests.js";import personal from "./personal.js";import analytics from "./analytics.js";
const r=Router();
const authLimiter=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false,message:{error:{code:"RATE_LIMITED",message:"Too many attempts. Please try again later."}}});
r.use("/auth",authLimiter,auth);r.use("/reference",reference);r.use("/student",analytics);r.use("/student",student);
r.use("/activity",timer);r.use("/activity",tests);r.use("/activity",activity);r.use("/personal",personal);
export default r;
