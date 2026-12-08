import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Play,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { loadLabSetup, PRACTICE_LABS, verifyLab } from '../../engine/labs';
import { LabCheckResult } from '../../types/azure';

export function LabsDrawer() {
  const {
    state,
    setState,
    showLabsDrawer,
    setShowLabsDrawer,
    setSelectedAccountId,
    setSelectedContainerId,
    setSelectedBlobId,
    setActiveBlade,
    notify,
  } = useSandbox();

  const [expandedLabId, setExpandedLabId] = useState<string>('lab-1');
  const [showHintsFor, setShowHintsFor] = useState<Record<string, boolean>>({});
  const [resultsByLab, setResultsByLab] = useState<Record<string, LabCheckResult[]>>({});

  if (!showLabsDrawer) return null;

  const handleLoadSetup = (labId: string) => {
    const res = loadLabSetup(labId, state);
    setState(res.nextState);
    if (res.focusAccountId) {
      setSelectedAccountId(res.focusAccountId);
      setSelectedContainerId(null);
      setSelectedBlobId(null);
      setActiveBlade('overview');
    }
    notify('info', `Lab Setup Loaded`, res.message);
  };

  const handleVerify = (labId: string) => {
    const checks = verifyLab(labId, state);
    setResultsByLab((prev) => ({ ...prev, [labId]: checks }));
    const passedCount = checks.filter((c) => c.passed).length;
    if (passedCount === checks.length) {
      notify('success', `Lab Passed (${passedCount}/${checks.length})`, 'All requirements verified against live sandbox state.');
    } else {
      notify('warning', `Lab Verification: ${passedCount}/${checks.length} passed`, 'Review failing requirements in the Practice Labs panel.');
    }
  };

  const completedLabsCount = PRACTICE_LABS.filter((lab) => {
    const r = resultsByLab[lab.id];
    return r && r.length > 0 && r.every((c) => c.passed);
  }).length;

  return (
    <aside
      aria-label="Guided Practice Labs"
      className="absolute top-0 right-0 bottom-0 w-full max-w-md bg-white dark:bg-[#1B1E26] border-l border-[#E1DFDD] dark:border-[#2D323E] shadow-2xl z-40 flex flex-col text-xs"
    >
      <div className="px-4 py-3 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
          <div>
            <h2 className="text-sm font-semibold text-[#201F1E] dark:text-white">
              Practice Labs ({completedLabsCount}/{PRACTICE_LABS.length})
            </h2>
            <p className="text-[11px] text-[#605E5C] dark:text-slate-400">
              AZ-104 &amp; Cloud Ops hands-on exercises with live auto-verification
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close Practice Labs"
          onClick={() => setShowLabsDrawer(false)}
          className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
        {PRACTICE_LABS.map((lab) => {
          const isOpen = expandedLabId === lab.id;
          const results = resultsByLab[lab.id];
          const allPassed = results && results.length > 0 && results.every((c) => c.passed);

          return (
            <div key={lab.id} className="p-3.5">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setExpandedLabId(isOpen ? '' : lab.id)}
                className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-start gap-2 min-w-0">
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 shrink-0 mt-0.5 text-[#605E5C]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0 mt-0.5 text-[#605E5C]" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-[#201F1E] dark:text-white">
                      {lab.number}. {lab.title}
                    </div>
                    <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-0.5">
                      {lab.difficulty} · {lab.summary}
                    </div>
                  </div>
                </div>
                {allPassed && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                )}
              </button>

              {isOpen && (
                <div className="mt-3 pl-6 space-y-3">
                  <p className="text-[#323130] dark:text-slate-300 leading-relaxed">{lab.scenario}</p>

                  <ol className="list-decimal pl-4 space-y-1.5 text-[#323130] dark:text-slate-300">
                    {lab.steps.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ol>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleLoadSetup(lab.id)}
                      className="h-7 px-3 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] hover:bg-[#EFF6FC] dark:hover:bg-[#0078D4]/15 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>Load Lab Setup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerify(lab.id)}
                      className="h-7 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Verify Lab</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setShowHintsFor((prev) => ({ ...prev, [lab.id]: !prev[lab.id] }))
                      }
                      className="h-7 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] text-[#605E5C] dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <HelpCircle className="w-3 h-3" />
                      <span>{showHintsFor[lab.id] ? 'Hide Hints' : 'Hints'}</span>
                    </button>
                  </div>

                  {showHintsFor[lab.id] && (
                    <div className="p-2.5 rounded border border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] space-y-1 text-[11px] text-[#323130] dark:text-slate-300">
                      {lab.hints.map((h, i) => (
                        <div key={i}>• {h}</div>
                      ))}
                    </div>
                  )}

                  {results && (
                    <div className="border border-[#EDEBE9] dark:border-[#2A303E] rounded divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
                      {results.map((chk) => (
                        <div key={chk.id} className="p-2.5 flex items-start gap-2">
                          {chk.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`font-medium ${
                                chk.passed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {chk.label}
                            </div>
                            <div className="text-[11px] text-[#605E5C] dark:text-slate-400">{chk.detail}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
