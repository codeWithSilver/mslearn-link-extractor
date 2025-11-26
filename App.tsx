import React, { useState, useMemo, useCallback } from "react";
import { scrapeMsLearn, validateMsLearnUrl } from "./services/scraper";
import { Collection } from "./types";
import {
  Link2,
  Copy,
  CheckCircle,
  Loader2,
  ExternalLink,
  Layers,
  Box,
  ChevronDown,
  ChevronRight,
  FileText,
  AlertCircle,
} from "lucide-react";

/**
 * Robust clipboard copy with fallback for older browsers
 */
async function copyToClipboard(text: string): Promise<boolean> {
  // Try modern Clipboard API first
  if (
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn("Clipboard API failed, trying fallback:", err);
    }
  }

  // Fallback: Create a textarea element
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;

    // Prevent scrolling to bottom
    textArea.style.position = "fixed";
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.width = "2em";
    textArea.style.height = "2em";
    textArea.style.padding = "0";
    textArea.style.border = "none";
    textArea.style.outline = "none";
    textArea.style.boxShadow = "none";
    textArea.style.background = "transparent";
    textArea.style.opacity = "0";

    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    const successful = document.execCommand("copy");
    document.body.removeChild(textArea);

    if (successful) {
      return true;
    }
  } catch (err) {
    console.error("Fallback copy failed:", err);
  }

  return false;
}

const App: React.FC = () => {
  const [url, setUrl] = useState("");
  const [collection, setCollection] = useState<Collection | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedStructure, setCopiedStructure] = useState(false);
  const [copiedUnitId, setCopiedUnitId] = useState<string | null>(null);

  // State for accordion expansion
  const [expandedModules, setExpandedModules] = useState<
    Record<string, boolean>
  >({});

  // URL validation for real-time feedback
  const urlValidation = useMemo(() => {
    if (!url.trim()) return null;
    return validateMsLearnUrl(url);
  }, [url]);

  // Copy a single unit URL
  const handleCopyUnit = useCallback(
    async (unitId: string, unitUrl: string) => {
      const success = await copyToClipboard(unitUrl);
      if (success) {
        setCopiedUnitId(unitId);
        setTimeout(() => setCopiedUnitId(null), 1500);
      } else {
        setError("Failed to copy. Try selecting the text manually.");
      }
    },
    []
  );

  const handleExtract = async () => {
    if (!url || (urlValidation && !urlValidation.valid)) return;

    setLoading(true);
    setCollection(null);
    setError(null);
    setCopied(false);
    setCopiedStructure(false);
    setProgress("Initializing...");

    try {
      const result = await scrapeMsLearn(url.trim(), (msg) => setProgress(msg));
      setCollection(result);

      // Expand all by default
      const allExpanded: Record<string, boolean> = {};
      result.modules.forEach((m) => (allExpanded[m.id] = true));
      setExpandedModules(allExpanded);

      // Check if any modules failed
      const failedModules = result.modules.filter((m) => m.units.length === 0);
      if (
        failedModules.length > 0 &&
        failedModules.length < result.modules.length
      ) {
        setError(
          `Warning: ${failedModules.length} module(s) may have incomplete data.`
        );
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "An unexpected error occurred";
      setError(`Failed to process URL: ${errorMessage}`);
      console.error(err);
    } finally {
      setLoading(false);
      setProgress("");
    }
  };

  const allUnits = useMemo(() => {
    if (!collection) return [];
    return collection.modules.flatMap((m) => m.units);
  }, [collection]);

  const handleCopyAll = async () => {
    if (!allUnits.length) return;
    const links = allUnits.map((u) => u.url).join("\n");

    const success = await copyToClipboard(links);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setError(
        "Failed to copy links. Try using the browser's copy function manually."
      );
    }
  };

  const handleCopyStructure = async () => {
    if (!collection) return;

    let text = `CONTEXT STRUCTURE: ${
      collection.type === "learning_path"
        ? "MICROSOFT LEARN LEARNING PATH"
        : "MICROSOFT LEARN MODULE"
    }\n`;
    text += `TITLE: ${collection.title}\n`;
    text += `SOURCE URL: ${collection.url}\n\n`;
    text += `HIERARCHY:\n`;

    collection.modules.forEach((mod, idx) => {
      text += `\nMODULE ${idx + 1}: ${mod.title}\n`;
      if (mod.units.length > 0) {
        mod.units.forEach((unit) => {
          text += `  - Unit: ${unit.title} (${unit.url})\n`;
        });
      } else {
        text += `  (No units available)\n`;
      }
    });

    const success = await copyToClipboard(text);
    if (success) {
      setCopiedStructure(true);
      setTimeout(() => setCopiedStructure(false), 2000);
    } else {
      setError(
        "Failed to copy hierarchy. Try using the browser's copy function manually."
      );
    }
  };

  const toggleModule = (id: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col">
      {/* Header */}
      <header className="bg-slate-900 border-b border-slate-800 p-4 sticky top-0 z-50">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold">
              <Link2 size={20} />
            </div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-transparent">
              MS Learn Link Extractor
            </h1>
          </div>
          <div className="text-sm text-slate-400 hidden md:block">
            For NotebookLM & Study Prep
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full p-6 flex flex-col gap-8">
        {/* Input Section */}
        <div className="bg-slate-900 rounded-xl border border-slate-800 p-8 shadow-lg">
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Microsoft Learn URL (Module or Learning Path)
          </label>
          <div className="flex gap-3 flex-col sm:flex-row">
            <div className="flex-1 relative">
              <input
                type="text"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError(null);
                }}
                placeholder="https://learn.microsoft.com/.../paths/name/ OR .../modules/name/"
                className={`w-full bg-slate-950 border rounded-lg px-4 py-3 text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none transition-all ${
                  urlValidation && !urlValidation.valid
                    ? "border-red-500/50 focus:ring-red-500"
                    : urlValidation?.valid
                    ? "border-green-500/50"
                    : "border-slate-700"
                }`}
              />
              {urlValidation && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  {urlValidation.valid ? (
                    <span className="text-xs bg-green-900/50 text-green-400 px-2 py-1 rounded">
                      {urlValidation.type === "path"
                        ? "Learning Path"
                        : "Module"}
                    </span>
                  ) : (
                    <AlertCircle size={18} className="text-red-400" />
                  )}
                </div>
              )}
            </div>
            <button
              onClick={handleExtract}
              disabled={
                loading || !url || (urlValidation && !urlValidation.valid)
              }
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg px-6 py-3 flex items-center justify-center gap-2 transition-colors whitespace-nowrap min-w-[160px]"
            >
              {loading ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <Layers size={18} />
              )}
              {loading ? "Extracting..." : "Extract Links"}
            </button>
          </div>

          {/* Validation Error */}
          {urlValidation && !urlValidation.valid && (
            <div className="mt-3 text-sm text-red-400 flex items-center gap-2">
              <AlertCircle size={14} />
              {urlValidation.error}
            </div>
          )}

          {/* Progress */}
          {loading && progress && (
            <div className="mt-3 text-sm text-blue-400 animate-pulse flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" />
              {progress}
            </div>
          )}

          {/* Error Message */}
          {error && !loading && (
            <div className="mt-3 text-sm text-amber-400 bg-amber-900/20 border border-amber-800/50 rounded-lg p-3 flex items-start gap-2">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-xs text-slate-500 mt-3">
            Works with both <strong>Learning Paths</strong> (extracts all
            modules) and individual <strong>Modules</strong>.
          </p>
        </div>

        {/* Results Section */}
        {collection && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in">
            {/* Left Col: Summary & Copy */}
            <div className="lg:col-span-1 space-y-6">
              <div className="bg-slate-900 rounded-xl border border-slate-800 p-6 sticky top-24">
                <div className="mb-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-400 bg-blue-900/20 px-2 py-1 rounded">
                    {collection.type === "learning_path"
                      ? "Learning Path"
                      : "Module"}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-white mb-4 leading-tight">
                  {collection.title}
                </h2>

                <div className="flex flex-col gap-2 mb-6 text-sm text-slate-400">
                  <div className="flex justify-between border-b border-slate-800 pb-2">
                    <span>Modules</span>
                    <span className="text-slate-200 font-mono">
                      {collection.modules.length}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 pb-2">
                    <span>Total Units</span>
                    <span className="text-slate-200 font-mono">
                      {allUnits.length}
                    </span>
                  </div>
                </div>

                {allUnits.length > 0 ? (
                  <div className="space-y-4">
                    {/* Copy Links Button */}
                    <div>
                      <button
                        onClick={handleCopyAll}
                        className={`w-full py-3 px-4 rounded-lg font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
                          copied
                            ? "bg-green-600 text-white"
                            : "bg-blue-600 hover:bg-blue-500 text-white"
                        }`}
                      >
                        {copied ? (
                          <CheckCircle size={18} />
                        ) : (
                          <Copy size={18} />
                        )}
                        {copied ? "Copied All Links!" : "Copy All Links"}
                      </button>
                      <p className="text-xs text-slate-500 mt-2 text-center">
                        Raw list of URLs. Paste into NotebookLM "Sources".
                      </p>
                    </div>

                    {/* Copy Hierarchy Button */}
                    <div>
                      <button
                        onClick={handleCopyStructure}
                        className={`w-full py-3 px-4 rounded-lg font-bold flex items-center justify-center gap-2 transition-all shadow-lg border border-slate-700 ${
                          copiedStructure
                            ? "bg-emerald-600 text-white border-transparent"
                            : "bg-slate-800 hover:bg-slate-750 text-blue-400 hover:text-blue-300"
                        }`}
                      >
                        {copiedStructure ? (
                          <CheckCircle size={18} />
                        ) : (
                          <FileText size={18} />
                        )}
                        {copiedStructure
                          ? "Copied Context!"
                          : "Copy Hierarchy Context"}
                      </button>
                      <p className="text-xs text-slate-500 mt-2 text-center">
                        Text outline of the modules and units. Paste into
                        NotebookLM notes/chat for context.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-red-900/20 border border-red-900/50 rounded text-xs text-red-300">
                    No units found. Please check the URL.
                  </div>
                )}
              </div>
            </div>

            {/* Right Col: Link List */}
            <div className="lg:col-span-2">
              <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden flex flex-col min-h-[600px]">
                <div className="bg-slate-950 border-b border-slate-800 p-3 flex justify-between items-center">
                  <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
                    <Box size={14} /> Structure Preview
                  </h3>
                  <a
                    href={collection.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-blue-500 hover:text-blue-400 flex items-center gap-1"
                  >
                    Open Source <ExternalLink size={12} />
                  </a>
                </div>

                {/* Module List */}
                <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-4">
                  {collection.modules.map((mod, mIdx) => (
                    <div
                      key={mod.id}
                      className="border border-slate-800 rounded-lg bg-slate-950/30 overflow-hidden"
                    >
                      {/* Module Header */}
                      <button
                        onClick={() => toggleModule(mod.id)}
                        className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <span className="flex-shrink-0 w-6 h-6 rounded-full bg-slate-700 text-xs flex items-center justify-center font-mono text-slate-300">
                            {mIdx + 1}
                          </span>
                          <span className="text-sm font-medium text-slate-200 truncate">
                            {mod.title}
                          </span>
                          <span className="text-xs text-slate-500 flex-shrink-0 ml-2">
                            ({mod.units.length} units)
                          </span>
                        </div>
                        {expandedModules[mod.id] ? (
                          <ChevronDown size={16} className="text-slate-400" />
                        ) : (
                          <ChevronRight size={16} className="text-slate-400" />
                        )}
                      </button>

                      {/* Unit List */}
                      {expandedModules[mod.id] && (
                        <div className="p-2 space-y-1 bg-slate-950/50">
                          {mod.units.length > 0 ? (
                            mod.units.map((unit) => (
                              <div
                                key={unit.id}
                                className="group flex items-center gap-3 p-2 rounded hover:bg-slate-900 transition-colors pl-10"
                              >
                                <div
                                  className={`w-1 h-1 rounded-full transition-colors ${
                                    copiedUnitId === unit.id
                                      ? "bg-green-500"
                                      : "bg-slate-600 group-hover:bg-blue-500"
                                  }`}
                                ></div>
                                <a
                                  href={unit.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex-1 text-xs text-slate-400 hover:text-blue-400 truncate font-mono"
                                >
                                  {unit.url}
                                </a>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCopyUnit(unit.id, unit.url);
                                  }}
                                  className={`transition-all ${
                                    copiedUnitId === unit.id
                                      ? "opacity-100 text-green-400"
                                      : "opacity-0 group-hover:opacity-100 text-slate-600 hover:text-blue-400"
                                  }`}
                                  title={
                                    copiedUnitId === unit.id
                                      ? "Copied!"
                                      : "Copy link"
                                  }
                                >
                                  {copiedUnitId === unit.id ? (
                                    <CheckCircle size={12} />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                </button>
                              </div>
                            ))
                          ) : (
                            <div className="text-xs text-slate-600 italic pl-10 py-2">
                              No units extracted for this module.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
