'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as maplibregl from 'maplibre-gl';
import {
  Box,
  Compass,
  ExternalLink,
  Layers,
  Loader2,
  Maximize2,
  Navigation,
  Route as RouteIcon,
} from 'lucide-react';
import { RouteData, RouteLeg, RouteStop, toLngLatTuple } from '@/lib/routeSchema';
import { getDirectLegCoordinates, resolveLegPolyline } from '@/lib/osrm';

export type MapStyleKey = 'liberty' | 'positron' | 'dark';

export const MAP_STYLES: Record<
  MapStyleKey,
  { label: string; url: string; description: string }
> = {
  liberty: {
    label: 'Liberty',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    description: 'Detailed street & 3D buildings',
  },
  positron: {
    label: 'Light',
    url: 'https://tiles.openfreemap.org/styles/positron',
    description: 'Clean Positron light canvas',
  },
  dark: {
    label: 'Dark',
    url: 'https://tiles.openfreemap.org/styles/fiord',
    description: 'Dark slate commuter canvas',
  },
};

export interface FocusedTarget {
  type: 'leg' | 'stop';
  legId: string;
  stopIndex?: number;
  timestamp: number;
}

interface MapViewProps {
  route: RouteData;
  hiddenLegIds: Set<string>;
  hoveredLegId: string | null;
  selectedStopKey: string | null;
  focusedTarget: FocusedTarget | null;
  snapToRoads: boolean;
  onToggleSnapToRoads: () => void;
  mapStyle: MapStyleKey;
  onChangeMapStyle: (style: MapStyleKey) => void;
  is3DTilt: boolean;
  onToggle3DTilt: () => void;
  onSelectStop: (legId: string, stopIndex: number, stop: RouteStop) => void;
}

interface ResolvedLegGeometry {
  leg: RouteLeg;
  coordinates: [number, number][];
  source: 'direct' | 'custom-path' | 'osrm';
}

/**
 * Generates a crisp directional arrow icon (ImageData) for MapLibre line symbol layers
 */
function createArrowImageData(): ImageData {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new ImageData(size, size);
  }

  ctx.clearRect(0, 0, size, size);

  // Outer dark halo for contrast on any line color
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(7, 6);
  ctx.lineTo(25, 16);
  ctx.lineTo(7, 26);
  ctx.lineTo(12, 16);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Crisp white directional arrow fill
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Escapes HTML special characters for safe popup rendering
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function MapView({
  route,
  hiddenLegIds,
  hoveredLegId,
  selectedStopKey,
  focusedTarget,
  snapToRoads,
  onToggleSnapToRoads,
  mapStyle,
  onChangeMapStyle,
  is3DTilt,
  onToggle3DTilt,
  onSelectStop,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<
    Map<
      string,
      {
        marker: maplibregl.Marker;
        popup: maplibregl.Popup;
        stop: RouteStop;
        leg: RouteLeg;
        stopIndex: number;
        globalNumber: number;
      }
    >
  >(new Map());
  const currentStyleUrlRef = useRef<string>(MAP_STYLES[mapStyle].url);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [isSnappingLoading, setIsSnappingLoading] = useState(false);
  const [resolvedLegs, setResolvedLegs] = useState<ResolvedLegGeometry[]>([]);
  const [activePopupStop, setActivePopupStop] = useState<{
    legId: string;
    stopIndex: number;
    globalNumber: number;
    legName: string;
    legColor: string;
    stop: RouteStop;
  } | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  // Resolve polylines (direct or OSRM road-snapped) whenever route or snapToRoads changes
  useEffect(() => {
    let cancelled = false;

    const initialDirect: ResolvedLegGeometry[] = route.legs.map((leg) => ({
      leg,
      coordinates: getDirectLegCoordinates(leg),
      source: leg.path && leg.path.length >= 2 ? 'custom-path' : 'direct',
    }));

    queueMicrotask(() => {
      if (cancelled) return;
      setResolvedLegs(initialDirect);
      if (!snapToRoads) {
        setIsSnappingLoading(false);
      } else {
        setIsSnappingLoading(true);
      }
    });

    if (!snapToRoads) {
      return () => {
        cancelled = true;
      };
    }

    Promise.all(
      route.legs.map(async (leg) => {
        const res = await resolveLegPolyline(leg, true);
        return {
          leg,
          coordinates: res.coordinates,
          source: res.source,
        };
      })
    )
      .then((results) => {
        if (!cancelled) {
          setResolvedLegs(results);
          setIsSnappingLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsSnappingLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [route, snapToRoads]);

  // Fit bounds helper
  const fitRouteBounds = useCallback(
    (animate = true) => {
      const map = mapRef.current;
      if (!map) return;

      const visibleLegs = route.legs.filter((leg) => !hiddenLegIds.has(leg.id));
      const legsToMeasure = visibleLegs.length > 0 ? visibleLegs : route.legs;

      const bounds = new maplibregl.LngLatBounds();
      let hasPoints = false;

      for (const leg of legsToMeasure) {
        for (const stop of leg.stops) {
          bounds.extend(toLngLatTuple(stop));
          hasPoints = true;
        }
        if (leg.path) {
          for (const pt of leg.path) {
            bounds.extend(toLngLatTuple(pt));
            hasPoints = true;
          }
        }
      }

      if (hasPoints) {
        try {
          map.fitBounds(bounds, {
            padding: { top: 80, bottom: 90, left: 70, right: 70 },
            maxZoom: 15.5,
            duration: animate ? 850 : 0,
            pitch: is3DTilt ? 52 : 0,
            bearing: is3DTilt ? -15 : 0,
          });
        } catch {
          // Ignore fitBounds error on uninitialized viewport dimensions
        }
      }
    },
    [route, hiddenLegIds, is3DTilt]
  );

  // Initialize MapLibre instance on mount and clean up on unmount
  useEffect(() => {
    if (!containerRef.current) return;

    let mapInstance: maplibregl.Map | null = null;

    try {
      maplibregl.setWorkerUrl('/maplibre-gl-worker.js');
      mapInstance = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLES[mapStyle].url,
        center: [121.0278, 14.5504],
        zoom: 12.5,
        pitch: is3DTilt ? 52 : 0,
        bearing: is3DTilt ? -15 : 0,
        attributionControl: false,
      });

      mapInstance.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        'bottom-right'
      );
      mapInstance.addControl(
        new maplibregl.NavigationControl({
          visualizePitch: true,
          showCompass: true,
          showZoom: true,
        }),
        'bottom-right'
      );

      mapRef.current = mapInstance;
      currentStyleUrlRef.current = MAP_STYLES[mapStyle].url;

      mapInstance.on('load', () => {
        if (!mapInstance) return;
        if (!mapInstance.hasImage('route-arrow')) {
          mapInstance.addImage('route-arrow', createArrowImageData());
        }
        setIsMapLoaded(true);
      });

      mapInstance.on('style.load', () => {
        if (!mapInstance) return;
        if (!mapInstance.hasImage('route-arrow')) {
          mapInstance.addImage('route-arrow', createArrowImageData());
        }
        setIsMapLoaded(true);
      });

      mapInstance.on('error', () => {
        // Non-fatal tile/glyph warnings are ignored so map remains usable
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to initialize WebGL map view.';
      queueMicrotask(() => setMapError(msg));
    }

    const markersMap = markersRef.current;

    return () => {
      markersMap.forEach(({ marker, popup }) => {
        popup.remove();
        marker.remove();
      });
      markersMap.clear();

      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle style switching
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const targetUrl = MAP_STYLES[mapStyle].url;
    if (currentStyleUrlRef.current !== targetUrl) {
      currentStyleUrlRef.current = targetUrl;
      queueMicrotask(() => setIsMapLoaded(false));
      map.setStyle(targetUrl);
    }
  }, [mapStyle]);

  // Handle 3D Buildings pitch/tilt toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.easeTo({
      pitch: is3DTilt ? 52 : 0,
      bearing: is3DTilt ? -15 : 0,
      duration: 600,
    });
  }, [is3DTilt]);

  // Sync GeoJSON Sources and Layers for Route Polylines & Directional Arrows
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapLoaded) return;

    const walkFeatures: GeoJSON.Feature<GeoJSON.LineString>[] = [];
    const transitFeatures: GeoJSON.Feature<GeoJSON.LineString>[] = [];

    for (const item of resolvedLegs) {
      const { leg, coordinates } = item;
      if (hiddenLegIds.has(leg.id) || coordinates.length < 2) continue;

      const isHovered = hoveredLegId === leg.id;
      const isDimmed = hoveredLegId !== null && hoveredLegId !== leg.id;

      const feature: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {
          legId: leg.id,
          name: leg.name,
          color: leg.color,
          mode: leg.mode,
          width: isHovered ? 7 : 5,
          opacity: isDimmed ? 0.35 : 0.95,
        },
        geometry: {
          type: 'LineString',
          coordinates,
        },
      };

      if (leg.mode === 'walk') {
        walkFeatures.push(feature);
      } else {
        transitFeatures.push(feature);
      }
    }

    const transitGeoJson: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: 'FeatureCollection',
      features: transitFeatures,
    };

    const walkGeoJson: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: 'FeatureCollection',
      features: walkFeatures,
    };

    try {
      if (!map.hasImage('route-arrow')) {
        map.addImage('route-arrow', createArrowImageData());
      }

      // Transit / Drive solid lines source & layers
      const existingTransitSource = map.getSource(
        'routepaste-transit-source'
      ) as maplibregl.GeoJSONSource | undefined;

      if (existingTransitSource) {
        existingTransitSource.setData(transitGeoJson);
      } else {
        map.addSource('routepaste-transit-source', {
          type: 'geojson',
          data: transitGeoJson,
        });

        // Subtle outer casing for contrast against map roads
        map.addLayer({
          id: 'routepaste-transit-casing',
          type: 'line',
          source: 'routepaste-transit-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#0f172a',
            'line-width': ['+', ['get', 'width'], 3],
            'line-opacity': ['*', ['get', 'opacity'], 0.65],
          },
        });

        // Colored solid line
        map.addLayer({
          id: 'routepaste-transit-line',
          type: 'line',
          source: 'routepaste-transit-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['get', 'width'],
            'line-opacity': ['get', 'opacity'],
          },
        });

        // Directional arrows along transit/drive legs
        map.addLayer({
          id: 'routepaste-transit-arrows',
          type: 'symbol',
          source: 'routepaste-transit-source',
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 75,
            'icon-image': 'route-arrow',
            'icon-size': 0.55,
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
          paint: {
            'icon-opacity': ['get', 'opacity'],
          },
        });
      }

      // Walk dotted lines source & layers
      const existingWalkSource = map.getSource('routepaste-walk-source') as
        | maplibregl.GeoJSONSource
        | undefined;

      if (existingWalkSource) {
        existingWalkSource.setData(walkGeoJson);
      } else {
        map.addSource('routepaste-walk-source', {
          type: 'geojson',
          data: walkGeoJson,
        });

        map.addLayer({
          id: 'routepaste-walk-casing',
          type: 'line',
          source: 'routepaste-walk-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#0f172a',
            'line-width': ['+', ['get', 'width'], 2],
            'line-opacity': ['*', ['get', 'opacity'], 0.5],
          },
        });

        map.addLayer({
          id: 'routepaste-walk-line',
          type: 'line',
          source: 'routepaste-walk-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['get', 'width'],
            'line-opacity': ['get', 'opacity'],
            'line-dasharray': [1.5, 2.2],
          },
        });
      }
    } catch {
      // Style may still be mid-transition
    }
  }, [resolvedLegs, hiddenLegIds, hoveredLegId, isMapLoaded]);

  // Render numbered stop markers colored by leg with interactive popups
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clean up existing markers
    markersRef.current.forEach(({ marker, popup }) => {
      popup.remove();
      marker.remove();
    });
    markersRef.current.clear();

    let globalCounter = 0;

    route.legs.forEach((leg) => {
      const isHidden = hiddenLegIds.has(leg.id);

      leg.stops.forEach((stop, stopIdx) => {
        globalCounter++;
        const currentNumber = globalCounter;
        const stopKey = `${leg.id}:${stopIdx}`;

        if (isHidden) return;

        const isSelected = selectedStopKey === stopKey;
        const isLegHovered = hoveredLegId === leg.id;

        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute(
          'aria-label',
          `Stop ${currentNumber}: ${stop.name} (${leg.name})`
        );
        el.className =
          'group relative flex items-center justify-center rounded-full font-mono text-xs font-bold text-slate-950 transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer';
        el.style.width = isSelected || isLegHovered ? '32px' : '26px';
        el.style.height = isSelected || isLegHovered ? '32px' : '26px';
        el.style.backgroundColor = leg.color;
        el.style.border = isSelected
          ? '3px solid #ffffff'
          : '2px solid #0f172a';
        el.style.boxShadow = isSelected
          ? `0 0 0 3px ${leg.color}, 0 6px 16px rgba(0,0,0,0.45)`
          : '0 3px 8px rgba(15, 23, 42, 0.45)';
        el.style.zIndex = isSelected ? '30' : isLegHovered ? '20' : '10';
        el.textContent = String(currentNumber);

        const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${stop.lat},${stop.lng}`
        )}`;

        const popupHtml = `
          <div class="w-64 bg-slate-900 text-slate-100 p-3.5 text-left font-sans">
            <div class="flex items-center gap-2 mb-1.5">
              <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-mono font-bold text-slate-950 shrink-0" style="background-color: ${escapeHtml(
                leg.color
              )}">
                ${currentNumber}
              </span>
              <span class="text-[11px] font-medium text-slate-400 truncate">
                ${escapeHtml(leg.name)}
              </span>
            </div>
            <div class="text-sm font-semibold text-white leading-snug mb-1">
              ${escapeHtml(stop.name)}
            </div>
            ${
              stop.note
                ? `<div class="text-xs text-slate-300 leading-relaxed mb-2.5">${escapeHtml(
                    stop.note
                  )}</div>`
                : ''
            }
            <div class="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px]">
              <span class="font-mono tabular-nums text-slate-400">
                ${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}
              </span>
              <a
                href="${gmapsUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 font-medium text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline"
              >
                Open in Google Maps ↗
              </a>
            </div>
          </div>
        `;

        const popup = new maplibregl.Popup({
          offset: 18,
          closeButton: true,
          closeOnClick: false,
          maxWidth: '280px',
        }).setHTML(popupHtml);

        const marker = new maplibregl.Marker({
          element: el,
          anchor: 'center',
        })
          .setLngLat(toLngLatTuple(stop))
          .setPopup(popup)
          .addTo(map);

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          markersRef.current.forEach((entry, key) => {
            if (key !== stopKey) {
              entry.popup.remove();
            }
          });
          marker.togglePopup();
          setActivePopupStop({
            legId: leg.id,
            stopIndex: stopIdx,
            globalNumber: currentNumber,
            legName: leg.name,
            legColor: leg.color,
            stop,
          });
          onSelectStop(leg.id, stopIdx, stop);
        });

        markersRef.current.set(stopKey, {
          marker,
          popup,
          stop,
          leg,
          stopIndex: stopIdx,
          globalNumber: currentNumber,
        });
      });
    });
  }, [route, hiddenLegIds, hoveredLegId, selectedStopKey, onSelectStop]);

  // Auto-fit bounds whenever a new route is plotted or map finishes loading
  useEffect(() => {
    if (!isMapLoaded) return;
    queueMicrotask(() => setActivePopupStop(null));
    fitRouteBounds(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, isMapLoaded]);

  // Smooth flyTo / fitBounds when user clicks a leg or stop in the sidebar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedTarget) return;

    if (focusedTarget.type === 'stop' && focusedTarget.stopIndex !== undefined) {
      const stopKey = `${focusedTarget.legId}:${focusedTarget.stopIndex}`;
      const entry = markersRef.current.get(stopKey);
      if (entry) {
        markersRef.current.forEach((other, key) => {
          if (key !== stopKey) other.popup.remove();
        });

        map.flyTo({
          center: toLngLatTuple(entry.stop),
          zoom: Math.max(map.getZoom(), 15.2),
          pitch: is3DTilt ? 52 : 0,
          duration: 750,
          essential: true,
        });

        if (!entry.popup.isOpen()) {
          entry.marker.togglePopup();
        }
        queueMicrotask(() =>
          setActivePopupStop({
            legId: entry.leg.id,
            stopIndex: entry.stopIndex,
            globalNumber: entry.globalNumber,
            legName: entry.leg.name,
            legColor: entry.leg.color,
            stop: entry.stop,
          })
        );
      }
    } else if (focusedTarget.type === 'leg') {
      const leg = route.legs.find((l) => l.id === focusedTarget.legId);
      if (leg && leg.stops.length > 0) {
        const bounds = new maplibregl.LngLatBounds();
        leg.stops.forEach((s) => bounds.extend(toLngLatTuple(s)));
        if (leg.path) {
          leg.path.forEach((p) => bounds.extend(toLngLatTuple(p)));
        }
        try {
          map.fitBounds(bounds, {
            padding: { top: 90, bottom: 90, left: 90, right: 90 },
            maxZoom: 15.5,
            duration: 750,
          });
        } catch {
          // ignore
        }
      }
    }
  }, [focusedTarget, route, is3DTilt]);

  const totalStopsCount = route.legs.reduce(
    (acc, leg) => acc + leg.stops.length,
    0
  );

  return (
    <div
      className="relative w-full h-full bg-slate-950 select-none overflow-hidden"
      data-testid="map-view"
    >
      {/* MapLibre Canvas Mount Container */}
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label={`Interactive transit map for ${route.title}`}
      />

      {/* Top Floating Map Controls Bar */}
      <div className="absolute top-4 right-4 left-4 md:left-auto z-20 flex flex-wrap items-center justify-end gap-2 pointer-events-none">
        {/* Snap to Roads (OSRM) Toggle */}
        <button
          type="button"
          onClick={onToggleSnapToRoads}
          aria-pressed={snapToRoads}
          className={`pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 shadow-sm ${
            snapToRoads
              ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
              : 'bg-slate-900/90 text-slate-200 border-slate-700/80 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {isSnappingLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RouteIcon className="w-3.5 h-3.5" />
          )}
          <span>{snapToRoads ? 'Road-Snapped (OSRM)' : 'Snap to Roads'}</span>
        </button>

        {/* 3D Buildings Tilt Toggle */}
        <button
          type="button"
          onClick={onToggle3DTilt}
          aria-pressed={is3DTilt}
          className={`pointer-events-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 shadow-sm ${
            is3DTilt
              ? 'bg-indigo-500 text-white border-indigo-400'
              : 'bg-slate-900/90 text-slate-200 border-slate-700/80 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Box className="w-3.5 h-3.5" />
          <span>3D Tilt</span>
        </button>

        {/* Map Style Switcher Segmented Control */}
        <div
          className="pointer-events-auto inline-flex items-center p-1 rounded-lg bg-slate-900/90 border border-slate-700/80 shadow-sm"
          role="group"
          aria-label="Map tile style switcher"
        >
          <Layers className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1.5 shrink-0" />
          {(Object.keys(MAP_STYLES) as MapStyleKey[]).map((key) => {
            const active = mapStyle === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onChangeMapStyle(key)}
                aria-pressed={active}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-100 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {MAP_STYLES[key].label}
              </button>
            );
          })}
        </div>

        {/* Fit Route Bounds Button */}
        <button
          type="button"
          onClick={() => fitRouteBounds(true)}
          title="Fit map to entire route"
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900/90 text-slate-200 border border-slate-700/80 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 shadow-sm"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fit Route</span>
        </button>
      </div>

      {/* Bottom-Left Active Stop Inspector Card & Legend */}
      <div className="hidden md:flex flex-col gap-2.5 absolute bottom-5 left-5 z-20 max-w-sm pointer-events-none">
        {activePopupStop && (
          <div className="pointer-events-auto bg-slate-900/95 border border-slate-700/80 rounded-xl p-3.5 shadow-lg text-slate-100">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-mono font-bold text-slate-950 shrink-0"
                  style={{ backgroundColor: activePopupStop.legColor }}
                >
                  {activePopupStop.globalNumber}
                </span>
                <span className="text-xs font-medium text-slate-400 truncate">
                  {activePopupStop.legName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActivePopupStop(null)}
                className="text-xs text-slate-400 hover:text-white px-1"
                aria-label="Close selected stop card"
              >
                ✕
              </button>
            </div>
            <h4 className="text-sm font-semibold text-white mb-1">
              {activePopupStop.stop.name}
            </h4>
            {activePopupStop.stop.note && (
              <p className="text-xs text-slate-300 mb-2 leading-relaxed">
                {activePopupStop.stop.note}
              </p>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
              <span className="font-mono tabular-nums text-slate-400">
                {activePopupStop.stop.lat.toFixed(4)},{' '}
                {activePopupStop.stop.lng.toFixed(4)}
              </span>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${activePopupStop.stop.lat},${activePopupStop.stop.lng}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-sky-400 hover:text-sky-300"
              >
                <span>Open in Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {/* Compact Line Style Legend */}
        <div className="pointer-events-auto inline-flex items-center gap-3.5 px-3.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300 shadow-sm whitespace-nowrap">
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-block w-5 h-1 rounded-full bg-sky-400" />
            <span>Transit / Drive</span>
          </div>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-block w-5 border-b-2 border-dashed border-purple-400" />
            <span>Walk</span>
          </div>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-400 shrink-0">
            {route.legs.length} {route.legs.length === 1 ? 'leg' : 'legs'} /{' '}
            {totalStopsCount} stops
          </span>
        </div>
      </div>

      {/* Fallback Banner only if WebGL Context completely fails */}
      {mapError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 z-30">
          <div className="max-w-md bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
            <Compass className="w-8 h-8 text-sky-400 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-white mb-1">
              Interactive Map Overview
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              {mapError} All route coordinates and Google Maps deep links remain
              accessible in the timeline panel.
            </p>
            <div className="text-left space-y-2 max-h-60 overflow-y-auto border-t border-slate-800 pt-3">
              {route.legs.map((leg) =>
                leg.stops.map((stop, sIdx) => (
                  <div
                    key={`${leg.id}-${sIdx}`}
                    className="flex items-center justify-between text-xs py-1"
                  >
                    <span className="text-slate-200 font-medium truncate mr-2">
                      {stop.name}
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sky-400 hover:underline shrink-0 font-mono"
                    >
                      <Navigation className="w-3 h-3" />
                      {stop.lat.toFixed(4)}, {stop.lng.toFixed(4)}
                    </a>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
