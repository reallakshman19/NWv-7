import React,{useState} from 'react';
import {saveSharedPublicationBase,sharedPublicationBase} from '../../utils/sharedPublication.js';

export default function SharedPublicationPanel(){
 const [value,setValue]=useState(sharedPublicationBase),[message,setMessage]=useState('');
 function apply(){
   try{saveSharedPublicationBase(value);globalThis.location.reload();}
   catch(e){setMessage(e.message||'Publication setting could not be saved');}
 }
 return <section aria-label="Shared data publication">
   <p>Read public news and weather snapshots from one shared publication. Leave blank to use this application's existing sources. Local published copies remain available as fallback.</p>
   <label htmlFor="shared-publication-root">Public HTTPS publication root</label>
   <input id="shared-publication-root" type="url" className="settings-input" value={value}
     onChange={e=>{setValue(e.target.value);setMessage('');}} placeholder="https://public-data.example/" />
   <button type="button" onClick={apply}>Save and reload</button>
   {message&&<p role="alert">{message}</p>}
   <small>Only configure a public, trusted endpoint. The address is saved in this app's browser settings; it is not bundled into the application. This does not change repository collector settings.</small>
 </section>;
}
