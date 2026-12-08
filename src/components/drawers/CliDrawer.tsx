import React, { useEffect, useRef, useState } from 'react';
import { Play, Terminal, Trash2, X } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { executeCliCommand } from '../../engine/cliExecutor';

interface CliLine {
  id: string;
  command: string;
  output: string;
  isError: boolean;
}

export function CliDrawer() {
  const { state, setState, showCliDrawer, setShowCliDrawer, selectedAccount } = useSandbox();
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [lines, setLines] = useState<CliLine[]>([
    {
      id: 'welcome',
      command: 'az --version',
      output:
        'azure-cli 2.67.0 (Azure Blob Studio Simulator)\nazcopy 10.27.0 — Commands directly read & mutate live Portal state. Type "help" for examples.',
      isError: false,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines, showCliDrawer]);

  if (!showCliDrawer) return null;

  const accName = selectedAccount?.name ?? state.accounts[0]?.name ?? 'stsandboxdemo01';
  const cntName = selectedAccount?.containers.find((c) => !c.isDeleted)?.name ?? 'app-data';

  const quickExamples = [
    'az storage account list',
    `az storage container create --name cli-logs --account-name ${accName}`,
    `az storage blob upload --account-name ${accName} --container-name ${cntName} --name cli-test.txt --data "Hello from Azure CLI" --tier Hot`,
    `az storage blob list --account-name ${accName} --container-name ${cntName} --output table`,
    'help',
  ];

  const runCmd = (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    if (cmd.toLowerCase() === 'clear') {
      setLines([]);
      setInput('');
      return;
    }
    const res = executeCliCommand(state, cmd);
    setState(res.nextState);
    setLines((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, command: cmd, output: res.output, isError: res.isError },
    ]);
    setHistory((prev) => [cmd, ...prev.slice(0, 30)]);
    setHistoryIdx(-1);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault();
      const next = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(next);
      setInput(history[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setInput('');
      } else {
        const next = historyIdx - 1;
        setHistoryIdx(next);
        setInput(history[next]);
      }
    }
  };

  return (
    <section
      aria-label="Azure CLI and AzCopy Terminal"
      className="h-72 shrink-0 bg-[#12161F] text-[#E5E7EB] border-t border-[#2D323E] flex flex-col z-30"
    >
      {/* Terminal Header */}
      <div className="h-9 px-4 bg-[#1A202E] border-b border-[#2D323E] flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-white">
          <Terminal className="w-3.5 h-3.5 text-[#58A6FF]" />
          <span>Azure Cloud Shell — az storage &amp; azcopy</span>
          <span className="text-[11px] font-normal text-slate-400 hidden sm:inline">
            · Acting as {state.actingRole}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLines([])}
            className="h-6 px-2 rounded hover:bg-white/10 text-slate-300 flex items-center gap-1 cursor-pointer text-[11px]"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            aria-label="Close CLI drawer"
            onClick={() => setShowCliDrawer(false)}
            className="h-6 w-6 rounded hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Example Bar */}
      <div className="px-4 py-1.5 bg-[#161B26] border-b border-[#252B3B] flex items-center gap-1.5 overflow-x-auto text-[11px]">
        <span className="text-slate-400 shrink-0">Quick run:</span>
        {quickExamples.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => runCmd(ex)}
            className="px-2 py-0.5 rounded bg-[#232938] hover:bg-[#2E364A] text-[#93C5FD] font-mono whitespace-nowrap shrink-0 cursor-pointer"
          >
            {ex.length > 46 ? ex.slice(0, 46) + '…' : ex}
          </button>
        ))}
      </div>

      {/* Output Log */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-2.5 font-mono text-xs space-y-2.5">
        {lines.map((l) => (
          <div key={l.id} className="space-y-1">
            <div className="text-[#60A5FA]">
              <span className="text-emerald-400">azure@sandbox</span>:~$ {l.command}
            </div>
            {l.output && (
              <pre
                className={`whitespace-pre-wrap break-all leading-relaxed ${
                  l.isError ? 'text-red-400' : 'text-slate-200'
                }`}
              >
                {l.output}
              </pre>
            )}
          </div>
        ))}
      </div>

      {/* Input Prompt */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runCmd(input);
        }}
        className="px-4 py-2 bg-[#161B26] border-t border-[#252B3B] flex items-center gap-2 font-mono text-xs"
      >
        <span className="text-emerald-400 shrink-0">azure@sandbox:~$</span>
        <input
          type="text"
          aria-label="Azure CLI command input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type az storage ... or azcopy copy ... (or 'help')"
          className="flex-1 bg-transparent text-white placeholder:text-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          className="h-7 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-sans font-semibold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Play className="w-3 h-3" />
          <span>Run</span>
        </button>
      </form>
    </section>
  );
}
