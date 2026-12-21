export async function saveMarketFile(name,type,content){
  const extension='.'+name.split('.').at(-1);
  const fileType=type.split(';')[0];
  let handle;
  if(typeof window.showSaveFilePicker==='function'){
    try{handle=await window.showSaveFilePicker({suggestedName:name,types:[{accept:{[fileType]:[extension]}}]});}
    catch(error){if(error.name==='AbortError')return false;throw error;}
  }
  const data=await (typeof content==='function'?content():content);
  const blob=data instanceof Blob?data:new Blob([data],{type});
  if(handle){
    const writer=await handle.createWritable();
    try{await writer.write(blob);await writer.close();}
    catch(error){await writer.abort().catch(()=>{});throw error;}
  }else{
    const url=URL.createObjectURL(blob),link=Object.assign(document.createElement('a'),{href:url,download:name,hidden:true});
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return true;
}

function csvCell(value){
  let text=String(value??'');
  if(typeof value==='string'&&/^[\s\uFEFF]*[=+@-]/.test(value))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}

export function saveMarketCsv(name,headers,rows){
  const data=[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');
  return saveMarketFile(name,'text/csv;charset=utf-8',data);
}
