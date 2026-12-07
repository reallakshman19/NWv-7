import React from 'react';
import ArticleLink,{ArticleMeta} from './ArticleLink.jsx';
import {getWeatherLocationLabel} from '../../services/weatherLocations.js';
import {selectCityArticles} from './localArticleSelection.js';
export default function HomeCityNews({rows,city}) {
  if(!city)return null;
  const articles=selectCityArticles(rows,city);
  return <section className="home-city-news"><h2>Local news · {getWeatherLocationLabel(city)||city}</h2>
    {articles.length?<ul>{articles.map(article=><li key={article.key}><ArticleLink article={article}/><br/><ArticleMeta article={article}/></li>)}</ul>:<p>No city-specific reports in the available articles.</p>}
  </section>;
}
