/// <reference types="google.maps" />
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  X,
  MapPin,
  Star,
  ExternalLink,
  Phone,
  Clock,
  Compass,
  Navigation,
  Globe,
  Search,
  Route as RouteIcon,
  LocateFixed,
  Sparkles,
  Loader2,
  Car,
  Footprints,
  TrainFront,
  ArrowUpRight,
} from 'lucide-react';
import { BusinessPlace, GroundingMapSource } from '../types/agent';

interface MapPanelProps {
  isOpen: boolean;
  onClose: () => void;
  places: BusinessPlace[];
  center: { lat: number; lng: number };
  query?: string;
  selectedPlaceId?: string | null;
  groundingMapSources?: GroundingMapSource[];
  onSelectPlace?: (placeId: string) => void;
  onPlacesUpdated?: (places: BusinessPlace[], center: { lat: number; lng: number }, query: string, mapSources?: GroundingMapSource[]) => void;
  onInvestigateWebsite?: (url: string, companyName: string) => void;
  userLocation?: { lat: number; lng: number } | null;
  onUpdateUserLocation?: (loc: { lat: number; lng: number }) => void;
}

type TravelModeType = 'DRIVING' | 'WALKING' | 'TRANSIT';

function dispatchQuotaWarningIfNeeded(err: unknown) {
  const msg = String((err as any)?.message || err || '');
  if (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('429')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

function MapController({
  center,
  selectedPlace,
  hasActiveRoute,
}: {
  center: { lat: number; lng: number };
  selectedPlace: BusinessPlace | null;
  hasActiveRoute: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || hasActiveRoute) return;
    if (selectedPlace && selectedPlace.location.lat !== 0) {
      map.panTo(selectedPlace.location);
      map.setZoom(15);
    } else if (center.lat !== 0 && center.lng !== 0) {
      map.panTo(center);
      map.setZoom(13);
    }
  }, [map, center, selectedPlace, hasActiveRoute]);

  return null;
}

// Modern Routes API renderer via useMapsLibrary('routes') -> Route.computeRoutes()
function RouteOverlay({
  origin,
  destination,
  travelMode,
  onRouteComputed,
  onRouteError,
}: {
  origin: string | { lat: number; lng: number };
  destination: { lat: number; lng: number };
  travelMode: TravelModeType;
  onRouteComputed: (details: { distanceMeters: number; durationMillis: number } | null) => void;
  onRouteError: (msg: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!routesLib || !map || !origin || !destination) return;

    polylinesRef.current.forEach(p => p.setMap(null));
    polylinesRef.current = [];
    onRouteError(null);

    let cancelled = false;

    const request = {
      origin,
      destination,
      travelMode,
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    (routesLib.Route as any)
      .computeRoutes(request)
      .then(({ routes }: { routes: any[] }) => {
        if (cancelled) return;
        if (!routes || routes.length === 0) {
          onRouteError('Nenhuma rota disponível para este trajeto.');
          onRouteComputed(null);
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines: google.maps.Polyline[] = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#10b981',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onRouteComputed({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: any) => {
        if (cancelled) return;
        dispatchQuotaWarningIfNeeded(err);
        onRouteError('Não foi possível calcular a rota neste momento.');
        onRouteComputed(null);
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach(p => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin, destination, travelMode]);

  return null;
}

// Modern Places Autocomplete input inside MapPanel using AutocompleteSuggestion + SessionToken
function InteractiveMapAutocomplete({
  value,
  onChange,
  onSearchSubmit,
  onSelectAutocompletePlace,
  isSearching,
}: {
  value: string;
  onChange: (val: string) => void;
  onSearchSubmit: (query: string) => void;
  onSelectAutocompletePlace: (place: BusinessPlace) => void;
  isSearching: boolean;
}) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (!placesLib || !value.trim() || value.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(() => {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: value.trim(),
        sessionToken: sessionTokenRef.current,
        language: 'pt',
      })
        .then((res: { suggestions?: google.maps.places.AutocompleteSuggestion[] }) => {
          setSuggestions(res.suggestions || []);
        })
        .catch((err: unknown) => {
          dispatchQuotaWarningIfNeeded(err);
          setSuggestions([]);
        });
    }, 240);

    return () => clearTimeout(timer);
  }, [placesLib, value]);

  const handlePickSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'primaryTypeDisplayName',
            'nationalPhoneNumber',
            'websiteURI',
            'regularOpeningHours',
          ],
        });

        sessionTokenRef.current = null;
        setSuggestions([]);
        setShowSuggestions(false);

        const lat = place.location?.lat() ?? 0;
        const lng = place.location?.lng() ?? 0;
        const picked: BusinessPlace = {
          id: place.id || `place_${Date.now()}`,
          name: place.displayName || suggestion.placePrediction.text.text,
          formattedAddress: place.formattedAddress || '',
          location: { lat, lng },
          rating: place.rating ?? undefined,
          userRatingsTotal: place.userRatingCount ?? undefined,
          category: place.primaryTypeDisplayName ?? undefined,
          phoneNumber: place.nationalPhoneNumber ?? undefined,
          website: place.websiteURI ?? undefined,
          weekdayHours: place.regularOpeningHours?.weekdayDescriptions ?? undefined,
          directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
            place.formattedAddress || place.displayName || ''
          )}`,
        };
        onChange(picked.name);
        onSelectAutocompletePlace(picked);
      } catch (err) {
        dispatchQuotaWarningIfNeeded(err);
      }
    },
    [onChange, onSelectAutocompletePlace]
  );

  return (
    <div className="relative flex-1 min-w-0">
      <form
        onSubmit={e => {
          e.preventDefault();
          setShowSuggestions(false);
          if (value.trim()) onSearchSubmit(value.trim());
        }}
        className="relative flex items-center"
      >
        <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          value={value}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
          onChange={e => {
            onChange(e.target.value);
            setShowSuggestions(true);
          }}
          placeholder="Pesquisar locais, moradas ou empresas no Google Maps..."
          className="w-full bg-[#24262b] border border-[#343740] focus:border-emerald-500 rounded-lg pl-8 pr-20 py-1.5 text-xs text-white placeholder:text-neutral-500 outline-none transition-colors"
        />
        <button
          type="submit"
          disabled={isSearching || !value.trim()}
          className="absolute right-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1"
        >
          {isSearching ? <Loader2 className="w-3 h-3 animate-spin" /> : <span>Explorar</span>}
        </button>
      </form>

      {showSuggestions && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full mt-1 bg-[#1e2025] border border-[#343740] rounded-xl shadow-2xl z-40 max-h-56 overflow-y-auto divide-y divide-[#2a2c34]">
          {suggestions.map((s, idx) => (
            <li
              key={idx}
              onMouseDown={() => void handlePickSuggestion(s)}
              className="px-3 py-2 text-xs text-neutral-200 hover:bg-[#2a2d35] cursor-pointer flex items-center gap-2 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{s.placePrediction?.text.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const MapPanel: React.FC<MapPanelProps> = ({
  isOpen,
  onClose,
  places,
  center,
  query,
  selectedPlaceId,
  groundingMapSources = [],
  onSelectPlace,
  onPlacesUpdated,
  onInvestigateWebsite,
  userLocation,
  onUpdateUserLocation,
}) => {
  const [apiKey, setApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(selectedPlaceId || null);
  const [mapSearchInput, setMapSearchInput] = useState(query || '');
  const [isSearching, setIsSearching] = useState(false);
  const [groundedText, setGroundedText] = useState<string>('');
  const [localMapSources, setLocalMapSources] = useState<GroundingMapSource[]>(groundingMapSources);

  // Interactive Routing state
  const [isRoutingOpen, setIsRoutingOpen] = useState(false);
  const [routeOriginInput, setRouteOriginInput] = useState('');
  const [activeRouteOrigin, setActiveRouteOrigin] = useState<string | { lat: number; lng: number } | null>(null);
  const [travelMode, setTravelMode] = useState<TravelModeType>('DRIVING');
  const [routeDetails, setRouteDetails] = useState<{ distanceMeters: number; durationMillis: number } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  useEffect(() => {
    fetch('/api/maps/config')
      .then(res => res.json())
      .then(data => {
        if (data.apiKey) setApiKey(data.apiKey);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (query) setMapSearchInput(query);
  }, [query]);

  useEffect(() => {
    setLocalMapSources(groundingMapSources);
  }, [groundingMapSources]);

  useEffect(() => {
    if (selectedPlaceId) {
      setInternalSelectedId(selectedPlaceId);
    } else if (places.length > 0 && !internalSelectedId) {
      setInternalSelectedId(places[0].id);
    }
  }, [selectedPlaceId, places]);

  if (!isOpen) return null;

  const selectedPlace = places.find(p => p.id === internalSelectedId) || places[0] || null;

  const handleSelect = (place: BusinessPlace) => {
    setInternalSelectedId(place.id);
    if (onSelectPlace) onSelectPlace(place.id);
  };

  const handleInteractiveMapSearch = async (searchText: string) => {
    if (!searchText.trim()) return;
    setIsSearching(true);
    setGroundedText('');
    setActiveRouteOrigin(null);
    setRouteDetails(null);
    try {
      const res = await fetch('/api/grounding/maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: searchText.trim(),
          userLocation: userLocation || undefined,
        }),
      });
      if (res.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const nextPlaces: BusinessPlace[] = Array.isArray(data.places) ? data.places : [];
        const nextCenter = data.center || center;
        const nextMapSources: GroundingMapSource[] = Array.isArray(data.mapSources) ? data.mapSources : [];
        setGroundedText(data.text || '');
        setLocalMapSources(nextMapSources);
        if (nextPlaces.length > 0) {
          setInternalSelectedId(nextPlaces[0].id);
        }
        if (onPlacesUpdated) {
          onPlacesUpdated(nextPlaces, nextCenter, searchText.trim(), nextMapSources);
        }
      }
    } catch (err) {
      dispatchQuotaWarningIfNeeded(err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleAutocompletePlacePicked = (picked: BusinessPlace) => {
    const merged = [picked, ...places.filter(p => p.id !== picked.id)];
    setInternalSelectedId(picked.id);
    if (onPlacesUpdated) {
      onPlacesUpdated(
        merged,
        picked.location.lat !== 0 ? picked.location : center,
        picked.name,
        localMapSources
      );
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (onUpdateUserLocation) onUpdateUserLocation(coords);
        setActiveRouteOrigin(coords);
        setRouteOriginInput('A minha localização atual');
        setIsLocating(false);
      },
      () => {
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 6000 }
    );
  };

  const handleComputeRoute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlace) return;
    if (routeOriginInput.trim() === 'A minha localização atual' && userLocation) {
      setActiveRouteOrigin(userLocation);
    } else if (routeOriginInput.trim()) {
      setActiveRouteOrigin(routeOriginInput.trim());
    }
  };

  const mapCenter = selectedPlace?.location.lat ? selectedPlace.location : (userLocation || center);
  const quickCategories = [
    'Restaurantes perto de mim',
    'Cafés bem avaliados em Lisboa',
    'Hotéis no Porto',
    'Empresas de tecnologia em Lisboa',
  ];

  return (
    <div className="flex flex-col h-full bg-[#17181c] border-l border-[#2a2c32] text-neutral-100 overflow-hidden font-sans">
      {/* Clean Single-Line Header */}
      <div className="h-14 px-4 border-b border-[#2a2c32] bg-[#1a1b20] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">
              Google Maps &amp; Maps Grounding
            </h3>
            <p className="text-[11px] text-neutral-400 truncate tabular-nums">
              {places.length} {places.length === 1 ? 'local marcado' : 'locais marcados'}
              {query ? ` · ${query}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={isLocating}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#24262b] hover:bg-[#2f3239] text-xs text-neutral-200 border border-[#343740] transition-colors cursor-pointer whitespace-nowrap"
            title="Usar localização atual"
          >
            {isLocating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span className="hidden sm:inline">Perto de mim</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-[#272930] transition-colors cursor-pointer"
            title="Fechar mapa"
            aria-label="Fechar mapa"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Search & Grounding Bar (uses APIProvider context when key is ready) */}
      {apiKey ? (
        <APIProvider
          apiKey={apiKey}
          solutionChannel="GMP_aistudio_agent"
          language="pt"
          region="PT"
        >
          <div className="px-3.5 py-2.5 bg-[#1a1b20] border-b border-[#2a2c32] space-y-2 shrink-0">
            <InteractiveMapAutocomplete
              value={mapSearchInput}
              onChange={setMapSearchInput}
              onSearchSubmit={handleInteractiveMapSearch}
              onSelectAutocompletePlace={handleAutocompletePlacePicked}
              isSearching={isSearching}
            />

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {quickCategories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setMapSearchInput(cat);
                    void handleInteractiveMapSearch(cat);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#22242a] hover:bg-[#2c2f37] text-[11px] text-neutral-300 hover:text-white border border-[#2f323b] whitespace-nowrap transition-colors cursor-pointer shrink-0"
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Map Viewport (explicit height for CF2) */}
          <div className="h-64 sm:h-72 w-full relative shrink-0 bg-neutral-900 border-b border-[#2a2c32]">
            <GoogleMap
              defaultCenter={mapCenter}
              defaultZoom={13}
              mapId="DEMO_MAP_ID"
              gestureHandling="greedy"
              disableDefaultUI={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              <MapController
                center={mapCenter}
                selectedPlace={selectedPlace}
                hasActiveRoute={Boolean(activeRouteOrigin && selectedPlace)}
              />

              {activeRouteOrigin && selectedPlace && selectedPlace.location.lat !== 0 && (
                <RouteOverlay
                  origin={activeRouteOrigin}
                  destination={selectedPlace.location}
                  travelMode={travelMode}
                  onRouteComputed={setRouteDetails}
                  onRouteError={setRouteError}
                />
              )}

              {places.map((place) => {
                const isSelected = place.id === internalSelectedId;
                if (!place.location || place.location.lat === 0) return null;

                return (
                  <AdvancedMarker
                    key={place.id}
                    position={place.location}
                    onClick={() => handleSelect(place)}
                    title={place.name}
                  >
                    <Pin
                      background={isSelected ? '#059669' : '#374151'}
                      borderColor={isSelected ? '#10b981' : '#4b5563'}
                      glyphColor="#ffffff"
                      scale={isSelected ? 1.2 : 1.0}
                    />
                  </AdvancedMarker>
                );
              })}

              {selectedPlace && selectedPlace.location.lat !== 0 && (
                <InfoWindow
                  position={selectedPlace.location}
                  onCloseClick={() => setInternalSelectedId(null)}
                  headerContent={
                    <div className="text-xs font-bold text-neutral-900 truncate max-w-[180px]">
                      {selectedPlace.name}
                    </div>
                  }
                >
                  <div className="text-[11px] text-neutral-700 max-w-[200px] space-y-1 py-0.5">
                    <p className="line-clamp-2">{selectedPlace.formattedAddress}</p>
                    {selectedPlace.rating && (
                      <div className="flex items-center gap-1 text-amber-600 font-semibold tabular-nums">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                        <span>{selectedPlace.rating.toFixed(1)}</span>
                        {selectedPlace.userRatingsTotal && (
                          <span className="text-neutral-500 text-[10px]">
                            ({selectedPlace.userRatingsTotal})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </div>
        </APIProvider>
      ) : (
        <div className="h-56 w-full flex flex-col items-center justify-center bg-[#1a1b20] border-b border-[#2a2c32] px-6 text-center shrink-0">
          <Compass className="w-6 h-6 text-neutral-500 mb-2" />
          <p className="text-xs text-neutral-300 font-medium">A carregar chave do Google Maps Platform...</p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Verifica a configuração da chave nas definições do ambiente caso o mapa não carregue.
          </p>
        </div>
      )}

      {/* Selected Place Details + Interactive Route Builder */}
      {selectedPlace && (
        <div className="p-3.5 bg-[#1e2025] border-b border-[#2a2c32] space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-white leading-tight truncate">
                {selectedPlace.name}
              </h4>
              <div className="flex items-center gap-2 mt-1 text-xs text-neutral-400 flex-wrap tabular-nums">
                {selectedPlace.category && (
                  <span className="text-emerald-400 font-medium">{selectedPlace.category}</span>
                )}
                {selectedPlace.openNow !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={selectedPlace.openNow ? 'text-emerald-400' : 'text-rose-400'}>
                      {selectedPlace.openNow ? 'Aberto agora' : 'Fechado'}
                    </span>
                  </>
                )}
                {selectedPlace.rating && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {selectedPlace.rating.toFixed(1)}
                      {selectedPlace.userRatingsTotal ? ` (${selectedPlace.userRatingsTotal})` : ''}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1 text-xs text-neutral-300">
            <div className="flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{selectedPlace.formattedAddress}</span>
            </div>

            {selectedPlace.phoneNumber && (
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <a
                  href={`tel:${selectedPlace.phoneNumber}`}
                  className="hover:text-emerald-400 underline decoration-neutral-600"
                >
                  {selectedPlace.phoneNumber}
                </a>
              </div>
            )}

            {selectedPlace.weekdayHours && selectedPlace.weekdayHours.length > 0 && (
              <div className="flex items-start gap-2 text-neutral-400 text-[11px]">
                <Clock className="w-3.5 h-3.5 text-neutral-500 shrink-0 mt-0.5" />
                <span className="truncate">{selectedPlace.weekdayHours[0]}</span>
              </div>
            )}
          </div>

          {/* Interactive Actions Row */}
          <div className="flex items-center gap-2 pt-1 flex-wrap">
            <button
              type="button"
              onClick={() => setIsRoutingOpen(prev => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                isRoutingOpen || activeRouteOrigin
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#272930] hover:bg-[#32353e] text-neutral-200 border border-[#343740]'
              }`}
            >
              <RouteIcon className="w-3.5 h-3.5" />
              <span>Traçar Rota</span>
            </button>

            {selectedPlace.website && (
              <button
                type="button"
                onClick={() =>
                  onInvestigateWebsite
                    ? onInvestigateWebsite(selectedPlace.website!, selectedPlace.name)
                    : undefined
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#272930] hover:bg-[#32353e] text-neutral-200 text-xs font-medium border border-[#343740] transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                <span>Abrir Site</span>
              </button>
            )}

            {selectedPlace.directionsUrl && (
              <button
                type="button"
                onClick={() =>
                  onInvestigateWebsite
                    ? onInvestigateWebsite(selectedPlace.directionsUrl!, `${selectedPlace.name} · Maps`)
                    : undefined
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#272930] hover:bg-[#32353e] text-neutral-200 text-xs font-medium border border-[#343740] transition-colors cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                <span>Abrir no Navegador</span>
              </button>
            )}
          </div>

          {/* Interactive Route Calculator Panel */}
          {isRoutingOpen && (
            <form onSubmit={handleComputeRoute} className="pt-2.5 mt-2 border-t border-[#2a2c34] space-y-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={routeOriginInput}
                  onChange={e => setRouteOriginInput(e.target.value)}
                  placeholder="Origem (ex: Marquês de Pombal, Lisboa)"
                  className="flex-1 bg-[#17181c] border border-[#343740] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  Calcular
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {([
                    { mode: 'DRIVING' as const, label: 'Carro', Icon: Car },
                    { mode: 'WALKING' as const, label: 'A pé', Icon: Footprints },
                    { mode: 'TRANSIT' as const, label: 'Transporte', Icon: TrainFront },
                  ]).map(({ mode, label, Icon }) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTravelMode(mode)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                        travelMode === mode
                          ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-600/50'
                          : 'bg-[#24262b] text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {activeRouteOrigin && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRouteOrigin(null);
                      setRouteDetails(null);
                      setRouteError(null);
                    }}
                    className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                  >
                    Limpar rota
                  </button>
                )}
              </div>

              {routeDetails && (
                <div className="flex items-center gap-3 text-xs text-emerald-300 font-mono tabular-nums bg-emerald-950/30 border border-emerald-800/40 rounded-lg px-3 py-1.5">
                  <span>Distância: {(routeDetails.distanceMeters / 1000).toFixed(1)} km</span>
                  <span aria-hidden="true">·</span>
                  <span>Duração: {Math.max(1, Math.round(routeDetails.durationMillis / 60000))} min</span>
                </div>
              )}

              {routeError && (
                <p className="text-[11px] text-amber-300">{routeError}</p>
              )}
            </form>
          )}
        </div>
      )}

      {/* Scrollable Results: Maps Grounding Summary + Official Google Maps Links + Discovered Places */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#17181c]">
        {(groundedText || localMapSources.length > 0) && (
          <div className="p-3 rounded-xl bg-[#1e2025] border border-[#2c2e36] space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Maps Grounding · Fontes Google Maps</span>
            </div>

            {groundedText && (
              <p className="text-xs text-neutral-300 leading-relaxed whitespace-pre-wrap">
                {groundedText}
              </p>
            )}

            {localMapSources.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {localMapSources.map((src, idx) => (
                  <div
                    key={idx}
                    className="p-2 rounded-lg bg-[#17181c] border border-[#2a2c34] space-y-1"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onInvestigateWebsite
                          ? onInvestigateWebsite(src.uri, src.title)
                          : undefined
                      }
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 text-left cursor-pointer"
                    >
                      <span>{src.title}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                    {src.reviewSnippets && src.reviewSnippets.length > 0 && (
                      <p className="text-[11px] text-neutral-400 leading-snug">
                        “{src.reviewSnippets[0]}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {places.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-400">
            Pesquisa um local ou seleciona uma categoria acima para visualizar marcadores e rotas no Google Maps.
          </div>
        ) : (
          <div className="space-y-2">
            {places.map((place, idx) => {
              const isSelected = place.id === internalSelectedId;
              return (
                <div
                  key={place.id}
                  onClick={() => handleSelect(place)}
                  className={`p-3 rounded-xl cursor-pointer transition-colors border ${
                    isSelected
                      ? 'bg-[#22262e] border-emerald-600/60'
                      : 'bg-[#1e2025] border-[#2c2e36] hover:border-[#3c3f4a]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <h5 className="text-xs font-semibold text-white truncate">
                          {place.name}
                        </h5>
                      </div>
                      <p className="text-[11px] text-neutral-400 truncate mt-1">
                        {place.formattedAddress}
                      </p>
                    </div>

                    {place.rating && (
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-400 shrink-0 tabular-nums">
                        <Star className="w-3 h-3 fill-amber-400" />
                        <span>{place.rating.toFixed(1)}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
