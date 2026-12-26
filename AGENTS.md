# 健康圖庫

純靜態網站，由 GitHub Pages 從 `main` 分支的根目錄發布。推送到 `main` 後，網站會自動更新。

## 修改流程（Codex 與 Claude 共用）

1. 開始前先執行 `git pull --ff-only`。
2. 改完後 commit，再執行 `git push`。
3. 不要兩邊同時修改。

## 注意事項

- 這是公開 repo，不要放入密碼、金鑰或個人資料。
- commit 使用本 repo 已設定的 GitHub noreply email，不要改成私人信箱。
- 主題資料同時存在 `app.js` 和 `content.json`，網頁實際讀取 `app.js`，兩個檔案要一起改。
- 圖片放在 `assets/`，不要連到 Notion。
- 新增或移除主題、圖片時，更新 `index.html` 的數量。
- 更新網站檔案後，把 `sw.js` 的 `CACHE` 版本號加一；離線要用的新檔案也加進 `FILES`。
