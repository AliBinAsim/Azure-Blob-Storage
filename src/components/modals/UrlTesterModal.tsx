import React, { useEffect, useState } from 'react';
import { CheckCircle2, Globe, Send, X, XCircle } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { HttpTestRequest, HttpTestResponse } from '../../types/azure';
import { evaluateHttpRequest } from '../../engine/azureRules';
import { appendLog } from '../../engine/sandboxMutations';

export function UrlTesterModal() {
  const { state, setState, urlTesterInitialUrl, closeUrlTester, selectedAccount } = useSandbox();

  const [url, setUrl] = useState('');
  const [method, setMethod] = useState<HttpTestRequest['method']>('GET');
  const [clientIp, setClientIp] = useState('203.0.113.10');
  const [protocol, setProtocol] = useState<'https' | 'http'>('https');
  const [origin, setOrigin] = useState('');
  const [leaseId, setLeaseId] = useState('');
  const [response, setResponse] = useState<HttpTestResponse | null>(null);

  useEffect(() => {
    if (urlTesterInitialUrl !== null) {
      if (urlTesterInitialUrl) {
        setUrl(urlTesterInitialUrl);
      } else if (selectedAccount) {
        const firstCnt = selectedAccount.containers.find((c) => !c.isDeleted);
        const firstBlob = firstCnt?.blobs.find((b) => !b.isDeleted);
        setUrl(
          `https://${selectedAccount.name}.blob.core.windows.net/${firstCnt?.name ?? ''}${firstBlob ? `/${firstBlob.name}` : ''}`
        );
      }
      setResponse(null);
    }
  }, [urlTesterInitialUrl, selectedAccount]);

  if (urlTesterInitialUrl === null) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const res = evaluateHttpRequest(state, {
      url,
      method,
      clientIp,
      protocol,
      origin: origin.trim() || undefined,
      leaseId: leaseId.trim() || undefined,
    });
    setResponse(res);

    // Log request & update observed lab events
    setState((prev) => {
      const hasSas = url.includes('sig=');
      const nextObserved = { ...prev.observedEvents };
      if (res.status === 409 && res.errorCode === 'BlobArchived') {
        nextObserved.sawArchive409 = true;
      }
      if (res.status === 412 && res.errorCode === 'BlobImmutableDueToPolicy') {
        nextObserved.sawImmutable412 = true;
      }
      if (hasSas && method === 'GET' && res.status === 200) {
        nextObserved.sawSasGet200 = true;
      }
      if (hasSas && method === 'DELETE' && res.status === 403) {
        nextObserved.sawSasDelete403 = true;
      }
      if (hasSas && res.status === 403 && res.message.includes('rotated')) {
        nextObserved.sawKeyRotationRevocation = true;
      }
      if (!hasSas && prev.actingRole === 'Anonymous User' && method === 'GET' && res.status === 200) {
        nextObserved.sawAnonymousPublic200 = true;
      }
      if (!hasSas && prev.actingRole === 'Anonymous User' && (res.status === 403 || res.status === 404)) {
        nextObserved.sawAnonymousPrivate404Or403 = true;
      }
      if (!hasSas && prev.actingRole === 'Azure Contributor' && res.status === 403) {
        nextObserved.sawContributorDataDenied = true;
      }
      if (!hasSas && prev.actingRole === 'Storage Blob Data Reader' && method === 'PUT' && res.status === 403) {
        nextObserved.sawReaderUploadDenied = true;
      }

      const hostMatch = url.match(/https?:\/\/([^./]+)/);
      const logged = appendLog(prev, {
        accountName: hostMatch?.[1] ?? selectedAccount?.name ?? 'Unknown',
        operation: `REST ${method}`,
        actor: hasSas ? 'SAS Token' : prev.actingRole,
        statusCode: res.status,
        statusText: res.errorCode ?? res.statusText,
        category: 'Security',
        detail: `${method} ${url.split('?')[0]} (IP: ${clientIp}, ${protocol.toUpperCase()}) -> ${res.status} ${res.errorCode ?? res.statusText}`,
      });
      return { ...logged, observedEvents: nextObserved };
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive REST and URL Tester"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-2xl flex flex-col max-h-[90vh] text-xs">
        <div className="px-5 py-3.5 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
            <div>
              <h2 className="text-sm font-semibold text-[#201F1E] dark:text-white">
                Interactive REST / SAS URL Tester
              </h2>
              <p className="text-[11px] text-[#605E5C] dark:text-slate-400">
                Pipeline: Firewall → HTTPS → CORS → SAS Key/Policy/Expiry/Perms OR Identity ({state.actingRole}) → Archive/Lease/WORM
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close URL Tester"
            onClick={closeUrlTester}
            className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-5 space-y-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="HTTP Method"
              value={method}
              onChange={(e) => setMethod(e.target.value as HttpTestRequest['method'])}
              className="h-8 px-2.5 rounded font-mono font-semibold border border-[#D2D0CE] dark:border-[#343B4D] bg-[#FAF9F8] dark:bg-[#232938]"
            >
              <option value="GET">GET</option>
              <option value="LIST">LIST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
              <option value="OPTIONS">OPTIONS (CORS)</option>
            </select>
            <input
              type="text"
              required
              aria-label="Blob or SAS URL"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://<account>.blob.core.windows.net/<container>/<blob>?sv=...&sig=..."
              className="flex-1 min-w-[260px] h-8 px-2.5 rounded font-mono text-[11px] border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
            <button
              type="submit"
              className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Request</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label htmlFor="ut-proto" className="block text-[11px] text-[#605E5C] dark:text-slate-400 mb-0.5">
                Protocol
              </label>
              <select
                id="ut-proto"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as 'https' | 'http')}
                className="w-full h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              >
                <option value="https">https</option>
                <option value="http">http</option>
              </select>
            </div>
            <div>
              <label htmlFor="ut-ip" className="block text-[11px] text-[#605E5C] dark:text-slate-400 mb-0.5">
                Simulated Client IP
              </label>
              <input
                id="ut-ip"
                value={clientIp}
                onChange={(e) => setClientIp(e.target.value)}
                className="w-full h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="ut-origin" className="block text-[11px] text-[#605E5C] dark:text-slate-400 mb-0.5">
                Origin Header (CORS)
              </label>
              <input
                id="ut-origin"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="https://portal.contoso.com"
                className="w-full h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="ut-lease" className="block text-[11px] text-[#605E5C] dark:text-slate-400 mb-0.5">
                x-ms-lease-id (optional)
              </label>
              <input
                id="ut-lease"
                value={leaseId}
                onChange={(e) => setLeaseId(e.target.value)}
                placeholder="lease-..."
                className="w-full h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
          </div>

          {state.sasTokens.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap pt-1 text-[11px]">
              <span className="text-[#605E5C] dark:text-slate-400">Load recent SAS:</span>
              {state.sasTokens.slice(0, 3).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setUrl(s.fullUrl)}
                  className="px-2 py-0.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:border-[#0078D4] font-mono cursor-pointer"
                >
                  {s.sasType} ({s.permissions}) · {s.containerName ?? s.accountName}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Response Output */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!response ? (
            <div className="text-center py-8 text-[#605E5C] dark:text-slate-400">
              Click <strong>Send Request</strong> to run the full Azure Blob Storage authorization and state evaluation pipeline.
            </div>
          ) : (
            <>
              <div
                className={`p-3 rounded border font-mono ${
                  response.status >= 400
                    ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                    : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <div className="text-sm font-bold">
                  HTTP/1.1 {response.status} {response.statusText}
                  {response.errorCode ? ` (${response.errorCode})` : ''}
                </div>
                <div className="mt-1 font-sans text-xs">{response.message}</div>
              </div>

              {/* Step-by-step Evaluation Pipeline */}
              <div className="space-y-1.5">
                <div className="font-semibold text-[#201F1E] dark:text-white">Azure Evaluation Trace</div>
                <div className="border border-[#EDEBE9] dark:border-[#2A303E] rounded divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
                  {response.evaluationSteps.map((st, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-start gap-2">
                      {st.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <span className="font-semibold">{st.step}: </span>
                        <span className="text-[#605E5C] dark:text-slate-300">{st.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Response Headers */}
              <div className="space-y-1.5">
                <div className="font-semibold text-[#201F1E] dark:text-white">Response Headers</div>
                <pre className="p-3 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#111318] border border-[#EDEBE9] dark:border-[#2A303E] overflow-x-auto">
                  {Object.entries(response.headers)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join('\n')}
                </pre>
              </div>

              {response.bodyPreview && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#201F1E] dark:text-white">Response Body</div>
                  <pre className="p-3 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#111318] border border-[#EDEBE9] dark:border-[#2A303E] max-h-48 overflow-auto whitespace-pre-wrap">
                    {response.bodyPreview}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
