// Same-origin, advisory resource ownership. Peer leases expire if a tab dies.
// No history, receipt payloads, user identifiers or persistent browser writes.
export function createPeerActivity({channel,clock=Date.now,schedule=setTimeout,cancel=clearTimeout,onChange=()=>{},id=Math.random().toString(36).slice(2),ttl=15000,discoveryMs=250}={}){
 const peers=new Map(),seen=new Map();let own=null,timer=null,closed=false,last='',published='',heartbeatAt=Infinity,sequence=0;
 const discoveryUntil=channel?clock()+Math.max(0,discoveryMs):0;
 const post=value=>{try{channel?.postMessage({...value,id,sequence:++sequence,sentAt:clock()});}catch{/* optional */}};
 const active=s=>!!(s&&(s.mode==='startup'||s.mode==='busy'||s.mode==='settling'||s.heavy>0));
 function combined(){const now=clock();for(const [key,value] of peers)if(value.until<=now)peers.delete(key);
   const values=[...peers.values()];return {peerBusy:values.some(x=>x.busy),peerNetwork:values.some(x=>x.network),peerDiscovering:now<discoveryUntil};}
 function emit(){const state=combined(),sig=String(state.peerBusy)+String(state.peerNetwork)+String(state.peerDiscovering);if(sig!==last){last=sig;onChange(state);}}
 function arm(){if(timer!==null)cancel(timer);timer=null;if(closed)return;
   const deadlines=[...peers.values()].map(x=>x.until);
   if(Number.isFinite(heartbeatAt))deadlines.push(heartbeatAt);
   if(discoveryUntil>clock())deadlines.push(discoveryUntil);
   if(deadlines.length)timer=schedule(()=>{timer=null;emit();if(clock()>=heartbeatAt)publish(true);arm();},Math.max(1,Math.min(...deadlines)-clock()));
 }
 function publish(force=false){if(!own)return;const busy=active(own),network=own.network>0,sig=String(busy)+String(network);
   if(force||sig!==published){published=sig;post({type:'state',busy,network});heartbeatAt=busy||network?clock()+Math.max(1,Math.floor(ttl/3)):Infinity;}}
 function update(value){own=value;publish();arm();}
 function receive({data}){if(closed||!data||data.id===id||typeof data.id!=='string')return;
   if(data.type==='hello'){publish(true);return;}
   // A queued heartbeat from a suspended tab must not receive a fresh lease
   // merely because it arrived late. Track the sender's actual emission clock.
   const now=clock(),modern=Number.isSafeInteger(data.sequence)&&Number.isFinite(data.sentAt);
   if(modern){if(data.sentAt>now+1000||data.sentAt+ttl<=now)return;const prior=seen.get(data.id);if(prior!==undefined&&data.sequence<=prior)return;seen.delete(data.id);seen.set(data.id,data.sequence);if(seen.size>128)seen.delete(seen.keys().next().value);}
   if(data.type==='bye')peers.delete(data.id);
   else if(data.type==='state'&&typeof data.busy==='boolean'&&typeof data.network==='boolean'){
     if(peers.size>=64&&!peers.has(data.id))return;
     if(data.busy||data.network)peers.set(data.id,{busy:data.busy,network:data.network,until:modern?Math.min(now+ttl,data.sentAt+ttl):now+ttl});else peers.delete(data.id);
   }else return;
   emit();arm();
 }
 channel?.addEventListener('message',receive);post({type:'hello'});emit();arm();
 function close(){closed=true;if(timer!==null)cancel(timer);timer=null;post({type:'bye'});channel?.removeEventListener('message',receive);channel?.close();peers.clear();seen.clear();}
 return {update,combined,close};
}
