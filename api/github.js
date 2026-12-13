import { verifyGitHubRepo } from '../src/github.js';
export default async (req,res)=>{
  if(req.method!=='POST') return res.status(405).json({error:'POST only'});
  try{return res.status(200).json(await verifyGitHubRepo(String(req.body?.repo||'').slice(0,200)));}
  catch(e){return res.status(400).json({error:String(e.message||e)});}
};
