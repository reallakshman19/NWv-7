// Logical result ownership: cache policy is unrelated to joining an active request.
export function shareSectionRequest(flights,key,action){
  const existing=flights.get(key);
  if(existing)return existing.then(value=>Array.isArray(value)?Object.assign([...value],value):value);
  const promise=Promise.resolve().then(action);
  flights.set(key,promise);
  const release=()=>{if(flights.get(key)===promise)flights.delete(key);};
  void promise.then(release,release);
  return promise;
}
