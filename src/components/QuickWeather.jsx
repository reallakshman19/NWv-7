import React, { useEffect, useMemo } from 'react';
import { useWeather } from '../context/WeatherContext';
import { useSettings } from '../context/SettingsContext';
import WeatherIcon from './WeatherIcons';
import WeatherHourIntervals from './weather/WeatherHourIntervals.jsx';
import WeatherCityStrip from './weather/WeatherCityStrip.jsx';
import WeatherSourceStatus from './weather/WeatherSourceStatus.jsx';
import { forecastAge } from './weather/forecastAge.js';
import { getConfiguredWeatherCities, getWeatherLocationLabel } from '../services/weatherLocations.js';
import { getWeatherInsight } from '../utils/weatherInsight.js';
import './QuickWeatherRefined.css';
import './weather/WeatherCitywise.css';

export default function QuickWeather() {
  const { weatherData, cityForecastState, loading, ensureBoot, booted, activeCity, setActiveCity } = useWeather();
  const { settings } = useSettings();
  const cities = useMemo(() => getConfiguredWeatherCities(settings), [settings]);
  useEffect(() => { ensureBoot?.(); }, [ensureBoot]);
  const cityData = weatherData?.[activeCity], current = cityData?.current;
  const insight = getWeatherInsight(cityData);
  const cityLabel = activeCity ? getWeatherLocationLabel(activeCity) : '';
  const selectedStatus = cityForecastState?.[activeCity];
  const selectedChecking = selectedStatus === 'checking' || (!selectedStatus && (!booted || loading));
  const age = forecastAge(cityData, selectedChecking, { short: true });
  return <section className="quick-weather-card" data-quick-weather>
    <div className="qw-config-bar">
      <strong className="qw-config-title">Quick Weather</strong>
      <div className="qw-config-actions">
        <WeatherSourceStatus cityData={cityData} compact />
        <a className="qw-config-add-btn" href="#/weather" aria-label="Manage weather cities" title="Manage cities">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Cities
        </a>
      </div>
    </div>
    <WeatherCityStrip cities={cities} weatherData={weatherData || {}} activeCity={activeCity} onSelect={setActiveCity} compact />
    <div className="qw-city-line">
      {cityLabel && <p className="qw-active-city" aria-live="polite">Showing <strong>{cityLabel}</strong></p>}
      {age && <p className="weather-forecast-age">{age}</p>}
    </div>
    {current ? <div className="qw-highlight-text-container">
      <div className="qw-current-summary">
        <WeatherIcon id={current.iconId || 'day_cloudy'} size={27}/>
        <div><strong>{current.temp == null ? '—' : Math.round(current.temp) + '°C'}</strong><span>{current.condition || 'Forecast'} · Feels {current.feelsLike ?? '—'}°</span></div>
      </div>
      {insight && <p className="qw-weather-insight">{insight.text}</p>}
      <WeatherHourIntervals cityData={cityData} compact />
    </div> : <p className="qw-empty">{selectedChecking ? 'Loading forecast…' : 'No forecast for selected city. Open Weather to retry.'}</p>}
  </section>;
}
