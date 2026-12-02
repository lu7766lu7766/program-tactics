/** 匯出成績 CSV：檔名處理與觸發瀏覽器下載。 */

/** `grades-<classId>.csv`；classId 裡不適合當檔名的字元換成底線 */
export function gradesFileName(classId: string): string {
  const safe = classId.trim().replace(/[\\/:*?"<>|\u0000-\u001f\s]+/g, '_').replace(/^\.+/, '');
  return `grades-${safe === '' ? 'class' : safe}.csv`;
}

/** 加上 UTF-8 BOM，Excel 開啟中文才不會亂碼 */
export function withBom(csv: string): string {
  return csv.startsWith('﻿') ? csv : `﻿${csv}`;
}

/** 觸發下載。成功建立連結並點擊就回 true（瀏覽器是否真的放行下載無法得知）。 */
export function downloadCsv(fileName: string, csv: string, doc: Document = document): boolean {
  try {
    const blob = new Blob([withBom(csv)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}
