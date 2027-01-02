import {subscribePublicationPaths} from '../utils/publicationEdition.js';
import {createWeatherSnapshotReader,loadWeatherPublication,selectPublishedWeather,weatherPublicationVersion,markWeatherPublicationApplied} from '../services/weatherPublicationDelivery.js';
import {getPreferredFetchMode,FETCH_MODES} from '../utils/fetchMode.js';
/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { fetchWeather } from '../services/weatherService';
import {publishWeatherDelivery,retainedWeatherDelivery} from '../data/observability/weatherDelivery.js';
import {weatherDiagnosticScope} from '../data/observability/weatherScope.js';
import {useHealthRoster} from '../components/observability/useHealthRoster.js';
import { getSettings } from '../utils/storage';
import { useSettings } from './SettingsContext';
import { getConfiguredWeatherCities, resolveRegistryKey } from '../services/weatherLocations.js';

const WeatherContext = createContext();

const WEATHER_CURRENT_MAX_AGE_MS = 4 * 60 * 60 * 1000;
// A quick weather service answers first, and then the published forecast is not downloaded at all.
const PUBLISHED_FORECAST_WAIT_MS = 300;

function hasUsableWeatherCity(cityData) {
    if (cityData?.current?.temp == null || !Number.isFinite(Number(cityData.current.temp))) return false;
    const stamp = Number(cityData?.fetchedAt);
    const age = Date.now() - stamp;
    return Number.isFinite(stamp) && stamp > 0 && age >= -5*60*1000 && age <= WEATHER_CURRENT_MAX_AGE_MS;
}

function getWeatherDataSettings(settings) {
    return {
        cities: getConfiguredWeatherCities(settings),
        models: settings?.weather?.models,
        enabled: settings?.sections?.weather !== false,
    };
}

export function WeatherProvider({ children, lazy = false }) {
    const { settings, updateSettings } = useSettings();
    const [legacyCity] = useState(() => {
        try { return resolveRegistryKey(localStorage.getItem('weather_active_city') || localStorage.getItem('dw_active_city')); }
        catch { return null; }
    });
    const selectedCities = useMemo(() => getConfiguredWeatherCities(settings), [settings]);
    useHealthRoster('weather',settings?.sections?.weather===false?[]:selectedCities.map(weatherDiagnosticScope));
    const savedCity = resolveRegistryKey(settings?.weather?.activeCity);
    const activeCity = selectedCities.includes(savedCity) ? savedCity :
        selectedCities.includes(legacyCity) ? legacyCity : selectedCities[0];
    const setActiveCity = useCallback(city => {
        const canonical = resolveRegistryKey(city);
        if (!canonical || !selectedCities.includes(canonical)) return false;
        const existing = getSettings();
        if (existing?.weather?.activeCity === canonical) return true;
        return updateSettings({
            ...existing,
            weather: { ...(existing?.weather || {}), activeCity: canonical },
        }) !== false;
    }, [selectedCities, updateSettings]);
    useEffect(() => {
        if (settings?.weather?.activeCity !== activeCity && activeCity) setActiveCity(activeCity);
    }, [activeCity, settings?.weather?.activeCity, setActiveCity]);
    useEffect(() => {
        if (!activeCity || settings?.weather?.activeCity !== activeCity) return;
        try { localStorage.setItem('weather_active_city', activeCity); } catch { /* storage unavailable */ }
    }, [activeCity, settings?.weather?.activeCity]);
    const dataSettingsKey = JSON.stringify(getWeatherDataSettings(settings));
    const dataRef = useRef(null);
    const freshnessRef = useRef({ key: null, time: 0 });
    const previousConfigRef = useRef(null);
    const inFlightRef = useRef(null);
    // Cities that show the published forecast until their own answer arrives.
    const standInRef = useRef(new Set());

    const [booted, setBooted] = useState(!lazy);
    const [weatherData, setWeatherData] = useState(null);
    const [cityForecastState, setCityForecastState] = useState({});
    const [loading, setLoading] = useState(!lazy);
    const [error, setError] = useState(null);

    const ensureBoot = useCallback(() => setBooted(true), []);

    const loadWeather = useCallback((force = false, { rosterChange = false, publicationRefresh = false } = {}) => {
        if (!booted) return;
        const currentSettings = getSettings();
        const config = getWeatherDataSettings(currentSettings);
        const version=weatherPublicationVersion();
        const key = JSON.stringify(config);
        const current = inFlightRef.current;
        if (current?.key === key && current.version===version && !current.controller.signal.aborted && (!force || current.force)) {
            return current.promise;
        }

        const previous = freshnessRef.current;
        if (!force && !rosterChange && !current && dataRef.current && previous.key === key && previous.version===version &&
            Date.now() - previous.time < 15 * 60 * 1000) {
            return Promise.resolve({ ok: true, skipped: true });
        }

        current?.controller.abort();
        if (!config.enabled) {
            inFlightRef.current = null;
            freshnessRef.current = { key: null, time: 0 };
            setLoading(false);
            setCityForecastState({});
            return Promise.resolve({ ok: true, skipped: true });
        }

        const controller = new AbortController();
        const { signal } = controller;
        const request = { key, version, controller, force, promise: null };
        const isCurrent = () => inFlightRef.current === request && !signal.aborted;
        const previousData = dataRef.current;
        const data = Object.fromEntries(config.cities.map(city => [city, previousData?.[city] ?? null]));
        const lastSelected = resolveRegistryKey(currentSettings?.weather?.activeCity);
        const roster = config.cities.includes(lastSelected)
            ? [lastSelected, ...config.cities.filter(city => city !== lastSelected)] : config.cities;
        const cityStates = Object.fromEntries(config.cities.map(city => [city, 'checking']));
        let successCount = 0;
        let unavailableCount = 0;
        let freshCount = 0;
        inFlightRef.current = request;
        setLoading(true);
        setCityForecastState({ ...cityStates });

        // One publication read per owner, shared by all configured cities.
        // Explicit Live mode still uses the live forecast models.
        const readPublication=publicationRefresh&&getPreferredFetchMode()!==FETCH_MODES.LIVE;
        const readSnapshot=createWeatherSnapshotReader(signal);
        const publication=readPublication?loadWeatherPublication(signal,readSnapshot).catch(()=>null):null;
        const publish = () => {
            if (!isCurrent()) return;
            const next = { ...data };
            dataRef.current = next;
            setWeatherData(next);
            setCityForecastState({ ...cityStates });
        };

        const settled = new Set();
        const showPublishedForecast = async () => {
            await new Promise(resolve => setTimeout(resolve, PUBLISHED_FORECAST_WAIT_MS));
            const waiting = () => config.cities.filter(city => !settled.has(city) && !hasUsableWeatherCity(data[city]));
            if (!isCurrent() || !waiting().length) return;
            const published = await loadWeatherPublication(signal, readSnapshot);
            if (!isCurrent()) return;
            let shown = false;
            for (const city of waiting()) {
                const standIn = selectPublishedWeather(published, city, null, hasUsableWeatherCity);
                if (!standIn) continue;
                data[city] = standIn;
                standInRef.current.add(city);
                shown = true;
            }
            if (shown) publish();
        };

        const fetchCity = async city => {
            const existing = previousData?.[city];
            let result;
            if(publication){
                const received=await publication;
                if(!isCurrent())return;
                result=selectPublishedWeather(received,city,existing,hasUsableWeatherCity);
                if(result&&result!==existing)freshCount+=1;
                else if(hasUsableWeatherCity(existing))result=retainedWeatherDelivery(existing);
            }
            if (result) { /* accepted published or retained city forecast */ }
            else if (!force && rosterChange && !standInRef.current.has(city) && hasUsableWeatherCity(existing)) {
                result = existing;
            } else {
                try {
                    const fetched = await fetchWeather(city, { force, signal, readSnapshot });
                    if (hasUsableWeatherCity(fetched)) {
                        result = fetched;
                        if (!fetched.isStale && !['cache', 'stale-cache'].includes(fetched.sourceMode)) freshCount += 1;
                    }
                } catch (cityError) {
                    if (!isCurrent()) return;
                    console.warn(`[WeatherContext] ${city} failed:`, cityError?.message || cityError);
                }
                result ??= hasUsableWeatherCity(data[city]) ? retainedWeatherDelivery(data[city]) : null;
            }

            if (!isCurrent()) return;
            settled.add(city);
            standInRef.current.delete(city);
            data[city] = result;
            if (hasUsableWeatherCity(result)) {
                successCount += 1;
                cityStates[city] = result.isStale || ['cache','stale-cache'].includes(result.sourceMode) ? 'retained' : 'available';
            } else {
                unavailableCount += 1;
                cityStates[city] = 'unavailable';
            }
            // Production publication is independent of all diagnostic work.
            publish();
            // Only current request output is observed; failures are advisory.
            publishWeatherDelivery(city,result);
        };

        // In explicit Live mode only a live forecast counts.
        if (!publication && getPreferredFetchMode() !== FETCH_MODES.LIVE) showPublishedForecast().catch(() => {});

        request.promise = (async () => {
            try {
                for (let offset = 0; offset < roster.length; offset += 3) {
                    await Promise.all(roster.slice(offset, offset + 3).map(fetchCity));
                    if (!isCurrent()) return { ok: false, superseded: true };
                }
                freshnessRef.current = { key, version, time: Date.now() };
                setError(unavailableCount ? new Error(`${unavailableCount} city forecasts unavailable`) : null);
                return { ok: successCount > 0, available: successCount, unavailable: unavailableCount,
                    retained: successCount > 0 && freshCount === 0 };
            } catch (err) {
                if (!isCurrent()) return { ok: false, superseded: true };
                console.error('Weather Context Error:', err);
                setError(err);
                return { ok: false, error: err?.message || String(err) };
            } finally {
                if (isCurrent()) {
                    inFlightRef.current = null;
                    setLoading(false);
                }
            }
        })();
        return request.promise;
    }, [booted]);

    useEffect(() => {
        if (!booted) return;
        const previous = previousConfigRef.current;
        const next = JSON.parse(dataSettingsKey);
        previousConfigRef.current = next;
        const modelsChanged = Boolean(previous &&
            (JSON.stringify(previous.models) !== JSON.stringify(next.models) || previous.enabled !== next.enabled));
        loadWeather(modelsChanged, { rosterChange: Boolean(previous) });
    }, [booted, dataSettingsKey, loadWeather]);

    useEffect(() => () => {
        inFlightRef.current?.controller.abort();
        inFlightRef.current = null;
    }, []);

    useEffect(() => {
        if (!booted || typeof window === 'undefined') return;
        const refreshOnResume = () => {
            if (document.visibilityState === 'visible') loadWeather(false);
        };
        const timer = window.setInterval(() => {if(document.visibilityState==='visible')loadWeather(false);}, 15 * 60 * 1000);
        const unsubscribe=subscribePublicationPaths(['data/weather_snapshot.json'],()=>loadWeather(true,{publicationRefresh:true}));
        document.addEventListener('visibilitychange', refreshOnResume);
        return () => {
            window.clearInterval(timer);unsubscribe();
            document.removeEventListener('visibilitychange', refreshOnResume);
        };
    }, [booted, loadWeather]);

    useEffect(()=>{for(const city of Object.values(weatherData||{}))markWeatherPublicationApplied(city);},[weatherData]);

    return (
        <WeatherContext.Provider value={{ weatherData, cityForecastState, loading, error, refreshWeather: loadWeather, ensureBoot, booted, activeCity, setActiveCity }}>
            {children}
        </WeatherContext.Provider>
    );
}

export function useWeather() {
    return useContext(WeatherContext);
}
