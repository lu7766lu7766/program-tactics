# 單位 10 三層提示：Web App 排行榜與 XSS 防護

## 第一層：概念提示
GAS 不只可以操控試算表，只要寫一個名為 `doGet(e)` 的函式並部署成網頁應用程式，試算表就能搖身一變成公開排行榜網頁：
- **多條件排序（`Array.prototype.sort`）**：比較函式回傳負數表示前者排在前面、正數表示後者排在前面。可以依序比較「是否存活」、「剩餘血量高低」、「名稱字典順序」。
- **XSS 安全跳脫**：如果有人把單位名稱故意改成 `<script>alert(1)</script>`，直接塞進 HTML 字串就會被瀏覽器當成程式執行！因此所有來自試算表的動態文字都必須先替換 `&`、`<`、`>`、`"`、`'` 五個字元（而且 `&` 要第一個換，才不會重複跳脫）。
- **回傳網頁物件**：組合好的 HTML 字串不能直接 `return html`，要交給 `HtmlService.createHtmlOutput(...)` 包裝並用 `.setTitle(...)` 設定分頁標題。

## 第二層：虛擬碼
```text
函式 doGet(e, ss)：
  讀出「單位資料」第 2 列起所有單位並整理成物件陣列 units
  依序排序 units：
    1. '存活' 優先於非 '存活'
    2. hp 由高到低
    3. name 字典序由小到大

  定義 escapeHtml(text)：依序替換 & < > " ' 為 HTML 實體

  用迴圈把每個單位組裝成 <tr><td>...</td></tr>（動態值皆經 escapeHtml）
  組出含標題與 <table> 的完整 html 字串
  回傳 HtmlService.createHtmlOutput(html).setTitle('戰棋程式課排行榜')
```

## 第三層：填空引導
```js
  // ...排序與組裝 html 字串後：
  const html =
    '<!doctype html><html><head><meta charset="utf-8"><title>戰棋程式課排行榜</title></head><body>' +
    '<h1>戰棋程式課排行榜</h1>' +
    '<table><thead><tr><th>名次</th><th>名稱</th><th>陣營</th><th>HP</th><th>狀態</th></tr></thead><tbody>' +
    bodyRows +
    '</tbody></table></body></html>';

  return ______.setTitle('戰棋程式課排行榜'); // 提示：填入 HtmlService.createHtmlOutput(html)
```
