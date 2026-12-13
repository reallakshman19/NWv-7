// Observe actual publisher responses and image decode; never intercept requests.
export function observePhotoDelivery(page){
 const records=[];
 const isPhoto=request=>request.resourceType()==='image';
 page.on('response',response=>{if(isPhoto(response.request()))records.push({url:response.url(),status:response.status(),contentType:response.headers()['content-type']||null});});
 page.on('requestfailed',request=>{if(isPhoto(request))records.push({url:request.url(),failure:request.failure()?.errorText||'unknown'});});
 return records;
}
export async function settleReaderPhoto(page,container,timeout=8000){
 const began=Date.now();
 await container.scrollIntoViewIfNeeded();
 const photo=container.locator('figure[data-story-photo]');
 // Wait only for a present candidate; exhaustion is a legitimate text-only result.
 await page.waitForFunction(el=>!el.querySelector('figure[data-story-photo][data-photo-state="loading"]'),await container.elementHandle(),{timeout}).catch(()=>{});
 const result=await container.evaluate(el=>{
  const fig=el.querySelector('figure[data-story-photo]'),img=fig?.querySelector('img'),style=fig?getComputedStyle(fig):null;
  return {state:fig?.dataset.photoState||'no-photo',url:img?.currentSrc||img?.getAttribute('src')||null,
   width:img?.naturalWidth||0,height:img?.naturalHeight||0,visible:!!(fig&&style.visibility==='visible'&&fig.getBoundingClientRect().width>2),origin:fig?.dataset.photoOrigin||null,credit:fig?.querySelector('figcaption a')?.href||null};
 });
 if(result.state==='decoded')await photo.locator('img').evaluate(img=>img.decode()).catch(()=>{result.decodeFailed=true;});
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 return {...result,elapsedMs:Date.now()-began};
}
export async function inspectReaderDisclosures(root){
 const milestones=root.locator('.ib-development > details'),relations=root.locator('.ib-evolution-evidence');
 const opened=async locator=>{if(!await locator.evaluate(el=>el.open))await locator.locator(':scope > summary').click();};
 const close=async locator=>{if(await locator.evaluate(el=>el.open))await locator.locator(':scope > summary').click();};
 for(const d of await milestones.all())await opened(d);
 const milestonePairs=await root.locator('.ib-milestone-pair').count();
 const milestoneLinks=await root.locator('.ib-milestone-pair a[href^="http"]').count();
 let relationshipLinks=0;
 if(await relations.count()){
  await opened(relations);
  const groups=relations.locator('.ib-relation-group');
  if(await groups.count()===0)await groups.first().waitFor({timeout:3000});
  for(const group of await groups.all())await opened(group);
  relationshipLinks=await relations.locator('.ib-relation-link').count();
  for(const group of await groups.all())await close(group);
  await close(relations);
 }
 for(const d of await milestones.all())await close(d);
 return {milestonePairs,milestoneLinks,relationshipLinks};
}
