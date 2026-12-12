import {Router} from "express";
import auth from "./auth.js";import reference from "./reference.js";import student from "./student.js";import activity from "./activity.js";import personal from "./personal.js";
const r=Router();r.use("/auth",auth);r.use("/reference",reference);r.use("/student",student);r.use("/activity",activity);r.use("/personal",personal);export default r;
