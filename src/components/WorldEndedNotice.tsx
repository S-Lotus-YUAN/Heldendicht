/** 企劃已經到期時,給一般成員看的說明,取代新增/編輯表單。 */
export function WorldEndedNotice() {
  return (
    <div className="mt-4 max-w-xl rounded-lg border border-border bg-surface p-4 text-sm text-muted-foreground">
      <p>這個企劃已經到期,一般成員不能再新增或修改內容。需要更新的話,請聯絡主辦延長期限。</p>
    </div>
  );
}
