import { z } from 'zod';

export const TransportModeSchema = z.enum([
  'walk',
  'bus',
  'train',
  'jeepney',
  'drive',
  'other',
]);

export type TransportMode = z.infer<typeof TransportModeSchema>;

export const CoordinateSchema = z.object({
  lat: z
    .number({ message: 'Latitude (lat) must be a valid number' })
    .min(-90, 'Latitude must be between -90 and 90 degrees')
    .max(90, 'Latitude must be between -90 and 90 degrees'),
  lng: z
    .number({ message: 'Longitude (lng) must be a valid number' })
    .min(-180, 'Longitude must be between -180 and 180 degrees')
    .max(180, 'Longitude must be between -180 and 180 degrees'),
});

export type Coordinate = z.infer<typeof CoordinateSchema>;

export const RouteStopSchema = CoordinateSchema.extend({
  name: z.string().min(1, 'Stop name cannot be empty'),
  note: z.string().optional(),
});

export type RouteStop = z.infer<typeof RouteStopSchema>;

export const RouteLegSchema = z.object({
  id: z.string().min(1, 'Leg ID cannot be empty'),
  name: z.string().min(1, 'Leg name cannot be empty'),
  mode: TransportModeSchema,
  color: z
    .string()
    .regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/, 'Color must be a valid hex color (e.g. #38bdf8)')
    .default('#38bdf8'),
  instructions: z.string().default(''),
  stops: z
    .array(RouteStopSchema)
    .min(2, 'Each route leg must contain at least 2 stops (origin and destination)'),
  path: z.array(CoordinateSchema).optional(),
});

export type RouteLeg = z.infer<typeof RouteLegSchema>;

export const RouteDataSchema = z.object({
  title: z.string().min(1, 'Route title is required'),
  summary: z.string().default(''),
  totalEstimatedTime: z.string().default('N/A'),
  estimatedFare: z.string().default('N/A'),
  legs: z
    .array(RouteLegSchema)
    .min(1, 'Route must contain at least 1 transit or walking leg'),
});

export type RouteData = z.infer<typeof RouteDataSchema>;

export interface SavedRouteItem {
  id: string;
  createdAt: string;
  isBuiltIn?: boolean;
  data: RouteData;
}

/**
 * Convert { lat, lng } object to MapLibre GeoJSON [lng, lat] tuple
 */
export function toLngLatTuple(coord: Coordinate): [number, number] {
  return [coord.lng, coord.lat];
}

/**
 * Ready-to-use prompt template that users can copy and paste into ChatGPT, Gemini, or Claude
 */
export const LLM_PROMPT_TEMPLATE = `You are a transit & commute route planner. Provide step-by-step directions for my trip and return the result as a valid JSON object matching this exact schema.

TRIP REQUEST: [Replace with your origin and destination, e.g., "Commute from Trinoma to BGC High Street via MRT and BGC Bus"]

IMPORTANT RULES:
1. Always use {"lat": number, "lng": number} objects for coordinates (NEVER [lng, lat] arrays).
2. Ensure latitude is between -90 and 90, and longitude is between -180 and 180. Use accurate real-world coordinates for stations, terminals, and landmarks.
3. "mode" must be one of: "walk" | "bus" | "train" | "jeepney" | "drive" | "other".
4. Each leg must have at least 2 stops in the "stops" array.
5. "path" is an optional array of intermediate {"lat", "lng"} waypoints along the route.

Return JSON in this exact structure:
\`\`\`json
{
  "title": "Origin to Destination",
  "summary": "Brief 1-line summary of the route",
  "totalEstimatedTime": "1 hr 15 min",
  "estimatedFare": "₱45 - ₱60",
  "legs": [
    {
      "id": "leg-1",
      "name": "Line or Vehicle Name",
      "mode": "bus",
      "color": "#38bdf8",
      "instructions": "Clear boarding and transfer instructions.",
      "stops": [
        { "name": "Start Stop", "lat": 14.5101, "lng": 120.9913, "note": "Board here" },
        { "name": "End Stop", "lat": 14.5504, "lng": 121.0278, "note": "Alight here" }
      ],
      "path": [
        { "lat": 14.5101, "lng": 120.9913 },
        { "lat": 14.5504, "lng": 121.0278 }
      ]
    }
  ]
}
\`\`\``;

/**
 * Built-in preloaded sample routes so the app works immediately on first load
 */
export const BUILTIN_SAMPLE_ROUTES: SavedRouteItem[] = [
  {
    id: 'sample-pitx-bgc',
    createdAt: '2026-01-01T08:00:00.000Z',
    isBuiltIn: true,
    data: {
      title: 'PITX to BGC Central Square',
      summary: 'EDSA Carousel to Ayala, then BGC Bus Central Route to 5th Ave',
      totalEstimatedTime: '1 hr 15 min',
      estimatedFare: '₱39 - ₱50',
      legs: [
        {
          id: 'leg-1',
          name: 'EDSA Carousel (Northbound)',
          mode: 'bus',
          color: '#38bdf8',
          instructions:
            'Board the EDSA Carousel bus at PITX Gate 10 (Ground Floor). Ride northbound along Macapagal Blvd and EDSA Dedicated Busway, then alight at Ayala Carousel Station / One Ayala.',
          stops: [
            {
              name: 'PITX (Parañaque Integrated Terminal Exchange)',
              lat: 14.5101,
              lng: 120.9913,
              note: 'Gate 10, 1st Floor Bus Bay',
            },
            {
              name: 'Heritage Hotel / Roxas Blvd Bus Stop',
              lat: 14.5375,
              lng: 120.9936,
              note: 'Intermediate stop along EDSA',
            },
            {
              name: 'Taft Avenue Carousel Station',
              lat: 14.5378,
              lng: 121.0014,
              note: 'MRT-3 / LRT-1 connection point',
            },
            {
              name: 'One Ayala / Ayala Carousel Stop',
              lat: 14.5504,
              lng: 121.0278,
              note: 'Alight here and cross via pedestrian overpass to Telus McKinley Exchange',
            },
          ],
          path: [
            { lat: 14.5101, lng: 120.9913 },
            { lat: 14.5218, lng: 120.9903 },
            { lat: 14.5349, lng: 120.9901 },
            { lat: 14.5375, lng: 120.9936 },
            { lat: 14.5378, lng: 121.0014 },
            { lat: 14.5411, lng: 121.0155 },
            { lat: 14.5504, lng: 121.0278 },
          ],
        },
        {
          id: 'leg-2',
          name: 'Transfer Walk to BGC Bus EDSA Terminal',
          mode: 'walk',
          color: '#a78bfa',
          instructions:
            'Use the MRT Ayala concourse overpass to cross from One Ayala to the northbound side of EDSA at McKinley Exchange Corporate Center (Telus Building).',
          stops: [
            {
              name: 'One Ayala Concourse',
              lat: 14.5504,
              lng: 121.0278,
              note: 'Take escalator up to MRT-3 concourse level',
            },
            {
              name: 'BGC Bus EDSA Ayala Terminal (Telus McKinley)',
              lat: 14.5509,
              lng: 121.0289,
              note: 'Tap Beep Card or purchase QR ticket at the booth',
            },
          ],
          path: [
            { lat: 14.5504, lng: 121.0278 },
            { lat: 14.5507, lng: 121.0283 },
            { lat: 14.5509, lng: 121.0289 },
          ],
        },
        {
          id: 'leg-3',
          name: 'BGC Bus (Central / Night Route)',
          mode: 'bus',
          color: '#34d399',
          instructions:
            'Board the BGC Bus heading into Bonifacio Global City via McKinley Road and 5th Avenue. Alight at Crescent Park West or Bonifacio Stopover and walk 1 block to Central Square.',
          stops: [
            {
              name: 'BGC Bus EDSA Terminal',
              lat: 14.5509,
              lng: 121.0289,
              note: 'Origin terminal on McKinley Rd corner EDSA',
            },
            {
              name: 'McKinley Parkway / 5th Ave Entry',
              lat: 14.5476,
              lng: 121.0445,
              note: 'Enters BGC CBD grid',
            },
            {
              name: 'Net One / Crescent Park West Stop',
              lat: 14.5508,
              lng: 121.0468,
              note: 'Stop along 3rd Ave / 30th St',
            },
            {
              name: 'BGC Central Square (5th Ave cor 30th St)',
              lat: 14.5517,
              lng: 121.0493,
              note: 'Destination reached at Bonifacio High Street Central',
            },
          ],
          path: [
            { lat: 14.5509, lng: 121.0289 },
            { lat: 14.5471, lng: 121.0366 },
            { lat: 14.5476, lng: 121.0445 },
            { lat: 14.5508, lng: 121.0468 },
            { lat: 14.5517, lng: 121.0493 },
          ],
        },
      ],
    },
  },
  {
    id: 'sample-bgc-night-loop',
    createdAt: '2026-01-01T08:05:00.000Z',
    isBuiltIn: true,
    data: {
      title: 'BGC Bus Night Route Loop',
      summary: 'Late-night loop from EDSA Ayala through Fort Victoria, Globe Tower, Uptown & Market! Market!',
      totalEstimatedTime: '45 min loop',
      estimatedFare: '₱15 (Beep Card)',
      legs: [
        {
          id: 'night-outbound',
          name: 'BGC Night Route (Inbound to BGC & Uptown)',
          mode: 'bus',
          color: '#f59e0b',
          instructions:
            'Operates 10:00 PM to 6:00 AM. Departs EDSA Ayala Terminal every 30 minutes, serving 5th Ave, 32nd St, Uptown Mall, and Market! Market!.',
          stops: [
            {
              name: 'EDSA Ayala BGC Bus Terminal',
              lat: 14.5509,
              lng: 121.0289,
              note: 'Main boarding bay at McKinley Rd corner EDSA',
            },
            {
              name: 'Fort Victoria (5th Ave)',
              lat: 14.5475,
              lng: 121.0454,
              note: 'First stop entering BGC along 5th Ave',
            },
            {
              name: 'Net One Center (3rd Ave)',
              lat: 14.5506,
              lng: 121.0459,
              note: 'Near Burgos Circle and Mind Museum',
            },
            {
              name: 'Bonifacio Stopover (31st St)',
              lat: 14.5536,
              lng: 121.0469,
              note: '24/7 dining hub and office cluster',
            },
            {
              name: 'The Globe Tower (32nd St)',
              lat: 14.5542,
              lng: 121.0504,
              note: 'Corner 7th Ave and 32nd St',
            },
            {
              name: 'Uptown Parade / Uptown Mall',
              lat: 14.5572,
              lng: 121.0537,
              note: '9th Ave cor 38th St nightlife & BPO district',
            },
            {
              name: 'Market! Market! Drop-off Bay',
              lat: 14.5491,
              lng: 121.0558,
              note: 'C5 / 26th St transport terminal',
            },
          ],
          path: [
            { lat: 14.5509, lng: 121.0289 },
            { lat: 14.5471, lng: 121.0366 },
            { lat: 14.5475, lng: 121.0454 },
            { lat: 14.5506, lng: 121.0459 },
            { lat: 14.5536, lng: 121.0469 },
            { lat: 14.5542, lng: 121.0504 },
            { lat: 14.5572, lng: 121.0537 },
            { lat: 14.5546, lng: 121.0551 },
            { lat: 14.5491, lng: 121.0558 },
          ],
        },
        {
          id: 'night-return',
          name: 'BGC Night Route (Return to EDSA Ayala)',
          mode: 'bus',
          color: '#ec4899',
          instructions:
            'Loops back from Market! Market! via 26th Street, High Street South, and McKinley Road back to EDSA Ayala MRT/Carousel.',
          stops: [
            {
              name: 'Market! Market! Terminal',
              lat: 14.5491,
              lng: 121.0558,
              note: 'Return loop pickup point',
            },
            {
              name: 'One Parkade / High Street South (26th St)',
              lat: 14.5489,
              lng: 121.0503,
              note: 'Along 26th Street commercial strip',
            },
            {
              name: 'RCBC Savings Bank Corporate Center',
              lat: 14.5485,
              lng: 121.0472,
              note: '26th St corner 4th Ave',
            },
            {
              name: 'EDSA Ayala BGC Bus Terminal',
              lat: 14.5509,
              lng: 121.0289,
              note: 'End of loop - connect to EDSA Carousel 24/7 bus',
            },
          ],
          path: [
            { lat: 14.5491, lng: 121.0558 },
            { lat: 14.5489, lng: 121.0503 },
            { lat: 14.5485, lng: 121.0472 },
            { lat: 14.5475, lng: 121.0454 },
            { lat: 14.5471, lng: 121.0366 },
            { lat: 14.5509, lng: 121.0289 },
          ],
        },
      ],
    },
  },
];
