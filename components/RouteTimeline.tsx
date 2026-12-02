'use client';

import React from 'react';
import {
  Bus,
  Car,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  EyeOff,
  Footprints,
  History,
  MapPin,
  Navigation,
  TrainFront,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  RouteData,
  RouteLeg,
  RouteStop,
  SavedRouteItem,
  TransportMode,
} from '@/lib/routeSchema';

interface RouteTimelineProps {
  route: RouteData;
  savedRoutes: SavedRouteItem[];
  activeRouteId: string;
  onSelectSavedRoute: (id: string) => void;
  onDeleteSavedRoute: (id: string) => void;
  hiddenLegIds: Set<string>;
  onToggleLegVisibility: (legId: string) => void;
  onShowAllLegs: () => void;
  hoveredLegId: string | null;
  onHoverLeg: (legId: string | null) => void;
  selectedStopKey: string | null;
  onFocusLeg: (leg: RouteLeg) => void;
  onSelectStop: (legId: string, stopIndex: number, stop: RouteStop) => void;
  onOpenPasteModal: () => void;
}

const MODE_LABELS: Record<TransportMode, string> = {
  walk: 'Walk',
  bus: 'Bus',
  train: 'Train',
  jeepney: 'Jeepney',
  drive: 'Drive',
  other: 'Transit',
};

function ModeIcon({
  mode,
  className = 'w-4 h-4',
}: {
  mode: TransportMode;
  className?: string;
}) {
  switch (mode) {
    case 'walk':
      return <Footprints className={className} />;
    case 'bus':
      return <Bus className={className} />;
    case 'train':
      return <TrainFront className={className} />;
    case 'jeepney':
      return <Truck className={className} />;
    case 'drive':
      return <Car className={className} />;
    case 'other':
    default:
      return <Compass className={className} />;
  }
}

export default function RouteTimeline({
  route,
  savedRoutes,
  activeRouteId,
  onSelectSavedRoute,
  onDeleteSavedRoute,
  hiddenLegIds,
  onToggleLegVisibility,
  onShowAllLegs,
  hoveredLegId,
  onHoverLeg,
  selectedStopKey,
  onFocusLeg,
  onSelectStop,
  onOpenPasteModal,
}: RouteTimelineProps) {
  // Compute starting global stop number for each leg so numbers match MapView markers
  const legStartNumbers: number[] = [];
  let runningCount = 1;
  for (const leg of route.legs) {
    legStartNumbers.push(runningCount);
    runningCount += leg.stops.length;
  }
  const totalStops = runningCount - 1;

  return (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      {/* Saved History Switcher Section */}
      <div className="p-4 border-b border-slate-800 bg-slate-950/50">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <History className="w-3.5 h-3.5 text-slate-400" />
            <span>Saved Routes History</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{savedRoutes.length}</span>
          </div>
          <button
            type="button"
            onClick={onOpenPasteModal}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
          >
            + Paste New JSON
          </button>
        </div>

        {/* Saved Route List */}
        <div
          className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5"
          role="list"
          aria-label="Saved routes"
        >
          {savedRoutes.map((item) => {
            const isActive = item.id === activeRouteId;
            return (
              <div
                key={item.id}
                role="listitem"
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors ${
                  isActive
                    ? 'bg-slate-800/90 border-sky-500/60 text-white'
                    : 'bg-slate-900/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/50 hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSavedRoute(item.id)}
                  className="flex-1 text-left truncate font-medium focus:outline-none"
                >
                  <span>{item.data.title}</span>
                  <span className="ml-2 text-[11px] font-normal text-slate-400 font-mono tabular-nums">
                    {item.data.legs.length}L
                  </span>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.isBuiltIn ? (
                    <span className="text-[11px] text-slate-400">Sample</span>
                  ) : null}
                  {savedRoutes.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSavedRoute(item.id);
                      }}
                      aria-label={`Delete saved route ${item.data.title}`}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                      title="Delete route from history"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Route Header & Summary Metrics */}
      <div className="p-4 border-b border-slate-800">
        <h2 className="text-lg font-bold tracking-tight text-white leading-snug mb-1">
          {route.title}
        </h2>
        {route.summary && (
          <p className="text-xs text-slate-300 leading-relaxed mb-3.5">
            {route.summary}
          </p>
        )}

        {/* Structured Metric Strip (Tabular Numerals, No Pill Badges) */}
        <div className="grid grid-cols-3 gap-1.5 pt-3 border-t border-slate-800/90 text-xs">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-0.5">
              <Clock className="w-3 h-3 text-sky-400 shrink-0" />
              <span>Est. Time</span>
            </div>
            <div className="font-mono tabular-nums text-xs font-semibold text-slate-100 whitespace-nowrap">
              {route.totalEstimatedTime || 'N/A'}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-0.5">
              <Wallet className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>Est. Fare</span>
            </div>
            <div className="font-mono tabular-nums text-xs font-semibold text-slate-100 whitespace-nowrap">
              {route.estimatedFare || 'N/A'}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-0.5">
              <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Segments</span>
            </div>
            <div className="font-mono tabular-nums text-xs font-semibold text-slate-100 whitespace-nowrap">
              {route.legs.length} legs · {totalStops} stops
            </div>
          </div>
        </div>
      </div>

      {/* Section Header for Legs + Show All Reset */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-950/30 text-xs">
        <span className="font-semibold text-slate-300">
          Step-by-Step Commute Legs
        </span>
        {hiddenLegIds.size > 0 && (
          <button
            type="button"
            onClick={onShowAllLegs}
            className="text-sky-400 hover:text-sky-300 font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Show all ({hiddenLegIds.size} hidden)
          </button>
        )}
      </div>

      {/* Scrollable Legs & Stops Timeline */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {route.legs.map((leg, legIdx) => {
          const isHidden = hiddenLegIds.has(leg.id);
          const isHovered = hoveredLegId === leg.id;
          const startNumber = legStartNumbers[legIdx];

          return (
            <section
              key={`${leg.id}-${legIdx}`}
              onMouseEnter={() => onHoverLeg(leg.id)}
              onMouseLeave={() => onHoverLeg(null)}
              aria-label={`Leg ${legIdx + 1}: ${leg.name}`}
              className={`rounded-xl border transition-colors ${
                isHidden
                  ? 'bg-slate-900/40 border-slate-800/60 opacity-60'
                  : isHovered
                  ? 'bg-slate-800/60 border-slate-700'
                  : 'bg-slate-900/90 border-slate-800'
              }`}
            >
              {/* Leg Header */}
              <div className="flex items-start justify-between gap-2 p-3.5 border-b border-slate-800/80">
                <button
                  type="button"
                  onClick={() => onFocusLeg(leg)}
                  className="flex-1 text-left group focus:outline-none"
                >
                  {/* Unboxed Metadata Kicker with Color Swatch and Mode */}
                  <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                    <span
                      className="inline-block w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: leg.color }}
                    />
                    <span className="font-mono tabular-nums font-medium text-slate-300">
                      0{legIdx + 1}.
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-slate-200">
                      <ModeIcon mode={leg.mode} className="w-3.5 h-3.5" />
                      {MODE_LABELS[leg.mode]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {leg.stops.length} stops
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-white group-hover:text-sky-300 transition-colors leading-snug">
                    {leg.name}
                  </h3>
                </button>

                {/* Toggle Leg Visibility Button */}
                <button
                  type="button"
                  onClick={() => onToggleLegVisibility(leg.id)}
                  aria-label={
                    isHidden
                      ? `Show ${leg.name} on map`
                      : `Hide ${leg.name} on map`
                  }
                  aria-pressed={!isHidden}
                  title={isHidden ? 'Show leg on map' : 'Hide leg on map'}
                  className={`p-1.5 rounded-lg border text-xs transition-colors shrink-0 ${
                    isHidden
                      ? 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                      : 'bg-slate-800/80 border-slate-700/80 text-slate-200 hover:text-white'
                  }`}
                >
                  {isHidden ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {/* Instructions */}
              {leg.instructions && (
                <div className="px-3.5 py-2.5 text-xs text-slate-300 leading-relaxed border-b border-slate-800/60 bg-slate-950/25">
                  {leg.instructions}
                </div>
              )}

              {/* Ordered Stops List */}
              <div className="p-3 space-y-1">
                {leg.stops.map((stop, stopIdx) => {
                  const globalNum = startNumber + stopIdx;
                  const stopKey = `${leg.id}:${stopIdx}`;
                  const isStopSelected = selectedStopKey === stopKey;
                  const isLastStop = stopIdx === leg.stops.length - 1;
                  const gmapsLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    `${stop.lat},${stop.lng}`
                  )}`;

                  return (
                    <div key={stopKey} className="relative flex items-start gap-3">
                      {/* Vertical Timeline Connector Line */}
                      {!isLastStop && (
                        <div
                          className="absolute left-[11px] top-6 bottom-[-8px] w-0.5"
                          style={{
                            backgroundColor:
                              leg.mode === 'walk' ? 'transparent' : leg.color,
                            borderLeft:
                              leg.mode === 'walk'
                                ? `2px dashed ${leg.color}`
                                : undefined,
                            opacity: 0.45,
                          }}
                          aria-hidden="true"
                        />
                      )}

                      {/* Stop Number Circle */}
                      <button
                        type="button"
                        onClick={() => onSelectStop(leg.id, stopIdx, stop)}
                        aria-label={`Focus stop ${globalNum}: ${stop.name}`}
                        className="relative z-10 mt-1 flex items-center justify-center w-6 h-6 rounded-full font-mono tabular-nums text-[11px] font-bold text-slate-950 shrink-0 transition-transform hover:scale-105 focus:outline-none"
                        style={{
                          backgroundColor: leg.color,
                          boxShadow: isStopSelected
                            ? `0 0 0 2px #0f172a, 0 0 0 4px ${leg.color}`
                            : undefined,
                        }}
                      >
                        {globalNum}
                      </button>

                      {/* Stop Details Card Button */}
                      <div
                        className={`flex-1 min-w-0 rounded-lg p-2 transition-colors ${
                          isStopSelected
                            ? 'bg-slate-800 text-white'
                            : 'hover:bg-slate-800/50 text-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectStop(leg.id, stopIdx, stop)}
                            className="text-left flex-1 min-w-0 focus:outline-none"
                          >
                            <div className="text-xs font-semibold text-white leading-snug">
                              {stop.name}
                            </div>
                            {stop.note && (
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-normal">
                                {stop.note}
                              </div>
                            )}
                          </button>

                          <a
                            href={gmapsLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${stop.name} in Google Maps`}
                            title="Open in Google Maps"
                            className="p-1 text-slate-400 hover:text-sky-400 transition-colors shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>

                        <div className="flex items-center gap-2 mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                          <Navigation className="w-2.5 h-2.5 inline shrink-0" />
                          <span>
                            {stop.lat.toFixed(4)}, {stop.lng.toFixed(4)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
