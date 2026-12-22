import { ChangeEvent, FormEvent, useState } from 'react';

interface ImportGraphModalProps {
  onClose: () => void;
  onImport: (
    rawJson: string,
    options: { allowCycles: boolean; replaceExisting: boolean },
  ) => Promise<boolean>;
}

const AI_SCAN_PROMPT = `Scan this codebase (dependencies, config/docker-compose, internal modules/services, and external APIs/DBs/queues) and output ONLY valid JSON in the exact schema below—no markdown fences or extra text.

Schema:
{
  "nodes": [
    { "name": "PostgreSQL", "type": "DATABASE" },
    { "name": "AuthService", "type": "SERVICE" }
  ],
  "edges": [
    { "sourceName": "PostgreSQL", "targetName": "AuthService", "dependencyType": "HARD" }
  ]
}

Rules:
- Allowed node "type": "DATABASE" | "SERVICE" | "QUEUE" | "CLIENT" | "EXTERNAL"
- Allowed edge "dependencyType": "HARD" | "SOFT"
- Edge direction is Provider -> Dependent (if AuthService depends on PostgreSQL, sourceName is "PostgreSQL" and targetName is "AuthService").
- Include circular dependencies if they exist in the code.`;

export function ImportGraphModal({ onClose, onImport }: ImportGraphModalProps) {
  const [rawJson, setRawJson] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [allowCycles, setAllowCycles] = useState(true);
  const [replaceExisting, setReplaceExisting] = useState(true);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_SCAN_PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in non-HTTPS contexts
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setRawJson(await file.text());
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rawJson.trim() || importing) return;
    try {
      setImporting(true);
      setError(null);
      const ok = await onImport(rawJson, { allowCycles, replaceExisting });
      if (ok) onClose();
      else setError('Import failed. Please check the JSON format.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="sidebar__header">
          <h2 className="sidebar__title">Import Graph JSON</h2>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="instruction-box">
          <div className="instruction-box__header">
            <span>
              Paste or upload <code>{'{ nodes, edges }'}</code>, OpenTelemetry{' '}
              <code>{'{ resourceSpans }'}</code>, or <code>{'{ spans }'}</code> JSON—or send live
              traces to <code>POST /graph/ingest-traces</code>:
            </span>
          </div>
          <div className="btn-grid">
            <button type="button" onClick={() => void handleCopyPrompt()}>
              {copied ? 'Prompt Copied!' : 'Copy AI Scan Prompt'}
            </button>
            <label
              className="btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Upload .json File
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <textarea
          placeholder='{ "nodes": [...], "edges": [...] } OR OpenTelemetry { "resourceSpans": [...] } / { "spans": [...] }'
          value={rawJson}
          onChange={(e) => setRawJson(e.target.value)}
        />

        <div className="checkbox-row">
          <label>
            <input
              type="checkbox"
              checked={allowCycles}
              onChange={(e) => setAllowCycles(e.target.checked)}
            />
            Allow Cycles (Audit Mode)
          </label>
          <label>
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
            />
            Replace Existing Graph
          </label>
        </div>

        <button type="submit" disabled={!rawJson.trim() || importing}>
          {importing ? 'Importing...' : 'Import Graph'}
        </button>
      </form>
    </div>
  );
}
