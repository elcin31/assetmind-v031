/** Provider quotas are tracked per warm server instance. Honour explicit server
 * backoff even when a caller retries a different symbol on the same host. */
const requests = new Map<string, number[]>();
const backoff = new Map<string, number>();
const pending = new Map<string, Promise<Response>>();

async function attempt(url:string, options:RequestInit, host:string) {
  const now=Date.now();
  const recent=(requests.get(host)??[]).filter(t=>t>now-60000);
  const ceiling=host==='finnhub.io'?55:90;
  if((backoff.get(host)??0)>now || recent.length>=ceiling)return new Response('Provider rate limit',{status:429});
  recent.push(now);
  requests.set(host,recent);
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(8000)});
  if(response.status===429) {
    const header=response.headers.get('retry-after');
    if(header) {
      const until=/^\d+$/.test(header)?now+Number(header)*1000:Date.parse(header);
      if(Number.isFinite(until))backoff.set(host,until);
    }
  }
  return response;
}
export async function fetchProvider(url:string,options:RequestInit={}) {
  const existing=pending.get(url);
  if(existing)return (await existing).clone();
  const host=new URL(url).hostname;
  const task=(async()=>{
    const first=await attempt(url,options,host);
    if(![502,503,504].includes(first.status))return first;
    await first.body?.cancel();
    await new Promise(resolve=>setTimeout(resolve,300));
    return attempt(url,options,host);
  })();
  pending.set(url,task);
  try{return (await task).clone();} finally{pending.delete(url);}
}
