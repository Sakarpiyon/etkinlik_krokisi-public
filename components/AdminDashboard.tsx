
import React, { useState } from 'react';
import { 
  FileText, Map as MapIcon, CheckCircle2, AlertCircle, Trash2, 
  Database, Loader2, ChevronLeft, ChevronRight, Upload, 
  FileJson, Table, ArrowRight, X, Check, CheckSquare, Square 
} from 'lucide-react';
import { AppState, Firm } from '../types';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import readXlsxFile from 'read-excel-file';

interface AdminDashboardProps {
  state: AppState;
  onUpdateState: (newState: Partial<AppState>) => void;
  onResetProject: () => void;
  canStartMapping: boolean;
  onStartMapping: () => void;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({
  state,
  onUpdateState,
  onResetProject,
  canStartMapping,
  onStartMapping
}) => {
  const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
  const [isProcessingMap, setIsProcessingMap] = useState(false);
  const [isProcessingExcel, setIsProcessingExcel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [showMappingModal, setShowMappingModal] = useState(false);
  const [rawExcelData, setRawExcelData] = useState<any[][]>([]);
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [mappings, setMappings] = useState({ name: 0, hall: 1, booth: 2 });

  const handleResetClick = () => {
    onResetProject();
    setError(null);
    setPdfDoc(null);
    setCurrentPage(1);
    setTotalPages(0);
    setRawExcelData([]);
    setShowMappingModal(false);
    setHasHeaderRow(true);
    setMappings({ name: 0, hall: 1, booth: 2 });
  };

  const handleMapUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Dosya boyutu cok buyuk. En fazla 20MB dosya yukleyin.');
      inputEl.value = '';
      return;
    }
    setIsProcessingMap(true);
    try {
      const lowerName = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
      if (isPdf) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const arrayBuffer = await file.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        setCurrentPage(1);
        const imageDataUrl = await renderPdfPage(1, doc);
        onUpdateState({ mapImage: imageDataUrl });
      } else {
        const reader = new FileReader();
        reader.onload = (event) => onUpdateState({ mapImage: event.target?.result as string });
        reader.readAsDataURL(file);
      }
    } catch (err: any) { setError(err?.message || 'Plan yuklenemedi.'); } 
    finally {
      setIsProcessingMap(false);
      inputEl.value = '';
    }
  };

  const PDF_RENDER_SCALE = 4.0;

  const renderPdfPage = async (pageNumber: number, doc: any = pdfDoc): Promise<string> => {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    await page.render({ canvasContext: context, viewport }).promise;
    return canvas.toDataURL('image/png');
  };

  const handlePdfPageChange = async (pageNumber: number) => {
    if (!pdfDoc) return;
    setIsProcessingMap(true);
    try {
      const imageDataUrl = await renderPdfPage(pageNumber, pdfDoc);
      setCurrentPage(pageNumber);
      onUpdateState({ mapImage: imageDataUrl });
    } catch (err: any) {
      setError(err.message || 'PDF sayfasi yuklenemedi.');
    } finally {
      setIsProcessingMap(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx')) {
      setError('Gecersiz dosya tipi. Lutfen .xlsx secin.');
      inputEl.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Excel dosyasi cok buyuk. En fazla 20MB dosya yukleyin.');
      inputEl.value = '';
      return;
    }
    setIsProcessingExcel(true);
    try {
      const rows = await readXlsxFile(file);
      const jsonData: any[][] = rows
        .map((row) => row.map((cell) => (cell == null ? '' : String(cell))))
        .filter((row) => row.some((cell) => String(cell).trim() !== ''));
      if (!jsonData || jsonData.length === 0) {
        setError("Excel dosyasi bos gorunuyor.");
        return;
      }
      setRawExcelData(jsonData);
      setHasHeaderRow(true);
      setMappings({ name: 0, hall: 1, booth: 2 });
      setShowMappingModal(true);
    } catch (err: any) {
      setError(err?.message || "Excel hatasi.");
    } finally {
      setIsProcessingExcel(false);
      inputEl.value = '';
    }
  };

  const finalizeImport = () => {
    const startIdx = hasHeaderRow ? 1 : 0; 
    const parsedFirms: Firm[] = rawExcelData.slice(startIdx).filter(row => row.length > 0).map((row, index) => ({
      id: `f-${index}-${Date.now()}`,
      name: String(row[mappings.name] || "İsimsiz"),
      hall: String(row[mappings.hall] || "-"),
      boothNumber: String(row[mappings.booth] || ""),
    })).filter(f => f.boothNumber !== "");
    onUpdateState({ firms: parsedFirms });
    setShowMappingModal(false);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 p-4">
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 flex items-start justify-between gap-4">
          <p className="text-xs font-bold text-red-700 uppercase tracking-wide">{error}</p>
          <button
            onClick={() => setError(null)}
            className="text-[10px] font-black uppercase text-red-600 hover:text-red-800"
          >
            Kapat
          </button>
        </div>
      )}
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-black text-slate-800 uppercase italic">Veri Kaynakları</h2>
        <div className="flex items-center gap-3">
          <button
            onClick={handleResetClick}
            className="px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest bg-slate-200 text-slate-700 shadow-sm hover:bg-slate-300"
          >
            Ekrani Temizle
          </button>
          <button
            onClick={onStartMapping}
            disabled={!canStartMapping}
            className="px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest bg-blue-600 text-white shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Haritalandirmaya Basla
          </button>
        </div>
      </div>

      {showMappingModal && (
        <div className="fixed inset-0 bg-slate-900/90 z-[300] flex items-center justify-center p-6">
          <div className="bg-white rounded-[2rem] w-full max-w-4xl p-10 overflow-hidden flex flex-col max-h-[90vh]">
            <h3 className="text-2xl font-black mb-6 uppercase">Excel Eşleştirme</h3>
            <p className="text-[11px] text-slate-500 font-bold mb-4">
              Varsayilan kolon sirasi: 1. sutun = Firma Adi, 2. sutun = Salon/Hall, 3. sutun = Stant No
            </p>
            <div className="flex items-center gap-3 mb-6">
              <input
                id="excel-header"
                type="checkbox"
                checked={hasHeaderRow}
                onChange={(e) => setHasHeaderRow(e.target.checked)}
                className="w-5 h-5"
              />
              <label htmlFor="excel-header" className="text-xs font-bold text-slate-600">
                İlk satır başlık (header) içeriyor
              </label>
            </div>

            <div className="mb-8 border rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                İlk 5 satır önizleme
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <tbody>
                    {rawExcelData.slice(0, 5).map((row, rowIndex) => (
                      <tr key={`row-${rowIndex}`} className={hasHeaderRow && rowIndex === 0 ? 'bg-yellow-100' : ''}>
                        {row.slice(0, 6).map((cell, cellIndex) => (
                          <td key={`cell-${rowIndex}-${cellIndex}`} className="border-t px-3 py-2 text-slate-700">
                            {String(cell ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4 mb-8">
              <div><label className="text-[10px] font-black uppercase">Firma Adı</label>
                <select className="w-full p-3 border rounded-xl" value={mappings.name} onChange={e => setMappings({...mappings, name: +e.target.value})}>
                  {rawExcelData[0]?.map((h, i) => <option key={i} value={i}>{h || `Sütun ${i}`}</option>)}
                </select>
              </div>
              <div><label className="text-[10px] font-black uppercase">Salon</label>
                <select className="w-full p-3 border rounded-xl" value={mappings.hall} onChange={e => setMappings({...mappings, hall: +e.target.value})}>
                  {rawExcelData[0]?.map((h, i) => <option key={i} value={i}>{h || `Sütun ${i}`}</option>)}
                </select>
              </div>
              <div><label className="text-[10px] font-black uppercase">Stant No</label>
                <select className="w-full p-3 border rounded-xl" value={mappings.booth} onChange={e => setMappings({...mappings, booth: +e.target.value})}>
                  {rawExcelData[0]?.map((h, i) => <option key={i} value={i}>{h || `Sütun ${i}`}</option>)}
                </select>
              </div>
            </div>
            <button onClick={finalizeImport} className="w-full py-4 bg-blue-600 text-white rounded-xl font-black uppercase">Verileri Aktar</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-[2rem] shadow-xl border border-slate-100">
          <h3 className="text-xl font-black mb-6">1. Plan Yükle (PDF/Resim)</h3>
          <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 text-center relative hover:border-blue-500 transition-all">
            <input
              type="file"
              accept="image/*,application/pdf"
              onClick={(event) => { event.currentTarget.value = ''; }}
              onChange={handleMapUpload}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <Upload className="mx-auto mb-4 text-slate-400" size={40} />
            <p className="font-bold text-slate-600 uppercase text-xs">Dosya Sürükleyin veya Seçin</p>
            {isProcessingMap && (
              <div className="absolute inset-0 bg-white/80 flex flex-col items-center justify-center rounded-2xl">
                <Loader2 className="animate-spin text-blue-600" size={28} />
                <p className="mt-3 text-[10px] font-bold uppercase text-slate-500">Plan isleniyor...</p>
              </div>
            )}
          </div>
          {pdfDoc && totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                onClick={() => handlePdfPageChange(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1 || isProcessingMap}
                className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-500">Sayfa</span>
                <select
                  value={currentPage}
                  onChange={(e) => handlePdfPageChange(Number(e.target.value))}
                  disabled={isProcessingMap}
                  className="px-3 py-2 border rounded-xl text-xs font-bold"
                >
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <span className="text-xs font-bold text-slate-400">/ {totalPages}</span>
              </div>
              <button
                onClick={() => handlePdfPageChange(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage === totalPages || isProcessingMap}
                className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
          {state.mapImage && <div className="mt-4 rounded-xl overflow-hidden border"><img src={state.mapImage} className="w-full" /></div>}
        </div>

        <div className="bg-white p-8 rounded-[2rem] shadow-xl border border-slate-100">
          <h3 className="text-xl font-black mb-6">2. Firma Listesi (Excel)</h3>
          <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 text-center relative hover:border-green-500 transition-all">
            <input
              type="file"
              accept=".xlsx"
              onClick={(event) => { event.currentTarget.value = ''; }}
              onChange={handleExcelUpload}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <Table className="mx-auto mb-4 text-slate-400" size={40} />
            <p className="font-bold text-slate-600 uppercase text-xs">Excel Dosyası Seçin</p>
            {isProcessingExcel && (
              <div className="absolute inset-0 bg-white/80 flex flex-col items-center justify-center rounded-2xl">
                <Loader2 className="animate-spin text-green-600" size={28} />
                <p className="mt-3 text-[10px] font-bold uppercase text-slate-500">Excel isleniyor...</p>
              </div>
            )}
          </div>
          {state.firms.length > 0 && <div className="mt-4 p-4 bg-green-50 rounded-xl text-green-700 font-bold text-xs uppercase">{state.firms.length} FİRMA YÜKLENDİ</div>}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
