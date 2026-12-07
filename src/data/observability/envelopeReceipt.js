// Interpret actual envelope facts without reading story bodies or hashing data.
// Producer clocks are explicit; fetchedAt is NOT a producer timestamp.
export function envelopeReceipt(envelope, {servedFrom='loader'}={}) {
  const env=envelope||{},data=env.data;
  const authority=data?.authority;
  const source=env.source||'unknown';
  const explicitFallback=authority?.fallback===true ||
    (Array.isArray(data?.summaries)&&data.summaries.some(row=>['live-fallback','stale-fallback'].includes(row?.fetchDiagnostics?.servedFrom)));
  const retained=env.retainedLastKnownGood===true||source==='cache'||source==='seed';
  const delivery=retained?'retained':explicitFallback?'fallback':servedFrom==='memory-cache'?'cache':
    authority?.fallback===false||source==='live'?'primary':source==='snapshot'?'unknown':'unknown';
  const usable=env.freshness==='expired'?false:env.ok===true&&data!=null?true:
    env.ok===false&&data==null?false:retained&&data!=null?true:null;
  // Legacy envelopes can synthesize generatedAt from download time. Until
  // each producer supplies its explicit clock, leave unspecified clocks unknown.
  const producerTimestamp=authority?.fetchedAt??data?.raw?.fetcherInfo?.snapshotTs??env.producerTimestamp??null;
  const reasons=[];
  if(env.ok===false)reasons.push('DATA-01');
  if(env.validation?.passed===false)reasons.push('DATA-03');
  if(env.freshness==='stale')reasons.push('FRESH-07');
  if(env.freshness==='expired')reasons.push('FRESH-02');
  if(delivery==='retained')reasons.push('REC-06');
  if(delivery==='fallback')reasons.push('REC-05');
  // A legacy empty envelope is not evidence that a complete search succeeded.
  const unverifiedEmpty=Array.isArray(data)&&data.length===0;
  if(unverifiedEmpty)reasons.push('DATA-13');
  const outcome=env.ok===false?(usable===true?'partial':'failed'):usable===true?
    (delivery==='retained'||delivery==='fallback'||env.validation?.passed===false||env.freshness==='stale'?'partial':unverifiedEmpty?'unknown':'success'):
    'unknown';
  return {outcome,usable:unverifiedEmpty&&outcome==='unknown'?null:usable,producerTimestamp,delivery,coverage:'unknown',
    payloadHash:env.payloadHash,reasonCodes:reasons};
}
