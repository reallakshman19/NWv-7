import {fetchBrowserLivePublication} from './browserLiveFeed.js';
self.onmessage=async({data})=>{
 try{self.postMessage({value:await fetchBrowserLivePublication(data.endpoint)});}
 catch(error){self.postMessage({error:error.message});}
};
