import {applySecurityHeaders,getRequestBody,methodNotAllowed,requireAuthenticatedUser} from './_security.js';
import {takeSearchSlot} from './_search-store.js';
import {EVENT_CATEGORIES,EVENT_TEMPLATES} from './_event-studio.js';
export default async function handler(req,res){
 applySecurityHeaders(res);if(req.method!=='POST')return methodNotAllowed(res,'POST');
 const {user}=await requireAuthenticatedUser(req,res);if(!user)return;
 if(!await takeSearchSlot(req,res,'event-design-ai',12))return;
 const body=getRequestBody(req),category=EVENT_CATEGORIES.includes(body.category)?body.category:'special_event',style=EVENT_TEMPLATES.includes(body.style)?body.style:'elegant';
 const fallback={generated:false,provider:'templates',message:'Curated template alternatives. AI design suggestions are currently unavailable.',designs:[{template:style},{template:'minimal'},{template:'floral'}]};
 if(process.env.GEMINI_FREE_TIER_CONFIRMED!=='true'||!process.env.GEMINI_API_KEY)return res.status(200).json(fallback);
 try{
  // Only public category/style enums are transmitted. Never event copy, dates, guests, budgets, or files.
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{method:'POST',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:`Suggest three distinct tasteful invitation design palettes for a generic event category and requested style. Return JSON only: {"designs":[{"template":"ID","accent":"#RRGGBB","paper":"#RRGGBB","ink":"#RRGGBB","layout":"center|left|split"}]}. Allowed template IDs: ${EVENT_TEMPLATES.join(', ')}. Keep text/background contrast readable. No event facts, people, prices or images.`}]},contents:[{role:'user',parts:[{text:JSON.stringify({category,style})}]}],generationConfig:{maxOutputTokens:800,responseMimeType:'application/json',temperature:.7}})});
  if(!r.ok)return res.status(200).json(fallback);
  const d=await r.json(),text=d.candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text||'').join(''),parsed=JSON.parse(text);
  const designs=(parsed.designs||[]).slice(0,3).filter(x=>EVENT_TEMPLATES.includes(x.template)).map(x=>({template:x.template,accent:/^#[0-9a-f]{6}$/i.test(x.accent)?x.accent:'#b65335',paper:/^#[0-9a-f]{6}$/i.test(x.paper)?x.paper:'#faf6f1',ink:/^#[0-9a-f]{6}$/i.test(x.ink)?x.ink:'#1e3045',layout:['center','left','split'].includes(x.layout)?x.layout:'center'}));
  if(designs.length!==3)return res.status(200).json(fallback);
  return res.status(200).json({generated:true,provider:'gemini',message:'AI palette suggestions. Private event details stayed in Travel-Drip.',designs});
 }catch{return res.status(200).json(fallback);}
}
