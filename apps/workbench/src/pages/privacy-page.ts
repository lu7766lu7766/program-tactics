/**
 * 隱私權政策頁（`?view=privacy`）。內容依實際系統行為撰寫：
 * 前端在 Vercel（靜態網站，不收資料）；資料經 Google Apps Script 寫入站長的 Google 試算表。
 * 聯絡信箱由建置環境變數 VITE_CONTACT_EMAIL 帶入，程式碼裡不寫死。
 */

import { h, setChildren } from '../ui/dom';

export interface PrivacySection {
  title: string;
  /** 段落；以 `• ` 開頭的當成條列 */
  body: string[];
}

export function privacySections(contactEmail: string | null): PrivacySection[] {
  const contact = contactEmail
    ? `請寄信到 ${contactEmail}，並說明你的班級與顯示名稱，站長會人工核對後處理。`
    : '請洽任課老師轉交站長（本網站尚未設定聯絡信箱）。';
  return [
    {
      title: '一、我們收集哪些資料',
      body: [
        '登入班級後，系統只會收集下列資料：',
        '• Google 帳號的 email 與顯示名稱（登入時由 Google 提供，用來辨認你是誰）。',
        '• 匿名代號：加入班級時系統隨機給你的名字（例如「藍色獅鷲 #07」），同學之間的排行榜、對戰只會看到匿名代號，看不到你的 email 或本名。',
        '• 你提交的程式碼、測資結果、對戰摘要、出場單內容，以及提交時間與「貼上程式碼」的次數。',
        '不登入班級、只做「自由練習」時，不會送出任何資料。我們不使用任何追蹤器、廣告或分析服務。',
      ],
    },
    {
      title: '二、資料存放在哪裡',
      body: [
        '資料存放在站長自己的 Google 試算表，經由 Google Apps Script 寫入，不經過、也不存放在網頁代管服務（Vercel）上；網站本身只是靜態頁面，不會收到你的資料。',
        '登入使用 Google 的「Sign in with Google」。網站收到的是 Google 簽發的身分憑證，只用來向站長的後端換取登入狀態，不會另外保存。登入狀態只放在這個瀏覽器分頁，關掉分頁就失效。',
        '你的程式存檔與尚未送出的成績會暫存在這台電腦的瀏覽器裡（以帳號分開）；按「登出」時會一併清除。',
      ],
    },
    {
      title: '三、資料的用途',
      body: [
        '• 讓老師了解課堂進度、計算平時成績（測資通過數、出場單、提交紀錄）。',
        '• 老師批次結算對戰、產生匿名排行榜。',
        '• 發現異常（例如大量貼上程式碼）時，供老師了解學習狀況。',
        '資料只用於本課程，不會出售、出租或提供給其他第三方。',
      ],
    },
    {
      title: '四、保存期限',
      body: ['每學期結束後，老師會把該班封存。封存後的班級不能再加入或提交，資料不再增加，只供老師結算成績與備查，不會用在其他用途；你也可以依第五點提出申請，請站長提前刪除。'],
    },
    {
      title: '五、查詢、更正與刪除申請',
      body: [
        '你可以隨時請求查詢、更正，或刪除你的資料。目前沒有「自行刪除」的功能，需由站長人工處理。',
        contact,
      ],
    },
    {
      title: '六、給未成年學生與家長的說明',
      body: [
        '本課程的學生多數未滿 18 歲。我們只收集上課所需的最少資料，不會要求你提供住址、電話、照片或其他個人資訊。',
        '如果你未滿 18 歲，請在老師說明、並取得法定代理人（家長）同意後再使用 Google 帳號登入；家長也可以依第五點提出查詢或刪除申請。',
      ],
    },
  ];
}

export function renderPrivacyPage(root: HTMLElement, contactEmail: string | null): void {
  const sections = privacySections(contactEmail).map((s) =>
    h(
      'section',
      { class: 'privacy-section' },
      h('h2', { text: s.title }),
      ...groupBody(s.body),
    ),
  );
  setChildren(
    root,
    h(
      'main',
      { class: 'page privacy-page' },
      h('h1', { text: '隱私權政策' }),
      h('p', { class: 'muted', text: '戰棋程式課學生工作台' }),
      ...sections,
      h('p', {}, h('a', { href: './', text: '← 回到工作台' })),
    ),
  );
}

/** 連續的「• 」行包成同一個 ul，其他是 p */
function groupBody(lines: string[]): HTMLElement[] {
  const out: HTMLElement[] = [];
  let list: HTMLElement | null = null;
  for (const line of lines) {
    if (line.startsWith('• ')) {
      if (!list) {
        list = h('ul');
        out.push(list);
      }
      list.appendChild(h('li', { text: line.slice(2) }));
    } else {
      list = null;
      out.push(h('p', { text: line }));
    }
  }
  return out;
}
