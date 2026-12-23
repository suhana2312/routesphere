'use client';

import React, { useState } from 'react';
import { Bot, Send, ThumbsDown, ThumbsUp } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  citations?: Array<{ source_ref: string; score: number }>;
  disclaimer?: string;
  feedback?: 'UP' | 'DOWN';
}

const SAMPLE_PROMPTS = [
  'Which shipments are delayed today?',
  'Which vehicles are available?',
  'Summarize the vehicle maintenance lock policy.',
];

export default function AiAssistantPage() {
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);

  const ask = async (question: string) => {
    if (!question.trim()) return;
    setTurns((t) => [...t, { role: 'user', text: question }]);
    setInput('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        answer: string;
        citations: Array<{ source_ref: string; score: number }>;
        disclaimer: string;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: question }),
      });
      setTurns((t) => [
        ...t,
        { role: 'assistant', text: res.answer, citations: res.citations, disclaimer: res.disclaimer },
      ]);
    } catch (err) {
      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          text: `AI Assistant unavailable (${(err as Error).message}). Core logistics workflows in Dispatch, Shipments, and Route Planner remain fully operational.`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell title="RouteSphere AI Logistics Assistant">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => ask(p)}
              className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs hover:border-sky-500"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 min-h-[380px] space-y-4">
          {turns.length === 0 && (
            <div className="text-center text-sm text-slate-500 py-16">
              <Bot className="w-8 h-8 mx-auto mb-2 text-sky-600" />
              Ask grounded questions about delayed shipments, fleet availability, or SOPs.
            </div>
          )}

          {turns.map((t, idx) => (
            <div key={idx} className={`p-3.5 rounded-xl text-sm ${t.role === 'user' ? 'bg-sky-600 text-white ml-12' : 'bg-slate-100 dark:bg-slate-800 mr-12'}`}>
              <div>{t.text}</div>
              {t.citations && t.citations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.citations.map((c, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono">
                      Source: {c.source_ref} ({c.score})
                    </span>
                  ))}
                </div>
              )}
              {t.disclaimer && <div className="mt-2 text-[11px] text-slate-500">{t.disclaimer}</div>}
              {t.role === 'assistant' && (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    aria-label="Helpful"
                    onClick={() => setTurns((all) => all.map((x, i) => (i === idx ? { ...x, feedback: 'UP' } : x)))}
                    className={`p-1 rounded ${t.feedback === 'UP' ? 'text-emerald-600' : 'text-slate-400'}`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Needs correction"
                    onClick={() => setTurns((all) => all.map((x, i) => (i === idx ? { ...x, feedback: 'DOWN' } : x)))}
                    className={`p-1 rounded ${t.feedback === 'DOWN' ? 'text-rose-600' : 'text-slate-400'}`}
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
          {loading && <div className="text-xs text-slate-400 animate-pulse">Generating grounded response...</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask RouteSphere AI..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none"
          />
          <button type="submit" disabled={loading} className="px-4 py-2.5 rounded-xl bg-sky-600 text-white text-sm flex items-center gap-1.5">
            <Send className="w-4 h-4" /> Send
          </button>
        </form>
      </div>
    </AppShell>
  );
}
