// React 幫 <textarea> 的 value 包了一層 getter/setter 來追蹤「目前的值跟
// 上次 render 時是否不同」(value tracker),直接用 `textarea.value = x`
// 賦值會繞過這層追蹤——uncontrolled textarea 看不出差異(本來就不受
// React 管),但 CONTROLLED textarea(例如 SiteSettingsForm 的即時預覽
// 欄位)的 onChange 不會被觸發,使用者會看到工具列按了按鈕、畫面上的
// textarea 卻沒反應。改用原生 prototype 上的 setter 呼叫,讓 React 的
// value tracker 也認為值變了,onChange 才會正常觸發。
/**
 * 把文字插入到 textarea 目前的游標位置(如果有選取範圍就取代選取的內容),
 * 插入後把游標移到插入內容的後面,並補發一個 input 事件讓其他監聽者
 * (React 的 controlled/uncontrolled textarea 都適用)知道值變了。
 */
export function insertTextAtCursor(textarea: HTMLTextAreaElement, text: string) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const newValue = textarea.value.slice(0, start) + text + textarea.value.slice(end);
  // 這個元件是 "use client",但函式本身可能在 SSR 模組初始化時就被 import,
  // 所以不能在模組頂層就去讀 window.HTMLTextAreaElement.prototype——延到
  // 呼叫當下(一定是瀏覽器環境,textarea 都已經存在了)才去拿原生 setter。
  const nativeValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    "value",
  )?.set;
  if (nativeValueSetter) {
    nativeValueSetter.call(textarea, newValue);
  } else {
    textarea.value = newValue;
  }
  const newPos = start + text.length;
  textarea.selectionStart = textarea.selectionEnd = newPos;
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}
