import { Coordinate, RouteLeg, TransportMode, toLngLatTuple } from './routeSchema';

const osrmCache = new Map<string, [number, number][]>();

/**
 * Maps a RouteLeg mode to OSRM routing profile ('foot' or 'driving')
 */
export function getOsrmProfile(mode: TransportMode): 'foot' | 'driving' {
  return mode === 'walk' ? 'foot' : 'driving';
}

/**
 * Returns the fallback direct coordinates ([lng, lat][]) for a leg
 * using `leg.path` if provided and non-empty, otherwise connecting `leg.stops` in order.
 */
export function getDirectLegCoordinates(leg: RouteLeg): [number, number][] {
  if (leg.path && leg.path.length >= 2) {
    return leg.path.map(toLngLatTuple);
  }
  return leg.stops.map(toLngLatTuple);
}

export const DETAILED_PATH_THRESHOLD = 15;

/**
 * Determines whether a leg already has a dense custom path (15+ waypoints).
 * Sparse LLM paths (2-14 waypoints) will still be snapped via OSRM when Snap-to-Roads is enabled.
 */
export function hasDetailedCustomPath(leg: RouteLeg): boolean {
  return Boolean(leg.path && leg.path.length >= DETAILED_PATH_THRESHOLD);
}

/**
 * Queries the public OSRM API (`https://router.project-osrm.org/route/v1/{driving|foot}/...`)
 * to snap sparse stop coordinates to roads.
 * Automatically falls back to direct lines if OSRM is unreachable, times out, or if
 * the leg already provides detailed `path` coordinates.
 */
export async function resolveLegPolyline(
  leg: RouteLeg,
  snapToRoads: boolean,
  timeoutMs = 4500
): Promise<{
  coordinates: [number, number][];
  source: 'direct' | 'custom-path' | 'osrm';
}> {
  // If snapToRoads is off, use custom path if present, otherwise direct stops
  if (!snapToRoads) {
    return {
      coordinates: getDirectLegCoordinates(leg),
      source: leg.path && leg.path.length >= 2 ? 'custom-path' : 'direct',
    };
  }

  // If the leg already provides detailed path coordinates (more waypoints than stops),
  // respect the detailed path unless the user's leg only has sparse stops.
  //Wait: what if the user turns on "Snap to Roads" on a route where path is omitted or sparse,
  // OR even wants to snap the waypoints? Let's check the prompt instructions:
  // "Include a 'Snap to Roads' toggle that uses the free public OSRM API
  // (`https://router.project-osrm.org/route/v1/{driving|foot}/...`) to turn sparse LLM stop
  // coordinates into road-following polylines. Automatically fall back to direct lines if OSRM
  // is unreachable or if the leg provides detailed `path` coordinates."
  if (hasDetailedCustomPath(leg)) {
    return {
      coordinates: getDirectLegCoordinates(leg),
      source: 'custom-path',
    };
  }

  const waypoints: Coordinate[] =
    leg.path && leg.path.length >= 2 ? leg.path : leg.stops;

  if (waypoints.length < 2) {
    return {
      coordinates: getDirectLegCoordinates(leg),
      source: 'direct',
    };
  }

  const profile = getOsrmProfile(leg.mode);
  const coordString = waypoints
    .map((pt) => `${pt.lng.toFixed(6)},${pt.lat.toFixed(6)}`)
    .join(';');

  const cacheKey = `${profile}:${coordString}`;
  const cached = osrmCache.get(cacheKey);
  if (cached) {
    return {
      coordinates: cached,
      source: 'osrm',
    };
  }

  const url = `https://router.project-osrm.org/route/v1/${profile}/${coordString}?overview=full&geometries=geojson`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return {
        coordinates: getDirectLegCoordinates(leg),
        source: 'direct',
      };
    }

    const json = await response.json();
    const geometryCoords = json?.routes?.[0]?.geometry?.coordinates;

    if (
      Array.isArray(geometryCoords) &&
      geometryCoords.length >= 2 &&
      Array.isArray(geometryCoords[0])
    ) {
      const snappedCoords = geometryCoords as [number, number][];
      osrmCache.set(cacheKey, snappedCoords);
      return {
        coordinates: snappedCoords,
        source: 'osrm',
      };
    }

    return {
      coordinates: getDirectLegCoordinates(leg),
      source: 'direct',
    };
  } catch {
    // Fallback cleanly if OSRM is unreachable or timed out
    return {
      coordinates: getDirectLegCoordinates(leg),
      source: 'direct',
    };
  } finally {
    clearTimeout(timer);
  }
}
