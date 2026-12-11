/** Exact finite-vector cosine. Edition-local features, original ascending summation order. */
export function createSparseCosineComparator(fallback:(a:number[],b:number[])=>number){
 const cache=new WeakMap<number[],{positions:number[];norm:number;valid:boolean}>();
 const features=(vector:number[])=>{
  let cached=cache.get(vector);if(cached)return cached;
  const positions:number[]=[];let sum=0,valid=true;
  for(let i=0;i<vector.length;i++){const value=vector[i];if(!Number.isFinite(value))valid=false;if(value!==0)positions.push(i);sum+=value*value;}
  cached={positions,norm:Math.sqrt(sum),valid:valid&&Number.isFinite(sum)};cache.set(vector,cached);return cached;
 };
 return (a:number[],b:number[])=>{
  if(a.length!==b.length||!a.length)return 0;
  const x=features(a),y=features(b);if(!x.valid||!y.valid)return fallback(a,b);
  const denominator=x.norm*y.norm;if(denominator===0)return 0;
  let dot=0;for(const i of x.positions.length<=y.positions.length?x.positions:y.positions)dot+=a[i]*b[i];
  return dot/denominator;
 };
}
