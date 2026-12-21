import React, {useRef} from 'react';

export function MarketFileButton({label,children,onFiles,accept,multiple=false,disabled=false,className}){
  const input=useRef(null);
  return <>
    <button type="button" className={className} aria-label={label} disabled={disabled} onClick={()=>input.current.click()}>{children}</button>
    <input ref={input} hidden type="file" aria-label={label} accept={accept} multiple={multiple} disabled={disabled} onChange={event=>{
      const files=Array.from(event.currentTarget.files??[]);
      event.currentTarget.value='';
      if(files.length)void onFiles(files);
    }}/>
  </>;
}
