import { ZodError } from 'zod';
import { RouteData, RouteDataSchema } from './routeSchema';

export interface ValidationIssue {
  field: string;
  message: string;
}

export type ParseLlmResult =
  | {
      success: true;
      data: RouteData;
      extractedJson: string;
    }
  | {
      success: false;
      errorSummary: string;
      issues: ValidationIssue[];
      extractedJson?: string;
    };

/**
 * Extracts the first balanced JSON object `{ ... }` from a raw string,
 * properly ignoring braces inside string literals.
 */
export function extractBalancedJsonObject(text: string): string | null {
  const startIdx = text.indexOf('{');
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let isEscaped = false;

  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (isEscaped) {
        isEscaped = false;
      } else if (ch === '\\') {
        isEscaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return text.slice(startIdx, i + 1);
      }
    }
  }

  return null;
}

/**
 * Extracts candidate JSON strings from raw LLM output that may contain
 * conversational text, markdown code fences (```json ... ```), or trailing notes.
 */
export function extractJsonFromRawText(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Check for markdown fenced code blocks first: ```json ... ``` or ``` ... ```
  const fenceRegex = /```(?:json|JSON)?\s*([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const blockContent = match[1].trim();
    const candidate = extractBalancedJsonObject(blockContent) ?? blockContent;
    if (candidate.startsWith('{')) {
      return candidate;
    }
  }

  // 2. Fall back to scanning the raw text for the first balanced `{ ... }` block
  return extractBalancedJsonObject(trimmed);
}

/**
 * Removes trailing commas before `}` or `]` which LLMs occasionally emit.
 */
function cleanTrailingCommas(jsonStr: string): string {
  return jsonStr.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Formats a Zod issue path into a human-friendly label
 * e.g. ['legs', 0, 'stops', 1, 'lat'] -> 'Leg 1 → Stop 2 → lat'
 */
function formatZodPath(path: PropertyKey[]): string {
  if (path.length === 0) return 'Root JSON';

  const parts: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const segment = path[i];
    const next = path[i + 1];

    if (segment === 'legs' && typeof next === 'number') {
      parts.push(`Leg #${next + 1}`);
      i++;
    } else if (segment === 'stops' && typeof next === 'number') {
      parts.push(`Stop #${next + 1}`);
      i++;
    } else if (segment === 'path' && typeof next === 'number') {
      parts.push(`Path Waypoint #${next + 1}`);
      i++;
    } else {
      parts.push(String(segment));
    }
  }

  return parts.join(' → ');
}

/**
 * Resiliently parses raw LLM output (with prose and markdown fences)
 * and validates it against RouteDataSchema.
 */
export function parseLlmOutput(rawInput: string): ParseLlmResult {
  if (!rawInput || !rawInput.trim()) {
    return {
      success: false,
      errorSummary: 'Please paste an LLM response containing route JSON.',
      issues: [
        {
          field: 'Input',
          message: 'The input text is empty. Paste a raw LLM reply or JSON block.',
        },
      ],
    };
  }

  const extracted = extractJsonFromRawText(rawInput);
  if (!extracted) {
    return {
      success: false,
      errorSummary: 'No JSON object found in the pasted text.',
      issues: [
        {
          field: 'JSON Structure',
          message:
            'Could not find a valid { ... } JSON block. Make sure the LLM reply includes the route JSON object.',
        },
      ],
    };
  }

  let parsedObj: unknown;
  try {
    parsedObj = JSON.parse(extracted);
  } catch {
    try {
      parsedObj = JSON.parse(cleanTrailingCommas(extracted));
    } catch (err) {
      const syntaxMessage =
        err instanceof Error ? err.message : 'Invalid JSON syntax';
      return {
        success: false,
        errorSummary: 'The extracted JSON block contains a syntax error.',
        extractedJson: extracted,
        issues: [
          {
            field: 'JSON Syntax',
            message: `${syntaxMessage}. Check for missing quotes, brackets, or truncated LLM output.`,
          },
        ],
      };
    }
  }

  const validation = RouteDataSchema.safeParse(parsedObj);
  if (!validation.success) {
    const zodError: ZodError = validation.error;
    const issues: ValidationIssue[] = zodError.issues.map((issue) => {
      const field = formatZodPath(issue.path);
      let message = issue.message;

      // Provide extra clarity if the LLM output an array [lng, lat] instead of { lat, lng }
      const rawIssue = issue as {
        code: string;
        expected?: string;
        received?: string;
        message: string;
      };
      if (
        rawIssue.code === 'invalid_type' &&
        rawIssue.expected === 'object' &&
        (rawIssue.received === 'array' ||
          rawIssue.message.toLowerCase().includes('received array'))
      ) {
        message =
          'Coordinates must be { "lat": number, "lng": number } objects, not [lng, lat] arrays.';
      }

      return { field, message };
    });

    return {
      success: false,
      errorSummary: `Found ${issues.length} validation ${
        issues.length === 1 ? 'error' : 'errors'
      } in the route data.`,
      extractedJson: extracted,
      issues,
    };
  }

  return {
    success: true,
    data: validation.data,
    extractedJson: extracted,
  };
}

/**
 * Sample conversational LLM response with markdown fences for the "Load Example LLM Reply" button
 */
export const SAMPLE_RAW_LLM_REPLY = `Sure! Here is the step-by-step commute route from **SM Mall of Asia (MOA)** to **UP BGC / Market! Market!** using the EDSA Carousel and BGC Bus, formatted in the exact JSON schema you requested:

\`\`\`json
{
  "title": "SM Mall of Asia to UP BGC & Market! Market!",
  "summary": "Jeepney/Multicab to DoubleDragon EDSA, Carousel to Ayala, and BGC Bus East Route",
  "totalEstimatedTime": "55 min",
  "estimatedFare": "₱43 - ₱55",
  "legs": [
    {
      "id": "leg-moa-ayala",
      "name": "EDSA Carousel (MOA / Macapagal to Ayala)",
      "mode": "bus",
      "color": "#38bdf8",
      "instructions": "From the MOA Globe transport terminal or DoubleDragon Plaza along EDSA Extension, board a northbound EDSA Carousel bus to One Ayala.",
      "stops": [
        { "name": "SM Mall of Asia Globe Terminal", "lat": 14.5351, "lng": 120.9822, "note": "Board northbound bus at South Wing terminal" },
        { "name": "Roxas Boulevard / Heritage Carousel Stop", "lat": 14.5375, "lng": 120.9936, "note": "Bus merges onto EDSA dedicated busway" },
        { "name": "Taft Avenue MRT Carousel Stop", "lat": 14.5378, "lng": 121.0014, "note": "Keep riding northbound" },
        { "name": "One Ayala Terminal (EDSA Carousel)", "lat": 14.5504, "lng": 121.0278, "note": "Alight here and cross to BGC Bus Terminal" }
      ]
    },
    {
      "id": "leg-walk-transfer",
      "name": "Overpass Walk to Telus BGC Bus Terminal",
      "mode": "walk",
      "color": "#c084fc",
      "instructions": "Take the pedestrian overpass connecting One Ayala and MRT Ayala Station to the northbound side of EDSA (McKinley Exchange).",
      "stops": [
        { "name": "One Ayala Concourse", "lat": 14.5504, "lng": 121.0278, "note": "Head up to the 2nd level footbridge" },
        { "name": "BGC Bus EDSA Ayala Terminal", "lat": 14.5509, "lng": 121.0289, "note": "Queue at the East Express Route bay" }
      ]
    },
    {
      "id": "leg-bgc-east",
      "name": "BGC Bus (East Express Route to Market! Market!)",
      "mode": "bus",
      "color": "#10b981",
      "instructions": "Ride the East Express BGC Bus straight along McKinley Parkway to Market! Market! and walk 3 minutes north to UP BGC.",
      "stops": [
        { "name": "BGC Bus EDSA Ayala Terminal", "lat": 14.5509, "lng": 121.0289, "note": "Tap Beep Card upon boarding" },
        { "name": "McKinley Parkway / 5th Ave Intersection", "lat": 14.5475, "lng": 121.0454, "note": "Bus continues east along McKinley Pkwy" },
        { "name": "Market! Market! Transport Terminal", "lat": 14.5491, "lng": 121.0558, "note": "Alight at C5 / 26th St terminal bay" },
        { "name": "University of the Philippines BGC (UP BGC)", "lat": 14.5523, "lng": 121.0555, "note": "14th Drive, University Parkway District" }
      ]
    }
  ]
}
\`\`\`

Let me know if you need alternative routes via MRT-3 or Guadalupe Jeepney!`;
