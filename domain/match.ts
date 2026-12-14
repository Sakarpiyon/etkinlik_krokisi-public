export const cleanText = (value?: string): string => (value || '').toLowerCase().trim();

export const getFuzzyMatch = (ocr: string, excel: string): boolean => {
  const cOcr = cleanText(ocr).replace(/[^a-z0-9]/g, '');
  const cExcel = cleanText(excel).replace(/[^a-z0-9]/g, '');
  return cOcr === cExcel || cOcr.includes(cExcel) || cExcel.includes(cOcr);
};
