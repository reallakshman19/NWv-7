import assert from 'node:assert/strict';
// Inspect the compiled application. A theme token change exercises its actual
// CSS cascade even if the host hides its theme toggle on a narrow viewport.
export async function auditReaderTypography(page,detail,width,dir){
 const root=page.locator('[data-insight-briefing]');
 const original=await page.evaluate(()=>document.documentElement.getAttribute('data-theme'));
 const results=[];
 try{
  for(const theme of ['dark','light']){
   await page.evaluate(value=>document.documentElement.setAttribute('data-theme',value),theme);
   const data=await root.evaluate(node=>{
    function rgb(value){const nums=value.match(/[\d.]+/g)?.map(Number)||[];return nums.length>=3?[nums[0],nums[1],nums[2],nums[3]??1]:[0,0,0,0]}
    const over=(a,b)=>{const alpha=a[3]+b[3]*(1-a[3]);return alpha?[...a.slice(0,3).map((v,i)=>(v*a[3]+b[i]*b[3]*(1-a[3]))/alpha),alpha]:[0,0,0,0]};
    const lum=c=>c.slice(0,3).map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    function background(el){let chain=[];for(let x=el;x;x=x.parentElement)chain.push(rgb(getComputedStyle(x).backgroundColor));return chain.reverse().reduce((b,a)=>over(a,b),[255,255,255,1]);}
    const selectors={headline:'.ib-detail h2',list:'.ib-story-headline',section:'.ib-compact-timeline h3',timeline:'.ib-compact-timeline li p',time:'.ib-compact-timeline time',angle:'.ib-headline-angles .ib-angle-label',body:'.ib-finding p',source:'.ib-crisp .ib-meta a',topic:'.ib-detail .ib-category'};
    return Object.entries(selectors).flatMap(([role,selector])=>{
      const el=node.querySelector(selector);if(!el)return [];
      const style=getComputedStyle(el),bg=background(el),fg=over(rgb(style.color),bg);
      const l1=lum(fg),l2=lum(bg);
      return [{role,size:parseFloat(style.fontSize),weight:style.fontWeight,color:style.color,background:bg,ratio:(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)}];
    });
   });
   const expected={headline:width<=720?24:28,list:16,section:17,timeline:15,time:13,angle:13,body:16,source:13,topic:12};
   for(const item of data){
    assert.ok(Math.abs(item.size-expected[item.role])<=.5,theme+' '+item.role+' unexpected font size '+item.size);
    // Use 4.5 for all text, including larger headings, rather than a lower large-text threshold.
    assert.ok(item.ratio>=4.5,theme+' '+item.role+' contrast '+item.ratio.toFixed(2));
   }
   assert.ok(data.some(item=>item.role==='headline')&&data.some(item=>item.role==='angle'));
   assert.ok(await detail.locator('h2').isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'theme overflow');
   results.push({theme,data});
   await page.screenshot({path:dir+'/'+width+'-'+theme+'-typography.png',fullPage:false});
  }
 }finally{
  await page.evaluate(value=>value===null?document.documentElement.removeAttribute('data-theme'):document.documentElement.setAttribute('data-theme',value),original);
 }
 return results;
}
