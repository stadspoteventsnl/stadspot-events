const SOURCE='the-list';
const dateRE=/^\d{4}-\d{2}-\d{2}$/;
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'});
const localDay=(now=new Date())=>dateFormat.format(now);
function safeUrl(s){try{let u=new URL(s);return u.protocol==='https:'?u.href:null}catch{return null}}
function normalize(e,now=new Date()){
 const start=(e.date||'').slice(0,10),end=(e.endDate||e.date||'').slice(0,10);
 if(!dateRE.test(start)||!dateRE.test(end)||end<start||end<localDay(now)||/cancel/i.test(e.status||'')||(e.country&&e.country!=='NL')||!e.slug||!e.name||!e.city)return null;
 const url=safeUrl(e.sourceUrl)||safeUrl(e.url);if(!url)return null;
 const genre=e.genre||'',text=e.name+' '+genre;
 const category=/licht|light/i.test(text)?'Light trails':/festival/i.test(e.eventType||'')?'Festivals':/markt|market/i.test(text)?'Markets':/museum|theater|kunst|culture/i.test(text)?'Culture':'Music';
 // Unknown admission and age eligibility deliberately stay unknown.
 return {id:SOURCE+':'+e.slug,source:SOURCE,title:String(e.name).slice(0,240),venue:[e.venue,e.city].filter(Boolean).join(', '),city:e.city,province:e.festival?.province||null,start,end,startDateTime:e.startDateTime||null,endDateTime:e.endDateTime||null,hours:String(e.time||'Check times with organiser').slice(0,250),category,family:null,free:null,price:'Check price with organiser',description:genre?'Listed genre: '+String(genre).slice(0,160):'View the source for programme and admission details.',url,listingUrl:safeUrl(e.url),checkedAt:e.checkedAt||null,fetchedAt:now.toISOString(),lat:null,lon:null};
}
async function collect(fetcher=fetch,now=new Date()){
 const from=localDay(now),to=localDay(new Date(now.getTime()+30*864e5));
 let next='https://thelistaccess.nl/api/events?limit=100&from='+from+'&to='+to,raw=[],pages=0;
 while(next){const u=new URL(next);if(u.origin!=='https://thelistaccess.nl'||u.pathname!=='/api/events')throw Error('Unexpected feed pagination URL');if(++pages>20)throw Error('Feed exceeds safe page limit; previous snapshot retained');const r=await fetcher(u.href,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Event feed returned HTTP '+r.status);const d=await r.json();if(!Array.isArray(d.events)||!('next' in d))throw Error('Unexpected feed schema');raw.push(...d.events);next=d.next;}
 const byId=new Map();for(const e of raw){const item=normalize(e,now);if(item&&item.start<=to)byId.set(item.id,item)}
 return {events:[...byId.values()],source:SOURCE,pages,from,to,fetchedAt:now.toISOString()};
}
function combine(previous,result,now=new Date()){
 const freshKeys=new Set(result.events.map(e=>(e.title+'|'+e.city+'|'+e.start).toLowerCase()));
 const keep=(previous?.events||[]).filter(e=>e.source!==SOURCE&&e.end>=localDay(now)&&!freshKeys.has((e.title+'|'+e.city+'|'+e.start).toLowerCase()));
 return {updatedAt:result.fetchedAt,events:[...keep,...result.events],sources:[{id:SOURCE,name:'The List Access',url:'https://thelistaccess.nl/events/data',status:'ok',fetchedAt:result.fetchedAt,count:result.events.length}],coverage:'30-day Netherlands feed; strongest coverage is music, nightlife and festivals. Curated local listings supplement it.'};
}
async function refresh(bucket,previous,fetcher=fetch,now=new Date()){
 try{const result=await collect(fetcher,now);const data=combine(previous,result,now);await bucket.put('events.json',JSON.stringify(data));await bucket.put('refresh-status.json',JSON.stringify({ok:true,at:now.toISOString(),count:result.events.length}));return data}
 catch(e){await bucket.put('refresh-status.json',JSON.stringify({ok:false,at:now.toISOString(),message:String(e.message).slice(0,200)}));throw e}
}
function decode(s=''){return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{const v=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return v<=0x10ffff?String.fromCodePoint(v):''}).replace(/&(amp|lt|gt|quot|apos);/g,(_,n)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[n]))}
function parseRSS(xml,now=new Date()){
 if(!/<rss[\s>]/.test(xml))throw Error('RSS schema changed');
 const items=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];const out=[];
 for(const [,body] of items){const get=tag=>decode((body.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>'))||[])[1]||'').trim();const start=get('agendadesk:eventDate'),title=get('title'),url=safeUrl(get('link'));if(!dateRE.test(start)||start<localDay(now)||!title||!url)continue;
 const address=get('agendadesk:locationAddress'),city=address.split(',')[0].trim();const genre=get('category');const price=get('agendadesk:price');const free=/^(gratis|free|€\s*0(?:[,.]00)?)$/i.test(price);const category=/jeugd|famil/i.test(genre)?'Family':/muziek/i.test(genre)?'Music':/markt/i.test(genre)?'Markets':/festival/i.test(genre)?'Festivals':/sport|natuur/i.test(genre)?'Active':'Culture';
 out.push({id:'agenda-desk:'+url.split('/').pop()+':'+start,source:'agenda-desk',title,city,venue:[get('agendadesk:locationName'),address].filter(Boolean).join(', '),start,end:start,hours:get('agendadesk:allDay')==='true'?'Check opening times':get('agendadesk:startTime')||'Check times with organiser',category,family:category==='Family'?true:null,free:price?free:null,price:price||'Check price with organiser',description:'Category: '+(genre||'Local event')+'. See source for programme details.',url,checkedAt:null,fetchedAt:now.toISOString(),lat:null,lon:null});}
 return out;
}
function parseRegion(html,now=new Date()){
 const blocks=[...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];if(!blocks.length)throw Error('Region structured data unavailable');const nodes=[];function walk(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(walk);return}if((Array.isArray(n['@type'])?n['@type']:[n['@type']]).some(t=>/Event$/.test(t||'')))nodes.push(n);else Object.values(n).forEach(walk)}for(const b of blocks){walk(JSON.parse(b[1]))}
 const today=localDay(now),limit=localDay(new Date(now.getTime()+30*864e5));const out=[];
 for(const e of nodes){if(/EventCancelled/.test(e.eventStatus||''))continue;const url=safeUrl(e.url||e.URL);if(!url||!e.name)continue;const loc=e.location||{},city=loc.address?.addressLocality||'';const schedules=Array.isArray(e.eventSchedule)&&e.eventSchedule.length?e.eventSchedule:[{startDate:e.startDate,endDate:e.endDate}];const seen=new Set();for(const t of schedules){const start=(t.startDate||'').slice(0,10),end=(t.endDate||t.startDate||'').slice(0,10);if(!dateRE.test(start)||!dateRE.test(end)||end<today||start>limit||seen.has(start))continue;seen.add(start);const prices=(Array.isArray(e.offers)?e.offers:e.offers?[e.offers]:[]).filter(o=>o.price!==undefined&&o.price!==null&&o.price!==''&&Number.isFinite(Number(o.price))).map(o=>Number(o.price));const free=e.isAccessibleForFree===true||(prices.length>0&&prices.every(p=>p===0));const text=e.name;const category=/markt|market/i.test(text)?'Markets':/licht|lumineu/i.test(text)?'Light trails':/concert|muziek|music/i.test(text)?'Music':/festival/i.test(text)?'Festivals':'Culture';const time=t.startDate?.slice(11,16);const endTime=t.endDate?.slice(11,16);out.push({id:'utrecht-region:'+new URL(url).pathname.split('/').slice(-2).join(':')+':'+start,source:'utrecht-region',title:e.name,city,venue:[loc.name,city].filter(Boolean).join(', '),start,end,hours:time?(time+(endTime?'–'+endTime:'')):'Check times with source',category,family:null,free:free?true:prices.length?false:null,price:free?'Free entry':prices.length?'Listed from €'+Math.min(...prices).toFixed(2):'Check price with organiser',description:'Listed by Visit Utrecht Region. Check the source for admission details and any date exceptions.',url,checkedAt:null,fetchedAt:now.toISOString(),lat:Number.isFinite(Number(loc.geo?.latitude))&&loc.geo?.latitude!=null?Number(loc.geo.latitude):null,lon:Number.isFinite(Number(loc.geo?.longitude))&&loc.geo?.longitude!=null?Number(loc.geo.longitude):null});}}
 return out;
}
const NATUURLIJK_URL='https://www.utrechtnatuurlijk.nl/activiteit-type/onze-activiteiten/?view=upcoming&_activity-location=159';
function parseNatuurlijk(html,now=new Date()){
 const cards=[...html.matchAll(/<article\b[^>]*class=["'][^"']*activity-card[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)];
 if(!cards.length)throw Error('Utrecht Natuurlijk activity layout unavailable');
 const text=s=>decode(String(s||'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
 const months=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
 const today=localDay(now),limit=localDay(new Date(now.getTime()+30*864e5)),out=[];
 for(const [,body] of cards){
  const title=text((body.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i)||[])[1]);
  const link=decode((body.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*overlay-link/i)||[])[1]||'');
  let u;try{u=new URL(link);if(u.origin!=='https://www.utrechtnatuurlijk.nl'||!u.pathname.startsWith('/activiteit/'))continue}catch{continue}
  const start=u.searchParams.get('date');if(!title||!dateRE.test(start||'')||start<today||start>limit)continue;
  const displayed=text(body).match(/\b(\d{1,2})\s+(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+(\d{4})\b/i);
  if(!displayed||`${displayed[3]}-${String(months.indexOf(displayed[2].toLowerCase())+1).padStart(2,'0')}-${displayed[1].padStart(2,'0')}`!==start)continue;
  const tags=[...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m=>text(m[1]));
  const amounts=tags.filter(t=>/^€?\s*\d+(?:[,.]\d{2})?$/.test(t)).map(t=>Number(t.replace(/[^\d,.]/g,'').replace(',','.')));
  const labelledFree=tags.includes('Gratis'),paid=tags.includes('Betaald');const conflict=(labelledFree&&paid)||(labelledFree&&amounts.some(p=>p>0));
  const free=conflict?null:labelledFree?true:paid?false:null;
  const family=tags.some(t=>/^(Peuters|Kinderen|Gezinnen|Alle leeftijden)$/.test(t))?true:tags.includes('Volwassenen')?false:null;
  const hours=tags.find(t=>/\d{1,2}[.:]\d{2}\s*(?:-|–|tot)/.test(t))||'Check times with organiser';
  out.push({id:'utrecht-natuurlijk:'+u.pathname.split('/').filter(Boolean).pop()+':'+start,source:'utrecht-natuurlijk',title,city:'Utrecht',venue:'Eilandsteede, Utrecht',start,end:start,hours,category:family?'Family':'Culture',family,free,price:conflict?'Price unclear — check organiser':free?'Free entry':paid&&amounts.length?'Listed €'+Math.min(...amounts).toFixed(2):'Check price with organiser',description:'Activity at Eilandsteede. Check Utrecht Natuurlijk for age guidance, registration and availability.',url:u.href,checkedAt:now.toISOString(),fetchedAt:now.toISOString(),lat:null,lon:null});
 }
 return out;
}

async function collectAll(fetcher=fetch,now=new Date()){
 const read=async u=>{const r=await fetcher(u,{signal:AbortSignal.timeout(15000),headers:{Accept:'text/html,application/xml,application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.text()};
 const definitions=[{id:'utrecht-natuurlijk',name:'Utrecht Natuurlijk · Eilandsteede',url:NATUURLIJK_URL,run:async()=>parseNatuurlijk(await read(NATUURLIJK_URL),now)},{id:'the-list',name:'The List Access',url:'https://thelistaccess.nl/events/data',run:async()=>(await collect(fetcher,now)).events},{id:'agenda-desk',name:'AgendaDesk Nederland',url:'https://agendacloud.nl/rss',run:async()=>parseRSS(await read('https://agendacloud.nl/feed.xml'),now)},{id:'utrecht-region',name:'Visit Utrecht Region',url:'https://www.visitutrechtregion.com/nl/evenementen',run:async()=>{let list=[];for(let page=1;page<=3;page++)list.push(...parseRegion(await read('https://www.visitutrechtregion.com/nl/evenementen'+(page>1?'?page='+page:'')),now));return list}}];
 const results=await Promise.allSettled(definitions.map(d=>d.run()));return definitions.map((d,i)=>results[i].status==='fulfilled'?{...d,run:undefined,status:'ok',events:results[i].value,fetchedAt:now.toISOString()}:{...d,run:undefined,status:'error',error:String(results[i].reason.message).slice(0,160)});
}
function mergeSources(previous,results,now=new Date()){
 if(!results.some(r=>r.status==='ok'))throw Error('All event sources unavailable; saved listings retained');const succeeded=new Set(results.filter(r=>r.status==='ok').map(r=>r.id));const kept=(previous?.events||[]).filter(e=>!succeeded.has(e.source)&&e.end>=localDay(now));const byId=new Map();for(const e of [...kept,...results.flatMap(r=>r.events||[])])byId.set(e.id,e);
 const sources=results.map(({events,run,...r})=>({...r,count:events?.length??(previous?.events||[]).filter(e=>e.source===r.id).length,lastSuccessAt:r.fetchedAt||(previous?.sources||[]).find(s=>s.id===r.id)?.lastSuccessAt||null}));
 const seen=new Set();const deduped=[...byId.values()].filter(e=>{const key=[e.title.toLowerCase().replace(/[^a-z0-9]/g,''),(e.city||'').toLowerCase(),e.start].join('|');if(seen.has(key))return false;seen.add(key);return true});
 return {updatedAt:now.toISOString(),events:deduped.sort((a,b)=>a.start.localeCompare(b.start)),sources,coverage:'Utrecht regional listings plus Netherlands feeds. Coverage varies by source; this is not a complete national calendar.'};
}
async function refreshAll(bucket,previous,fetcher=fetch,now=new Date()){
 const results=await collectAll(fetcher,now);try{const data=mergeSources(previous,results,now);await bucket.put('events.json',JSON.stringify(data));await bucket.put('refresh-status.json',JSON.stringify({ok:true,at:now.toISOString(),sources:data.sources}));return data}catch(e){await bucket.put('refresh-status.json',JSON.stringify({ok:false,at:now.toISOString(),message:e.message}));throw e}
}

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
