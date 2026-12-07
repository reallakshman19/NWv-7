import {addReadArticle} from '../../utils/storage.js';
export function recordArticleRead(article){
  try{addReadArticle(article);}catch{/* reading never depends on history storage */}
}
