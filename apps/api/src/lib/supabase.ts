import {createClient} from "@supabase/supabase-js";
import {env} from "../config/env.js";
export const publicClient=()=>createClient(env.SUPABASE_URL,env.SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
export const userClient=(token:string)=>createClient(env.SUPABASE_URL,env.SUPABASE_ANON_KEY,{
 auth:{persistSession:false,autoRefreshToken:false},
 global:{headers:{Authorization:`Bearer ${token}`}}
});
