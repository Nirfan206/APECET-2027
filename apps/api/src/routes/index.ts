import {Router} from "express";
import auth from "./auth.js";import reference from "./reference.js";import student from "./student.js";import activity from "./activity.js";import personal from "./personal.js";import dashboard from "./dashboard.js";
const r=Router();r.use("/auth",auth);r.use("/reference",reference);r.use("/student",student);r.use("/activity",activity);r.use("/personal",personal);r.use("/dashboard",dashboard);export default r;
