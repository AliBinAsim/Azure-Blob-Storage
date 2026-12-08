import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  isError?: boolean;
}

export function AiMentorDrawer() {
  const { state, cost, anomalies, showMentorDrawer, setShowMentorDrawer } = useSandbox();

  const [activeTab, setActiveTab] = useState<'chat' | 'anomalies'>('chat');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init',
      role: 'model',
      text: 'Hello! I am your Azure Cloud Mentor. I inspect your live sandbox accounts, RBAC role, SAS tokens, lifecycle rules, cost telemetry, and recent HTTP error logs. Ask me to troubleshoot a 403/409/412 error, audit your security posture, or give you an AZ-104 challenge.',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  const conciseSnapshot = useMemo(
    () => ({
      simulatedDate: new Date(state.simulatedTimeMs).toISOString().slice(0, 10),
      actingRole: state.actingRole,
      monthlyCostUsd: cost.totalMonthlyUsd,
      earlyDeletionFeesUsd: cost.earlyDeletionUsd,
      accounts: state.accounts.map((a) => ({
        name: a.name,
        region: a.region,
        redundancy: a.redundancy,
        httpsOnly: a.supportsHttpsTrafficOnly,
        minTls: a.minTlsVersion,
        allowBlobPublicAccess: a.allowBlobPublicAccess,
        hnsAdlsGen2: a.hierarchicalNamespace,
        publicNetworkAccess: a.publicNetworkAccess,
        versioning: a.versioningEnabled,
        blobSoftDeleteDays: a.blobSoftDeleteEnabled ? a.blobSoftDeleteDays : 0,
        staticWebsite: a.staticWebsiteEnabled,
        keyVersions: { key1: a.accessKeys.key1.version, key2: a.accessKeys.key2.version },
        lifecycleRules: a.lifecycleRules.map((r) => ({
          name: r.name,
          enabled: r.enabled,
          prefixMatch: r.prefixMatch,
          baseBlob: r.baseBlob,
        })),
        containers: a.containers
          .filter((c) => !c.isDeleted)
          .map((c) => ({
            name: c.name,
            publicAccess: c.publicAccess,
            immutability: c.immutabilityPolicy
              ? `${c.immutabilityPolicy.mode} (${c.immutabilityPolicy.retentionDays}d)`
              : null,
            legalHolds: c.legalHoldTags,
            blobCount: c.blobs.filter((b) => !b.isDeleted).length,
            sampleBlobs: c.blobs.slice(0, 8).map((b) => ({
              name: b.name,
              type: b.blobType,
              tier: b.accessTier,
              deleted: b.isDeleted,
              leased: b.lease.state,
            })),
          })),
      })),
      recentSasTokens: state.sasTokens.slice(0, 5).map((s) => ({
        account: s.accountName,
        type: s.sasType,
        perms: s.permissions,
        signingKey: s.signingKey,
        signingKeyVersion: s.signingKeyVersion,
        expired: state.simulatedTimeMs > s.expiryAt,
      })),
      recentErrors: state.activityLogs
        .filter((l) => l.statusCode >= 400)
        .slice(0, 8)
        .map((l) => ({
          account: l.accountName,
          op: l.operation,
          status: l.statusCode,
          code: l.statusText,
          detail: l.detail,
        })),
      detectedAnomalies: anomalies.map((an) => ({
        severity: an.severity,
        category: an.category,
        resource: an.resource,
        title: an.title,
      })),
    }),
    [state, cost, anomalies]
  );

  if (!showMentorDrawer) return null;

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: clean };
    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    setLoading(true);
    setActiveTab('chat');

    try {
      const historyPayload = messages
        .filter((m) => !m.isError)
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch('/api/mentor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: historyPayload,
          sandboxSnapshot: conciseSnapshot,
        }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || `Server error (${res.status})`);
      }

      setMessages((prev) => [...prev, { id: `m-${Date.now()}`, role: 'model', text: data.reply! }]);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Unable to reach AI Cloud Mentor.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'model',
          text: `Error: ${errMsg}`,
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 40);
    }
  };

  const quickPrompts = [
    'Why did my recent request return 403 / 409 / 412?',
    'Audit my storage accounts for Azure security best practices',
    'How can I reduce my current monthly storage cost?',
    'Give me an AZ-104 troubleshooting challenge based on my sandbox',
  ];

  return (
    <aside
      aria-label="AI Cloud Mentor"
      className="absolute top-0 right-0 bottom-0 w-full max-w-md bg-white dark:bg-[#1B1E26] border-l border-[#E1DFDD] dark:border-[#2D323E] shadow-2xl z-40 flex flex-col text-xs"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
          <div>
            <h2 className="text-sm font-semibold text-[#201F1E] dark:text-white">AI Cloud Mentor</h2>
            <p className="text-[11px] text-[#605E5C] dark:text-slate-400">
              Grounded in live sandbox state · Real-time anomaly monitor
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close AI Cloud Mentor"
          onClick={() => setShowMentorDrawer(false)}
          className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs: Mentor Chat vs Real-Time Anomaly Monitor */}
      <div className="px-4 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center gap-5 font-medium shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`py-2.5 border-b-2 cursor-pointer ${
            activeTab === 'chat'
              ? 'border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-semibold'
              : 'border-transparent text-[#605E5C] dark:text-slate-400'
          }`}
        >
          Mentor Chat
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('anomalies')}
          className={`py-2.5 border-b-2 cursor-pointer ${
            activeTab === 'anomalies'
              ? 'border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-semibold'
              : 'border-transparent text-[#605E5C] dark:text-slate-400'
          }`}
        >
          Live Anomaly Monitor ({anomalies.length})
        </button>
      </div>

      {activeTab === 'anomalies' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {anomalies.length === 0 ? (
            <div className="p-6 text-center space-y-2 border border-[#EDEBE9] dark:border-[#2A303E] rounded">
              <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <div className="font-semibold text-[#201F1E] dark:text-white">No anomalies detected</div>
              <p className="text-[#605E5C] dark:text-slate-400">
                Your storage accounts currently comply with TLS 1.2, HTTPS-only, data protection, and cost hygiene checks.
              </p>
            </div>
          ) : (
            anomalies.map((an) => (
              <div
                key={an.id}
                className="p-3 rounded border border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-[#201F1E] dark:text-white flex items-center gap-1.5">
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        an.severity === 'High' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                    <span>{an.title}</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      an.severity === 'High'
                        ? 'text-red-600 dark:text-red-400'
                        : an.severity === 'Medium'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-[#605E5C] dark:text-slate-400'
                    }`}
                  >
                    {an.severity} · {an.category}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-[#0078D4] dark:text-[#58A6FF]">{an.resource}</div>
                <p className="text-[#323130] dark:text-slate-300">{an.description}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[#605E5C] dark:text-slate-400">{an.recommendation}</span>
                  <button
                    type="button"
                    onClick={() =>
                      sendMessage(`Explain and help me remediate this anomaly on ${an.resource}: ${an.title}. ${an.description}`)
                    }
                    className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium shrink-0 ml-2 cursor-pointer"
                  >
                    Ask AI
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {/* Quick Prompt Suggestions */}
          <div className="px-4 py-2 border-b border-[#EDEBE9] dark:border-[#2A303E] flex flex-wrap gap-1.5 bg-[#FAF9F8] dark:bg-[#212530]">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(qp)}
                className="text-left text-[11px] px-2 py-1 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#1B1E26] hover:border-[#0078D4] text-[#323130] dark:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                {qp}
              </button>
            ))}
          </div>

          {/* Chat Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded whitespace-pre-wrap leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#EFF6FC] dark:bg-[#0078D4]/25 text-[#201F1E] dark:text-slate-100 ml-6 border border-[#0078D4]/25'
                    : m.isError
                      ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800 mr-4'
                      : 'bg-[#FAF9F8] dark:bg-[#212530] text-[#201F1E] dark:text-slate-200 border border-[#EDEBE9] dark:border-[#2A303E] mr-4'
                }`}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-[#605E5C] dark:text-slate-400 p-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0078D4]" />
                <span>Analyzing live sandbox state with Gemini...</span>
              </div>
            )}
          </div>

          {/* Chat Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(prompt);
            }}
            className="p-3 border-t border-[#E1DFDD] dark:border-[#2D323E] flex items-center gap-2"
          >
            <input
              type="text"
              aria-label="Ask AI Cloud Mentor"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask about SAS 403s, Archive fees, RBAC, or AZ-104..."
              className="flex-1 h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              aria-label="Send message to AI Mentor"
              className="h-8 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] disabled:opacity-50 text-white font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </>
      )}
    </aside>
  );
}
