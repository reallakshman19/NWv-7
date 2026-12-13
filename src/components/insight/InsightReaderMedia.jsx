import React from 'react';
import StoryPhoto from '../../features/home/StoryPhoto.jsx';
import {insightMediaVariant} from '../../services/insightReaderPresentation.js';
export default function InsightReaderMedia({row,placement,featured=false,eager=false,decodeBeforeReveal=false}){
 if(!row)return null;
 return <StoryPhoto article={row} variant={'insight-'+insightMediaVariant(row,placement,featured)} eager={eager} decodeBeforeReveal={decodeBeforeReveal}/>;
}
