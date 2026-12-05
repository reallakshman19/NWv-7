import fs from 'node:fs/promises';
import path from 'node:path';

export async function writeJson(file,value){
 await fs.writeFile(file+'.tmp',JSON.stringify(value,null,2)+'\n');
 await fs.rename(file+'.tmp',file);
}
export async function publishCities({cities,output,now,collectCity,onError=console.error}){
 await fs.mkdir(output,{recursive:true});
 const results=await Promise.allSettled(cities.map(async city=>{
  const file=path.join(output,city.id+'.json');
  let previous=null;
  try{previous=JSON.parse(await fs.readFile(file,'utf8'));}catch{/* There may be no earlier publication. */}
  const next=await collectCity(city,previous);
  if(next?.cityId!==city.id||next.fetchedAt!==now)throw Error('Civic city publication mismatch');
  await writeJson(file,next);
  return next;
 }));
 const manifest={schemaVersion:1,fetchedAt:now,cities:cities.map((city,i)=>{
  const result=results[i];
  if(result.status==='rejected')onError(city.id,result.reason);
  return {id:city.id,name:city.name,path:city.id+'.json',publication:result.status==='fulfilled'?'updated':'unchanged'};
 })};
 if(results.every(r=>r.status==='rejected'))throw Error('No Civic city snapshot could be published');
 await writeJson(path.join(output,'manifest.json'),manifest);
 return {manifest,results};
}
