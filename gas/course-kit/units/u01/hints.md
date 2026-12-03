# 單位 1 三層提示：第一個 function 與 Logger

## 第一層：概念提示
在 Google Apps Script（GAS）中，**函式（`function`）**就像一個「可以重複執行的按鈕動作」。
- `Logger.log(內容)` 會在執行紀錄（下方「執行紀錄」視窗）印出文字，幫助我們確認程式真的有跑到。
- `return 內容` 會把結果交還給呼叫它的程式（例如老師的 `runTests('u01')`）。

## 第二層：虛擬碼
```text
定義函式 helloHero()：
  在執行紀錄印出 "主將已就緒！"
  回傳 "主將已就緒！"
```

## 第三層：填空引導
```js
function helloHero() {
  Logger.log('______'); // 提示：單引號內填入 主將已就緒！
  return '______';      // 提示：同樣填入 主將已就緒！
}
```
> 寫完後別忘記按 `Ctrl+S`（Mac 為 `Cmd+S`）存檔，再執行 `runTestsU01` 檢查「測資／戰報」分頁！
