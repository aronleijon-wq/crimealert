import { withoutSplitSummaries } from '@/lib/summaries';
import { useState, useMemo } from 'react';
import { ChevronDown, Download, FileText, Table2, Calendar, Loader2 } from 'lucide-react';
import { Incident } from '@/data/mockIncidents';
import { useIsPremium } from '@/hooks/useIsPremium';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useArchiveEvents } from '@/hooks/useArchiveEvents';
import { areaFilter } from '@/lib/areaFilter';
import { useReportEvents } from '@/lib/reportEvents';
import { useToast } from '@/hooks/use-toast';

interface ExportDataProps {
  liveIncidents: Incident[];
  selectedArea?: string | null;
}

const RISK_LABELS: Record<string, string> = { low: 'Låg', medium: 'Medel', high: 'Hög' };
const TYPE_LABELS: Record<string, string> = {
  police: 'Polis',
  fire: 'Brand',
  ambulance: 'Ambulans',
  traffic: 'Trafik',
  other: 'Övrigt',
};

function parseIncidentTimestamp(value: string) {
  const trimmed = value.trim();

  if (trimmed.includes('T')) {
    return new Date(trimmed).getTime();
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length >= 3) {
    const paddedTime = parts[1].split(':').map((part) => part.padStart(2, '0')).join(':');
    return new Date(`${parts[0]}T${paddedTime}${parts[2]}`).getTime();
  }

  return new Date(trimmed).getTime();
}

function formatTime(value: string) {
  const timestamp = parseIncidentTimestamp(value);
  return Number.isNaN(timestamp) ? value : new Date(timestamp).toLocaleString('sv-SE');
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PRECISION_LABELS: Record<string, string> = {
  exact: 'Exakt',
  street: 'Gata',
  district: 'Stadsdel',
  area: 'Ort',
  api: 'Polisens position (kommun eller län)',
};

const policeLink = (url?: string) => (!url ? '' : url.startsWith('http') ? url : `https://polisen.se${url}`);

// Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
function csvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

/** Admins also get Polisen's own kind, how exact the position is and the link to the event */
function generateCSV(incidents: Incident[], admin = false): string {
  const header = ['Tid', 'Typ', 'Titel', 'Område', 'Beskrivning', 'Risk', 'Status', 'Lat', 'Lng', 'Källa',
    ...(admin ? ['Polisens sort', 'Platsnoggrannhet', 'Länk'] : [])];
  const rows = incidents.map((incident) => [
    csvCell(formatTime(incident.time)),
    csvCell(TYPE_LABELS[incident.type] || incident.type),
    csvCell(incident.title || ''),
    csvCell(incident.area || ''),
    csvCell(incident.description || ''),
    csvCell(RISK_LABELS[incident.risk] || incident.risk),
    csvCell(incident.status === 'active' ? 'Aktiv' : 'Avslutad'),
    csvCell(incident.lat),
    csvCell(incident.lng),
    csvCell(incident.source || ''),
    ...(admin ? [
      csvCell(incident.originalType || ''),
      csvCell(PRECISION_LABELS[incident.locationPrecision ?? ''] || incident.locationPrecision || ''),
      csvCell(policeLink(incident.url)),
    ] : []),
  ]);

  return [header.map(csvCell).join(','), ...rows.map((row) => row.join(','))].join('\n');
}

/** With texts (admins), each event is followed by Polisen's full description */
function generatePDFHtml(incidents: Incident[], range: string, withText = false): string {
  const now = new Date().toLocaleString('sv-SE');
  const rows = incidents
    .map(
      (incident) => `
    <tr>
      <td>${escapeHtml(formatTime(incident.time))}</td>
      <td>${escapeHtml(TYPE_LABELS[incident.type] || incident.type)}</td>
      <td>${escapeHtml(incident.title)}</td>
      <td>${escapeHtml(incident.area || '—')}</td>
      <td>${escapeHtml(RISK_LABELS[incident.risk] || incident.risk)}</td>
      <td>${escapeHtml(incident.status === 'active' ? 'Aktiv' : 'Avslutad')}</td>
    </tr>${withText && incident.description ? `
    <tr class="text"><td colspan="6">${escapeHtml(incident.description)}${incident.url ? `<div class="link">${escapeHtml(policeLink(incident.url))}</div>` : ''}</td></tr>` : ''}`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  body{font-family:Arial,sans-serif;margin:24px;color:#1a1a1a;font-size:11px}
  h1{font-size:18px;margin-bottom:4px}
  .meta{color:#666;font-size:10px;margin-bottom:16px}
  table{width:100%;border-collapse:collapse;margin-top:8px}
  th,td{border:1px solid #ddd;padding:5px 7px;text-align:left}
  th{background:#f4f4f4;font-weight:600;font-size:10px;text-transform:uppercase}
  tbody tr{page-break-inside:avoid}
  ${withText ? 'tbody tr:not(.text){background:#f4f4f4;font-weight:600}tr.text td{white-space:pre-wrap;line-height:1.45;font-size:10.5px;padding-bottom:9px}.link{color:#777;font-size:9px;margin-top:4px}' : 'tr:nth-child(even){background:#fafafa}'}
</style></head><body>
  <h1>CrimeAlert — Händelserapport</h1>
  <div class="meta">${escapeHtml(range)} · Exporterad ${escapeHtml(now)} · ${incidents.length} händelser</div>
  <table><thead><tr><th>Tid</th><th>Typ</th><th>Titel</th><th>Område</th><th>Risk</th><th>Status</th></tr></thead>
  <tbody>${rows}</tbody></table>
</body></html>`;
}

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(incidents: Incident[], range: string, withText = false) {
  const html = generatePDFHtml(incidents, range, withText);
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.write(html);
  printWindow.document.close();
  setTimeout(() => {
    printWindow.print();
  }, 400);
  return true;
}

/** 'alla' is the whole archive, for admins only */
type Range = '24h' | '7d' | '30d' | '60d' | 'alla';

const RANGES: { value: Range; label: string; admin?: boolean }[] = [
  { value: '24h', label: 'Senaste 24h' },
  { value: '7d', label: '7 dagar' },
  { value: '30d', label: '30 dagar' },
  { value: '60d', label: '60 dagar' },
  { value: 'alla', label: 'Sedan start', admin: true },
];

const ExportData = ({ liveIncidents, selectedArea }: ExportDataProps) => {
  const { isPremium } = useIsPremium();
  const isAdmin = useIsAdmin();
  const allowed = isPremium || isAdmin;
  // Closed until asked for: it sits last on the page and fetches nothing before it is opened
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<Range>('24h');
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();

  const needsArchive = range !== '24h';
  const archiveDays = range === 'alla' ? null : range === '60d' ? 60 : range === '30d' ? 30 : 7;
  const { incidents: archiveIncidents, loading: archiveLoading } = useArchiveEvents(archiveDays, open && needsArchive && allowed && (range !== 'alla' || isAdmin));

  const filtered24h = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return liveIncidents.filter((incident) => {
      const timestamp = parseIncidentTimestamp(incident.time);
      return !Number.isNaN(timestamp) && timestamp >= cutoff;
    });
  }, [liveIncidents]);

  // Medborgarrapporter are exported with Polisen's events; the "Källa" column tells them apart
  const { reports } = useReportEvents(range === '24h' ? 1 : archiveDays, open && allowed && (range !== 'alla' || isAdmin));
  const timeFiltered = needsArchive ? archiveIncidents : filtered24h;
  const sourceIncidents = useMemo(() => {
    const inArea = areaFilter(selectedArea);
    return [...withoutSplitSummaries(timeFiltered), ...reports]
      .filter(inArea)
      .sort((a, b) => parseIncidentTimestamp(b.time) - parseIncidentTimestamp(a.time));
  }, [timeFiltered, reports, selectedArea]);
  const rangeLabel = range === '24h' ? 'Senaste 24h' : archiveDays === null ? 'Sedan start' : `Senaste ${archiveDays} dagar`;

  const handleExport = (format: 'csv' | 'pdf') => {
    if (!allowed) return;
    if (sourceIncidents.length === 0) {
      toast({
        title: 'Inga händelser',
        description: 'Det finns inga händelser att exportera för vald period.',
        variant: 'destructive',
      });
      return;
    }

    setExporting(true);
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      if (format === 'csv') {
        downloadFile(generateCSV(sourceIncidents, isAdmin), `crimealert-${range}-${dateStr}.csv`, 'text/csv;charset=utf-8');
        toast({ title: 'CSV exporterad', description: `${sourceIncidents.length} händelser nedladdade.` });
        return;
      }

      const ok = downloadPDF(sourceIncidents, rangeLabel, isAdmin);
      if (!ok) {
        toast({ title: 'Popup blockerad', description: 'Tillåt popups för att skriva ut PDF.', variant: 'destructive' });
      } else {
        toast({ title: 'PDF redo', description: 'Använd utskriftsdialogen för att spara som PDF.' });
      }
    } finally {
      setExporting(false);
    }
  };

  if (!allowed) return null;

  return (
    <div className="rounded-2xl bg-[#1c1c1e] text-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left active:opacity-60"
      >
        <Download className="h-5 w-5 shrink-0 text-white/60" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">Ladda ner händelserna</span>
          <span className="block text-[13px] text-white/60">Som tabell (CSV) eller utskrift (PDF).</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-white/60 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {open && (
      <div className="px-4 pb-4">
      <div className="mb-3 flex flex-wrap gap-2">
        {RANGES.filter((r) => !r.admin || isAdmin).map(({ value, label }) => (
          <button
            key={value}
            onClick={() => setRange(value)}
            className={`flex items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[14px] font-medium transition ${
              range === value ? 'bg-white text-black' : 'bg-[#2c2c2e] text-white hover:bg-[#3a3a3c]'
            }`}
          >
            {/* Four ranges fit a phone's width on one line without the icons */}
            <Calendar className="hidden w-3 h-3 sm:block" />
            {label}
          </button>
        ))}
      </div>

      <p className="mb-3 text-[13px] text-white/60">
        {needsArchive && archiveLoading ? 'Hämtar data...' : `${sourceIncidents.length} händelser tillgängliga${selectedArea ? ` i ${selectedArea}` : ''}`}
      </p>

      <div className="flex gap-2">
        <button
          onClick={() => handleExport('csv')}
          disabled={exporting || archiveLoading}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#2c2c2e] text-[16px] font-semibold text-white transition hover:bg-[#3a3a3c] disabled:opacity-50"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Table2 className="h-4 w-4" />}
          CSV
        </button>
        <button
          onClick={() => handleExport('pdf')}
          disabled={exporting || archiveLoading}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#ff453a] text-[16px] font-semibold text-white transition hover:bg-[#ff453a]/90 disabled:opacity-50"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
          PDF
        </button>
      </div>
      </div>
      )}
    </div>
  );
};

export default ExportData;
