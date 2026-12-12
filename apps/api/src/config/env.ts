import "dotenv/config";
import { z } from "zod";
const schema=z.object({
 NODE_ENV:z.enum(["development","test","production"]).default("development"),
 PORT:z.coerce.number().int().positive().default(5000),
 FRONTEND_URL:z.string().url().default("http://localhost:5173"),
 SUPABASE_URL:z.string().url(),
 SUPABASE_ANON_KEY:z.string().min(10),
 SUPABASE_SERVICE_ROLE_KEY:z.string().optional().default(""),
 TZ:z.string().default("Asia/Kolkata")
});
const parsed=schema.safeParse(process.env);
if(!parsed.success){console.error(parsed.error.flatten().fieldErrors);throw new Error("Invalid .env configuration");}
export const env=parsed.data;
