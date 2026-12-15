function kvBucket(env){return {async get(key){const text=await env.EVENTS.get(key);return text===null?null:{json:async()=>JSON.parse(text),text:async()=>text}},put:(key,value)=>env.EVENTS.put(key,value)}}
const headers={'content-type':'application/json;charset=utf-8','access-control-allow-origin':'*','cache-control':'public,max-age=300'};
export default {
 async scheduled(controller,env,ctx){
  // Two UTC times cover daylight-saving changes; only 07:00 Amsterdam runs.
  const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Amsterdam',hour:'2-digit',hourCycle:'h23'}).format(new Date(controller.scheduledTime));
  if(hour!=='07')return;
  const bucket=kvBucket(env);const o=await bucket.get('events.json');await refreshAll(bucket,o?await o.json():{events:[]});
 },
 async fetch(request,env){
  if(new URL(request.url).pathname!=='/events')return new Response('Utrecht event updater. Open /events for the JSON feed.');
  try{const bucket=kvBucket(env);let o=await bucket.get('events.json');if(!o||!(await o.json()).sources?.some(s=>s.id==='utrecht-natuurlijk')){const d=await refreshAll(bucket,o?await o.json():{events:[]});return new Response(JSON.stringify(d),{headers})}return new Response(await o.text(),{headers})}
  catch{return Response.json({error:'Event sources unavailable; retry later.'},{status:503,headers})}
 }
};
