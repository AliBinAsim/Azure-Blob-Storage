import React, { useState } from 'react';
import { Globe, RefreshCw, X } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';

export function StaticSitePreviewModal() {
  const { state, staticSitePreviewAccountId, closeStaticSitePreview } = useSandbox();
  const [pathInput, setPathInput] = useState('/');

  if (!staticSitePreviewAccountId) return null;

  const account = state.accounts.find((a) => a.id === staticSitePreviewAccountId);
  if (!account) return null;

  const webContainer = account.containers.find((c) => c.name === '$web' && !c.isDeleted);
  const requestedPath = pathInput.trim().replace(/^\/+/, '') || account.staticWebsiteIndexDoc || 'index.html';

  const matchedBlob = webContainer?.blobs.find((b) => !b.isDeleted && b.name === requestedPath);
  const errorBlob = webContainer?.blobs.find(
    (b) => !b.isDeleted && b.name === (account.staticWebsiteErrorDoc || '404.html')
  );

  const is404 = !matchedBlob;
  const renderedHtml = matchedBlob?.content
    ? matchedBlob.content
    : errorBlob?.content
      ? errorBlob.content
      : `<!DOCTYPE html><html><body style="font-family:system-ui;padding:40px;color:#334155;"><h2>404 WebContentNotFound</h2><p>Could not find <code>${requestedPath}</code> in <code>$web</code> container, and no custom <code>${account.staticWebsiteErrorDoc}</code> was uploaded.</p></body></html>`;

  const hostUrl = `https://${account.name}.z13.web.core.windows.net`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Static Website Primary Endpoint Preview"
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl h-[82vh] bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Simulated Browser Chrome */}
        <div className="px-4 py-2.5 bg-[#F3F2F1] dark:bg-[#212530] border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Globe className="w-4 h-4 text-[#0078D4] shrink-0" />
            <div className="flex items-center flex-1 bg-white dark:bg-[#161B26] border border-[#D2D0CE] dark:border-[#343B4D] rounded px-2.5 h-7 font-mono text-[11px]">
              <span className="text-[#605E5C] dark:text-slate-400 shrink-0">{hostUrl}</span>
              <input
                type="text"
                aria-label="Static website path"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                className="flex-1 bg-transparent focus:outline-none text-[#201F1E] dark:text-slate-100 ml-0.5"
              />
            </div>
            <span
              className={`font-mono font-semibold text-[11px] shrink-0 ${
                is404 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {is404 ? '404 Not Found' : '200 OK'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPathInput('/')}
              className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-white dark:hover:bg-[#2E364A] cursor-pointer"
            >
              Index
            </button>
            <button
              type="button"
              onClick={() => setPathInput('/missing-page')}
              className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-white dark:hover:bg-[#2E364A] cursor-pointer"
            >
              Test 404
            </button>
            <button
              type="button"
              aria-label="Close preview"
              onClick={closeStaticSitePreview}
              className="h-7 w-7 rounded hover:bg-[#E1DFDD] dark:hover:bg-[#2E364A] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sandboxed Live HTML Frame */}
        <iframe
          title="Azure Static Website Preview"
          sandbox="allow-scripts"
          srcDoc={renderedHtml}
          className="flex-1 w-full bg-white"
        />

        <div className="px-4 py-2 bg-[#FAF9F8] dark:bg-[#212530] border-t border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between text-[11px] text-[#605E5C] dark:text-slate-400">
          <span>
            Serving from <code className="font-mono">{account.name}/$web/{is404 ? account.staticWebsiteErrorDoc : requestedPath}</code>
          </span>
          <span className="inline-flex items-center gap-1">
            <RefreshCw className="w-3 h-3" />
            TLS {account.minTlsVersion} · Static Website Hosting
          </span>
        </div>
      </div>
    </div>
  );
}
