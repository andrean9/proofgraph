import { audit } from '../src/engine.js';
export default async (req,res)=>{
  if(req.method!=='POST') return res.status(405).json({error:'POST only'});
  try{
    const {claim,evidence='',extraBrief=''}=req.body||{};
    if(!claim||String(claim).length<8) return res.status(400).json({error:'claim required'});
    const result=audit({claim:String(claim).slice(0,2000),evidenceLines:String(evidence).split('\n'),extraBrief:String(extraBrief).slice(0,500)});
    if(req.query?.format==='md'){res.setHeader('content-type','text/markdown');res.setHeader('content-disposition','attachment; filename="proofgraph-report.md"');return res.status(200).send(result.reportMarkdown);}
    return res.status(200).json(result);
  }catch(e){return res.status(400).json({error:String(e.message||e)});}
};
