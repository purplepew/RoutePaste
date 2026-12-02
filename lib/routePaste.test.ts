import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_SAMPLE_ROUTES,
  RouteDataSchema,
  toLngLatTuple,
} from './routeSchema';
import {
  extractJsonFromRawText,
  parseLlmOutput,
  SAMPLE_RAW_LLM_REPLY,
} from './parseLlmOutput';
import {
  DETAILED_PATH_THRESHOLD,
  getDirectLegCoordinates,
  getOsrmProfile,
  hasDetailedCustomPath,
  resolveLegPolyline,
} from './osrm';

test('toLngLatTuple converts { lat, lng } to [lng, lat] for MapLibre GeoJSON', () => {
  const coord = { lat: 14.5101, lng: 120.9913 };
  assert.deepEqual(toLngLatTuple(coord), [120.9913, 14.5101]);
});

test('BUILTIN_SAMPLE_ROUTES pass Zod RouteDataSchema validation', () => {
  assert.equal(BUILTIN_SAMPLE_ROUTES.length, 2);
  for (const item of BUILTIN_SAMPLE_ROUTES) {
    const parsed = RouteDataSchema.safeParse(item.data);
    assert.equal(parsed.success, true, `Sample route ${item.id} should be valid`);
  }
});

test('extractJsonFromRawText strips conversational prose and markdown fences', () => {
  const raw = `Here is your commute plan!

\`\`\`json
{
  "title": "Test Route",
  "legs": []
}
\`\`\`

Safe travels!`;

  const extracted = extractJsonFromRawText(raw);
  assert.ok(extracted);
  assert.deepEqual(JSON.parse(extracted), {
    title: 'Test Route',
    legs: [],
  });
});

test('parseLlmOutput parses SAMPLE_RAW_LLM_REPLY with prose and fences', () => {
  const res = parseLlmOutput(SAMPLE_RAW_LLM_REPLY);
  assert.equal(res.success, true);
  if (res.success) {
    assert.equal(res.data.title, 'SM Mall of Asia to UP BGC & Market! Market!');
    assert.equal(res.data.legs.length, 3);
    assert.equal(res.data.legs[1].mode, 'walk');
  }
});

test('parseLlmOutput reports friendly validation error when coordinates are out of range', () => {
  const invalidJson = JSON.stringify({
    title: 'Invalid Lat Route',
    summary: 'Bad latitude test',
    totalEstimatedTime: '20 min',
    estimatedFare: '₱15',
    legs: [
      {
        id: 'leg-1',
        name: 'Bus Leg',
        mode: 'bus',
        color: '#38bdf8',
        instructions: 'Ride bus',
        stops: [
          { name: 'Stop A', lat: 145.5, lng: 121.0 },
          { name: 'Stop B', lat: 14.55, lng: 121.02 },
        ],
      },
    ],
  });

  const res = parseLlmOutput(invalidJson);
  assert.equal(res.success, false);
  if (!res.success) {
    assert.ok(res.issues.some((i) => i.field.includes('Leg #1 → Stop #1 → lat')));
    assert.ok(
      res.issues.some((i) => i.message.includes('Latitude must be between -90 and 90'))
    );
  }
});

test('parseLlmOutput catches [lng, lat] array mistake with clear guidance', () => {
  const arrayCoordJson = JSON.stringify({
    title: 'Array Mistake Route',
    legs: [
      {
        id: 'leg-1',
        name: 'Walk Leg',
        mode: 'walk',
        color: '#38bdf8',
        instructions: 'Walk north',
        stops: [
          [120.9913, 14.5101],
          [121.0278, 14.5504],
        ],
      },
    ],
  });

  const res = parseLlmOutput(arrayCoordJson);
  assert.equal(res.success, false);
  if (!res.success) {
    assert.ok(
      res.issues.some((i) =>
        i.message.includes('Coordinates must be { "lat": number, "lng": number } objects')
      )
    );
  }
});

test('OSRM helpers choose correct profile and fallback when snapToRoads is false or path is detailed', async () => {
  assert.equal(getOsrmProfile('walk'), 'foot');
  assert.equal(getOsrmProfile('bus'), 'driving');
  assert.equal(getOsrmProfile('jeepney'), 'driving');

  const sampleLeg = BUILTIN_SAMPLE_ROUTES[0].data.legs[0];
  const directCoords = getDirectLegCoordinates(sampleLeg);
  assert.equal(directCoords.length, sampleLeg.path?.length);
  assert.deepEqual(directCoords[0], [120.9913, 14.5101]);

  const unsnapped = await resolveLegPolyline(sampleLeg, false);
  assert.equal(unsnapped.source, 'custom-path');
  assert.equal(unsnapped.coordinates.length, sampleLeg.path?.length);

  // Detailed path (>= DETAILED_PATH_THRESHOLD points) should skip OSRM and use custom-path
  const densePath = Array.from({ length: DETAILED_PATH_THRESHOLD }, (_, idx) => ({
    lat: 14.5 + idx * 0.001,
    lng: 121.0 + idx * 0.001,
  }));
  const denseLeg = { ...sampleLeg, path: densePath };
  assert.equal(hasDetailedCustomPath(denseLeg), true);
  const resolvedDense = await resolveLegPolyline(denseLeg, true);
  assert.equal(resolvedDense.source, 'custom-path');
  assert.equal(resolvedDense.coordinates.length, DETAILED_PATH_THRESHOLD);
});
