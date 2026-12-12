# 動漫大亂鬥

3D 動漫風多人亂鬥網頁遊戲：一條命、掉下舞台就淘汰，場上會掉落 11 種道具，輸入同一組房間密碼就能和朋友連線（最多 8 人，可補電腦對手）。

## 五子棋
同一個伺服器也提供連線五子棋，網址是 `/gomoku/`（例如 `https://anime-brawl.onrender.com/gomoku/`）。兩人輸入同一組房間密碼對戰，也可以同一台輪流下或和電腦下。程式在 `gomoku/index.html` 和 `server/gomoku.js`，不需要 build。

## 森林守衛（雙人守塔）
網址是 `/tower/`（例如 `https://anime-brawl.onrender.com/tower/`）。兩人輸入同一組房間密碼，一起在同一張地圖蓋塔、守住 20 波怪物；也可以單人玩。4 種塔（弓箭、大砲、冰霜、雷電）各可升到 3 級，有簡單／普通／困難三種難度。程式在 `tower/sim.js`（遊戲邏輯，單人和伺服器共用）、`tower/index.html`、`server/tower.js`，不需要 build。

## 拳王對決（拳擊）
同一個伺服器也提供雙人連線拳擊對打，網址是 `/boxing/`（例如 `https://anime-brawl.onrender.com/boxing/`）。兩人輸入同一組房間密碼（不分大小寫）就會進同一間房開打，也可以打電腦（三種難度）或同一台鍵盤雙人。支援鍵盤和手機觸控。程式在 `boxing/index.html`、`boxing/sim.js`（遊戲邏輯，網頁和伺服器共用）和 `server/boxing.js`，不需要 build。

## 小兵大衝鋒（跑道小兵）
網址是 `/rush/`（例如 `https://anime-brawl.onrender.com/rush/`）。左右滑動帶領小兵隊伍，穿過藍色的加成門（+、×）讓人數變多、避開紅門（−、÷）、鋸片和尖刺坑，打倒擋路的敵兵，最後用人數推倒岩石大王。單人模式一關一關往上闖；雙人連線時兩人輸入同一組房間密碼（不分大小寫），在並排的兩條跑道上跑同一條賽道，比誰推倒大王且剩下的小兵最多，紫色「突襲門」可以抽三成小兵去對手的跑道偷襲。門上除了加減乘除，還有百分比、平方、開根號、先加再乘、先乘再減和要通過才揭曉的神秘門。跑道上可以撿武器（長劍、弓箭、盾牌、大鎚、炸彈），整隊換裝。關卡越高跑越快、壞門和機關越多、敵兵越大隊，岩石大王也越硬，還會丟石頭反擊。支援鍵盤（← →）、滑鼠拖曳和手機觸控。程式在 `rush/index.html` 和 `server/rush.js`，不需要 build。

## 啪！打蟑螂
網址是 `/roach/`（例如 `https://anime-brawl.onrender.com/roach/`）。蟑螂從四面八方爬向桌上的蛋糕，點螢幕（或滑鼠點）用手啪下去，打中會爆汁、腳和觸鬚、頭、半截身體一起噴飛，地上留下汁痕。蟑螂分小強（小隻很快）、普通、大隻（要打 3 下，每打一下掉腳、會生氣變快）和每 4 波出現一次的蟑螂王（要打 8 下）。連續打中有連擊加乘，一掌打死好幾隻有額外分數，揮空會嚇跑附近的蟑螂；第 2 波之後會出現藍白拖，撿到後幾秒內拍擊範圍變大、傷害加倍。蛋糕被吃光就結束，最高分記在瀏覽器裡。單人遊戲，程式只有 `roach/index.html`，不需要 build。

## 本機執行
```
npm install
npm run build
npm start        # 開 http://localhost:3000
```
開發畫面時可用 `npm run dev`（只有單機模式）。

## 免費部署到 Render
1. 把這個資料夾推到 GitHub。
2. 在 Render 選 New > Blueprint，選這個 repo，它會讀 `render.yaml` 自動建立免費 Web Service。
3. 部署完成後開啟 Render 給的網址，輸入一組房間密碼進入房間，朋友輸入同一組密碼就會進到同一間房。

免費方案閒置 15 分鐘會休眠，下次開啟要等大約一分鐘喚醒。

## 程式結構
- `src/sim.js`：遊戲邏輯（移動、攻擊、擊飛、道具），單機和伺服器共用。
- `src/render.js`：Three.js 卡通渲染、角色、道具、特效。
- `src/ai.js`：電腦對手。
- `src/main.js`：選單、大廳、單機迴圈、連線用戶端。
- `server/server.js`：Node.js + WebSocket 伺服器，房間與伺服器權威模擬。
- `server/gomoku.js`、`gomoku/index.html`：五子棋房間與網頁。
- `server/boxing.js`、`boxing/`：拳擊房間、遊戲邏輯與網頁。
- `server/rush.js`、`rush/index.html`：小兵大衝鋒的連線房間與網頁。
- `roach/index.html`：啪！打蟑螂（單人，純前端）。
