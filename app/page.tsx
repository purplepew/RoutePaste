'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
} from 'lucide-react';
import {
  BUILTIN_SAMPLE_ROUTES,
  LLM_PROMPT_TEMPLATE,
  RouteData,
  RouteLeg,
  RouteStop,
  SavedRouteItem,
} from '@/lib/routeSchema';
import RouteTimeline from '@/components/RouteTimeline';
import RouteInputModal from '@/components/RouteInputModal';
import type { FocusedTarget, MapStyleKey } from '@/components/MapView';

const MapView = dynamic(() => import('@/components/MapView'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-400 text-xs font-mono">
      Initializing OpenFreeMap Vector Canvas...
    </div>
  ),
});

const STORAGE_KEY = 'routepaste_saved_routes_v1';

export default function RoutePasteApp() {
  const [savedRoutes, setSavedRoutes] = useState<SavedRouteItem[]>(
    BUILTIN_SAMPLE_ROUTES
  );
  const [activeRouteId, setActiveRouteId] = useState<string>(
    BUILTIN_SAMPLE_ROUTES[0].id
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [mobileSheetState, setMobileSheetState] = useState<
    'minimized' | 'half' | 'expanded'
  >('half');
  const [isPasteModalOpen, setIsPasteModalOpen] = useState<boolean>(false);
  const [promptCopied, setPromptCopied] = useState<boolean>(false);

  // Map & Route Interaction State
  const [hiddenLegIds, setHiddenLegIds] = useState<Set<string>>(new Set());
  const [hoveredLegId, setHoveredLegId] = useState<string | null>(null);
  const [selectedStopKey, setSelectedStopKey] = useState<string | null>(null);
  const [focusedTarget, setFocusedTarget] = useState<FocusedTarget | null>(
    null
  );
  const [snapToRoads, setSnapToRoads] = useState<boolean>(false);
  const [mapStyle, setMapStyle] = useState<MapStyleKey>('liberty');
  const [is3DTilt, setIs3DTilt] = useState<boolean>(false);

  // Load saved routes from localStorage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedRouteItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          queueMicrotask(() => {
            setSavedRoutes(parsed);
            setActiveRouteId(parsed[0].id);
          });
        }
      }
    } catch {
      // Fallback to BUILTIN_SAMPLE_ROUTES
    }
  }, []);

  // Save helper
  const persistRoutes = useCallback((nextRoutes: SavedRouteItem[]) => {
    setSavedRoutes(nextRoutes);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRoutes));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const activeRouteItem =
    savedRoutes.find((r) => r.id === activeRouteId) ?? savedRoutes[0];
  const activeRoute: RouteData =
    activeRouteItem?.data ?? BUILTIN_SAMPLE_ROUTES[0].data;

  const handleSelectSavedRoute = useCallback((id: string) => {
    setActiveRouteId(id);
    setHiddenLegIds(new Set());
    setSelectedStopKey(null);
    setHoveredLegId(null);
    setFocusedTarget(null);
  }, []);

  const handleDeleteSavedRoute = useCallback(
    (id: string) => {
      const filtered = savedRoutes.filter((r) => r.id !== id);
      const nextList =
        filtered.length > 0 ? filtered : BUILTIN_SAMPLE_ROUTES;
      persistRoutes(nextList);
      if (activeRouteId === id) {
        setActiveRouteId(nextList[0].id);
        setHiddenLegIds(new Set());
        setSelectedStopKey(null);
      }
    },
    [savedRoutes, activeRouteId, persistRoutes]
  );

  const handleResetSamples = useCallback(() => {
    persistRoutes(BUILTIN_SAMPLE_ROUTES);
    setActiveRouteId(BUILTIN_SAMPLE_ROUTES[0].id);
    setHiddenLegIds(new Set());
    setSelectedStopKey(null);
    setFocusedTarget(null);
  }, [persistRoutes]);

  const handleRouteParsed = useCallback(
    (newRoute: RouteData) => {
      const newId = `route-${Date.now()}`;
      const newItem: SavedRouteItem = {
        id: newId,
        createdAt: new Date().toISOString(),
        isBuiltIn: false,
        data: newRoute,
      };
      const updated = [newItem, ...savedRoutes];
      persistRoutes(updated);
      setActiveRouteId(newId);
      setHiddenLegIds(new Set());
      setSelectedStopKey(null);
      setHoveredLegId(null);
      setFocusedTarget(null);
    },
    [savedRoutes, persistRoutes]
  );

  const handleCopyPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(LLM_PROMPT_TEMPLATE);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2500);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = LLM_PROMPT_TEMPLATE;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2500);
    }
  }, []);

  const handleToggleLegVisibility = useCallback((legId: string) => {
    setHiddenLegIds((prev) => {
      const next = new Set(prev);
      if (next.has(legId)) {
        next.delete(legId);
      } else {
        next.add(legId);
      }
      return next;
    });
  }, []);

  const handleShowAllLegs = useCallback(() => {
    setHiddenLegIds(new Set());
  }, []);

  const handleFocusLeg = useCallback((leg: RouteLeg) => {
    setHiddenLegIds((prev) => {
      if (!prev.has(leg.id)) return prev;
      const next = new Set(prev);
      next.delete(leg.id);
      return next;
    });
    setFocusedTarget({
      type: 'leg',
      legId: leg.id,
      timestamp: Date.now(),
    });
  }, []);

  const handleSelectStop = useCallback(
    (legId: string, stopIndex: number, _stop: RouteStop) => {
      const key = `${legId}:${stopIndex}`;
      setSelectedStopKey(key);
      setHiddenLegIds((prev) => {
        if (!prev.has(legId)) return prev;
        const next = new Set(prev);
        next.delete(legId);
        return next;
      });
      setFocusedTarget({
        type: 'stop',
        legId,
        stopIndex,
        timestamp: Date.now(),
      });
    },
    []
  );

  const cycleMobileSheet = () => {
    setMobileSheetState((prev) => {
      if (prev === 'minimized') return 'half';
      if (prev === 'half') return 'expanded';
      return 'minimized';
    });
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Top Bar Contract: Zone 1 (Single wordmark) — Zone 2 (Clean single-line links/actions) — Zone 3 (Primary CTA) */}
      <header className="flex items-center justify-between gap-2 md:gap-8 px-3 md:px-6 h-14 border-b border-slate-800 bg-slate-950 z-30 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleSelectSavedRoute(savedRoutes[0].id);
          }}
          className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          RoutePaste
        </a>

        {/* Zone 2: Concise single-line navigation / sample route switches */}
        <nav
          className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300"
          aria-label="Quick Actions"
        >
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isSidebarCollapsed ? (
              <>
                <PanelLeftOpen className="w-3.5 h-3.5 text-sky-400" />
                <span>Show Panel</span>
              </>
            ) : (
              <>
                <PanelLeftClose className="w-3.5 h-3.5 text-slate-400" />
                <span>Hide Panel</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {promptCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">LLM Prompt Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-sky-400" />
                <span>Copy LLM Prompt</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleResetSamples}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span>Restore Samples</span>
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 whitespace-nowrap shrink-0"
          >
            {promptCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-sky-400" />
                <span>Copy Prompt</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsPasteModalOpen(true)}
            className="inline-flex items-center gap-1.5 md:gap-2 px-3 md:px-3.5 py-1.5 md:py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 shadow-xs"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Paste LLM Output</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Container: Desktop 400px Left Sidebar + Full-Height Map; Mobile Fullscreen Map + Bottom Sheet */}
      <main className="relative flex-1 flex overflow-hidden">
        {/* Desktop Collapsible 400px Sidebar */}
        <aside
          aria-label="Route timeline sidebar"
          className={`hidden md:flex flex-col h-full border-r border-slate-800 bg-slate-900 shrink-0 transition-all duration-200 overflow-hidden ${
            isSidebarCollapsed ? 'w-0 border-r-0' : 'w-[400px]'
          }`}
        >
          <div className="w-[400px] h-full flex flex-col">
            <RouteTimeline
              route={activeRoute}
              savedRoutes={savedRoutes}
              activeRouteId={activeRouteItem?.id ?? ''}
              onSelectSavedRoute={handleSelectSavedRoute}
              onDeleteSavedRoute={handleDeleteSavedRoute}
              hiddenLegIds={hiddenLegIds}
              onToggleLegVisibility={handleToggleLegVisibility}
              onShowAllLegs={handleShowAllLegs}
              hoveredLegId={hoveredLegId}
              onHoverLeg={setHoveredLegId}
              selectedStopKey={selectedStopKey}
              onFocusLeg={handleFocusLeg}
              onSelectStop={handleSelectStop}
              onOpenPasteModal={() => setIsPasteModalOpen(true)}
            />
          </div>
        </aside>

        {/* Floating Expand Button when Desktop Sidebar is Collapsed */}
        {isSidebarCollapsed && (
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed(false)}
            aria-label="Expand route sidebar"
            className="hidden md:inline-flex items-center gap-2 absolute top-4 left-4 z-20 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900/95 text-slate-100 border border-slate-700/80 hover:bg-slate-800 shadow-md transition-colors whitespace-nowrap shrink-0"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 text-sky-400" />
            <span>Open Route Steps ({activeRoute.title})</span>
          </button>
        )}

        {/* Map Viewport */}
        <div className="flex-1 h-full relative">
          <MapView
            route={activeRoute}
            hiddenLegIds={hiddenLegIds}
            hoveredLegId={hoveredLegId}
            selectedStopKey={selectedStopKey}
            focusedTarget={focusedTarget}
            snapToRoads={snapToRoads}
            onToggleSnapToRoads={() => setSnapToRoads((prev) => !prev)}
            mapStyle={mapStyle}
            onChangeMapStyle={setMapStyle}
            is3DTilt={is3DTilt}
            onToggle3DTilt={() => setIs3DTilt((prev) => !prev)}
            onSelectStop={handleSelectStop}
          />
        </div>

        {/* Mobile Bottom Sheet Drawer */}
        <section
          aria-label="Mobile route timeline bottom sheet"
          className={`md:hidden fixed inset-x-0 bottom-0 z-30 bg-slate-900 border-t border-slate-700/80 rounded-t-2xl shadow-2xl flex flex-col transition-all duration-200 ${
            mobileSheetState === 'expanded'
              ? 'h-[82vh]'
              : mobileSheetState === 'half'
              ? 'h-[46vh]'
              : 'h-14'
          }`}
        >
          {/* Draggable / Toggleable Handle Bar */}
          <button
            type="button"
            onClick={cycleMobileSheet}
            aria-label="Toggle mobile route steps sheet size"
            className="w-full px-4 py-2.5 flex items-center justify-between border-b border-slate-800 bg-slate-950/80 rounded-t-2xl text-left shrink-0"
          >
            <div className="min-w-0 pr-2">
              <div className="w-8 h-1 bg-slate-700 rounded-full mx-auto mb-1.5" />
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-white truncate">
                  {activeRoute.title}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-mono tabular-nums text-sky-400 shrink-0">
                  {activeRoute.totalEstimatedTime}
                </span>
              </div>
            </div>
            <div className="p-1 text-slate-400 shrink-0">
              {mobileSheetState === 'expanded' ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </div>
          </button>

          {/* Bottom Sheet Content */}
          {mobileSheetState !== 'minimized' && (
            <div className="flex-1 overflow-hidden">
              <RouteTimeline
                route={activeRoute}
                savedRoutes={savedRoutes}
                activeRouteId={activeRouteItem?.id ?? ''}
                onSelectSavedRoute={handleSelectSavedRoute}
                onDeleteSavedRoute={handleDeleteSavedRoute}
                hiddenLegIds={hiddenLegIds}
                onToggleLegVisibility={handleToggleLegVisibility}
                onShowAllLegs={handleShowAllLegs}
                hoveredLegId={hoveredLegId}
                onHoverLeg={setHoveredLegId}
                selectedStopKey={selectedStopKey}
                onFocusLeg={handleFocusLeg}
                onSelectStop={handleSelectStop}
                onOpenPasteModal={() => setIsPasteModalOpen(true)}
              />
            </div>
          )}
        </section>
      </main>

      {/* Paste LLM Output Modal */}
      <RouteInputModal
        isOpen={isPasteModalOpen}
        onClose={() => setIsPasteModalOpen(false)}
        onRouteParsed={handleRouteParsed}
        onCopyPrompt={handleCopyPrompt}
        promptCopied={promptCopied}
      />
    </div>
  );
}
