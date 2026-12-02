'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Copy,
  FileJson,
  Sparkles,
  X,
} from 'lucide-react';
import {
  parseLlmOutput,
  SAMPLE_RAW_LLM_REPLY,
  ValidationIssue,
} from '@/lib/parseLlmOutput';
import { LLM_PROMPT_TEMPLATE, RouteData } from '@/lib/routeSchema';

interface RouteInputModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRouteParsed: (route: RouteData, rawText: string) => void;
  onCopyPrompt: () => void;
  promptCopied: boolean;
}

export default function RouteInputModal({
  isOpen,
  onClose,
  onRouteParsed,
  onCopyPrompt,
  promptCopied,
}: RouteInputModalProps) {
  const [rawText, setRawText] = useState<string>('');
  const [errorSummary, setErrorSummary] = useState<string | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>(
    []
  );
  const [showSchemaPreview, setShowSchemaPreview] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleParseAndPlot = (e: React.FormEvent) => {
    e.preventDefault();
    const result = parseLlmOutput(rawText);

    if (!result.success) {
      setErrorSummary(result.errorSummary);
      setValidationIssues(result.issues);
      return;
    }

    setErrorSummary(null);
    setValidationIssues([]);
    onRouteParsed(result.data, rawText);
    setRawText('');
    onClose();
  };

  const handleLoadSampleReply = () => {
    setRawText(SAMPLE_RAW_LLM_REPLY);
    setErrorSummary(null);
    setValidationIssues([]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-modal-title"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800">
          <div>
            <h2
              id="paste-modal-title"
              className="text-base font-bold text-white"
            >
              Paste LLM Output
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Paste a raw ChatGPT, Gemini, or Claude response—conversational
              text and <code className="font-mono text-sky-400">```json</code>{' '}
              code fences are stripped automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Paste LLM Output modal"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form
          onSubmit={handleParseAndPlot}
          className="flex-1 overflow-y-auto p-6 space-y-4"
        >
          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
            <div className="text-xs text-slate-300">
              Need an LLM reply in the right format?
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCopyPrompt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {promptCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Prompt Copied!</span>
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
                onClick={handleLoadSampleReply}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 border border-sky-500/30 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Load Example LLM Reply</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSchemaPreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>{showSchemaPreview ? 'Hide Prompt' : 'View Prompt'}</span>
              </button>
            </div>
          </div>

          {/* Collapsible Prompt / Schema Reference */}
          {showSchemaPreview && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-slate-300">
                  LLM Prompt Template (uses {'{ "lat", "lng" }'} objects)
                </span>
                <button
                  type="button"
                  onClick={onCopyPrompt}
                  className="text-sky-400 hover:text-sky-300 font-medium"
                >
                  {promptCopied ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <pre className="font-mono text-[11px] text-slate-400 overflow-x-auto max-h-40 whitespace-pre-wrap leading-relaxed">
                {LLM_PROMPT_TEMPLATE}
              </pre>
            </div>
          )}

          {/* Textarea Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="llm-raw-textarea"
                className="block text-xs font-semibold text-slate-200"
              >
                Raw LLM Response or Route JSON
              </label>
              {rawText && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText('');
                    setErrorSummary(null);
                    setValidationIssues([]);
                  }}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Clear text
                </button>
              )}
            </div>
            <textarea
              id="llm-raw-textarea"
              rows={10}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (errorSummary) {
                  setErrorSummary(null);
                  setValidationIssues([]);
                }
              }}
              placeholder={`Paste the full LLM response here (including markdown fences)...\n\nExample:\nHere is your route:\n\`\`\`json\n{\n  "title": "PITX to BGC Central Square",\n  "legs": [ ... ]\n}\n\`\`\``}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-3 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 leading-relaxed resize-y"
            />
          </div>

          {/* Friendly Inline Validation Errors */}
          {errorSummary && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/50 border border-rose-500/40 p-4 text-xs text-rose-200 space-y-2"
            >
              <div className="flex items-center gap-2 font-semibold text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{errorSummary}</span>
              </div>
              {validationIssues.length > 0 && (
                <ul className="space-y-1.5 pl-6 list-disc text-rose-200/90">
                  {validationIssues.map((issue, idx) => (
                    <li key={idx}>
                      <span className="font-mono font-semibold text-rose-300">
                        {issue.field}:
                      </span>{' '}
                      <span>{issue.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Modal Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Parse & Plot Route</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
