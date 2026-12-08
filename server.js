// 引入 Node.js 內建的 http 模組，用來建立 HTTP 伺服器
const http = require("http");
// 引入 Node.js 內建的 path 模組，用來安全處理檔案與資料夾路徑
const path = require("path");
// 引入 express 套件，用來提供靜態網頁服務
const express = require("express");
// 引入 socket.io 套件中的 Server 類別，用來處理即時雙向連線
const { Server } = require("socket.io");

// 建立 Express 應用程式實例
const app = express();
// 將 Express 應用程式包裝成標準的 HTTP 伺服器
const server = http.createServer(app);

// 讀取環境變數 PORT 作為伺服器埠號，若未設定則預設使用 3000
const PORT = Number(process.env.PORT) || 3000;
// 讀取環境變數 TEACHER_KEY 作為老師重置遊戲的密碼，若未設定則預設為 "teacher123"
const TEACHER_KEY = process.env.TEACHER_KEY || "teacher123";
// 讀取環境變數 ALLOW_ORIGIN 設定允許跨網域連線的網址（例如 GitHub Pages），未設定則允許所有來源 ("*")
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || "*";

// 設定遊戲常數：總題數為 6 題
const TOTAL_QUESTIONS = 6;
// 設定遊戲常數：暱稱最大長度為 12 個字
const MAX_NICKNAME_LENGTH = 12;
// 設定遊戲常數：角色編號合法範圍（0 到 20，可依你的角色數量調整）
const MIN_AVATAR_ID = 0;
const MAX_AVATAR_ID = 20;
// 設定遊戲常數：地圖座標合法範圍（避免惡意傳送超大或無效座標）
const MIN_COORD = -10000;
const MAX_COORD = 10000;

// 設定 Express 提供 public 資料夾內的靜態網頁檔案（HTML、JS、CSS、圖片等）
app.use(express.static(path.join(__dirname, "public")));

// 初始化 Socket.io 伺服器，並設定 CORS 跨網域來源規則
const io = new Server(server, {
  cors: {
    // 允許來自環境變數 ALLOW_ORIGIN（如 https://xinhuangouo.github.io）的連線請求
    origin: ALLOW_ORIGIN === "*" ? "*" : ALLOW_ORIGIN.split(",").map((url) => url.trim()),
    // 允許的 HTTP 請求方法
    methods: ["GET", "POST"]
  }
});

// 使用 Map 在記憶體中儲存所有線上玩家的資料（鍵為 socket.id，值為玩家物件）
const players = new Map();
// 記錄本局遊戲開始的伺服器時間戳記（毫秒）
let roundStartTime = Date.now();
// 記錄本局已完成全部 6 題的人數累計，用來決定完成順序（第 1 名、第 2 名...）
let finishedCount = 0;

// 輔助函式：檢查數值是否為有限數字，並將其限制在指定的最小值與最大值之間
function clampNumber(value, min, max, fallback = 0) {
  // 轉換為數字型別
  const num = Number(value);
  // 若不是合法的有限數字（例如 NaN 或 Infinity），則回傳預設值
  if (!Number.isFinite(num)) return fallback;
  // 將數值限制在 [min, max] 區間內並回傳
  return Math.min(Math.max(num, min), max);
}

// 輔助函式：清理並驗證玩家暱稱，確保為字串且最多 12 個字
function sanitizeNickname(rawName, fallbackId) {
  // 若傳入不是字串，先轉為空字串並去除前後空白
  const cleaned = typeof rawName === "string" ? rawName.trim() : "";
  // 若玩家未填寫暱稱，給予預設名稱
  if (!cleaned) {
    return `玩家_${String(fallbackId).slice(0, 4)}`;
  }
  // 使用 Array.from 依 Unicode 字元切割（避免表情符號或中文字被切半），並限制最多 12 個字
  return Array.from(cleaned).slice(0, MAX_NICKNAME_LENGTH).join("");
}

// 輔助函式：計算並產生最新的排行榜陣列（僅存在記憶體中）
function buildLeaderboard() {
  // 將所有線上玩家轉為陣列並進行排序
  return Array.from(players.values())
    .sort((a, b) => {
      // 第一順位：已全部答對（6 題）的玩家排在前面
      const aFinished = a.finishOrder !== null;
      const bFinished = b.finishOrder !== null;
      if (aFinished && bFinished) {
        // 若兩人都已完成，依照伺服器記錄的完成順序（數字越小越前面）排序
        return a.finishOrder - b.finishOrder;
      }
      // 只有其中一人完成時，完成者排在前面
      if (aFinished !== bFinished) {
        return aFinished ? -1 : 1;
      }
      // 第二順位：都尚未完成時，答對題數多者排在前面
      if (b.correctCount !== a.correctCount) {
        return b.correctCount - a.correctCount;
      }
      // 第三順位：答對題數相同時，「第一次就答對題數」多者排在前面
      if (b.firstTryCount !== a.firstTryCount) {
        return b.firstTryCount - a.firstTryCount;
      }
      // 第四順位：以上皆相同時，依加入時間先後排序
      return a.joinedAt - b.joinedAt;
    })
    .map((player, index) => ({
      // 名次（從 1 開始計算）
      rank: index + 1,
      // 玩家連線 ID
      id: player.id,
      // 玩家暱稱
      nickname: player.nickname,
      // 玩家角色編號
      avatarId: player.avatarId,
      // 目前答對題數
      correctCount: player.correctCount,
      // 第一次就答對題數
      firstTryCount: player.firstTryCount,
      // 完成順序（未完成則為 null）
      finishOrder: player.finishOrder,
      // 完成花費時間（毫秒，未完成則為 null）
      elapsedMs: player.elapsedMs
    }));
}

// 輔助函式：向所有連線中的客戶端廣播最新排行榜
function broadcastRank() {
  // 產生排序後的排行榜資料並發送 "rank" 事件
  io.emit("rank", buildLeaderboard());
}

// 監聽新的客戶端 Socket.io 連線事件
io.on("connection", (socket) => {
  // 在伺服器主控台印出新連線的玩家 ID
  console.log(`玩家已連線：${socket.id}`);

  // 1. 監聽玩家發送 "join" 事件（包含暱稱、角色編號）
  socket.on("join", (data = {}) => {
    // 檢查並限制暱稱長度最多 12 個字
    const nickname = sanitizeNickname(data.nickname, socket.id);
    // 檢查角色編號是否為整數且在合法範圍內
    const rawAvatar = Number.isInteger(Number(data.avatarId)) ? Number(data.avatarId) : 0;
    const avatarId = clampNumber(rawAvatar, MIN_AVATAR_ID, MAX_AVATAR_ID, 0);

    // 取得伺服器當下時間
    const now = Date.now();
    // 建立該玩家的狀態物件並存入記憶體 Map
    const playerState = {
      id: socket.id,
      nickname: nickname,
      avatarId: avatarId,
      x: 0,
      z: 0,
      facing: 0,
      correctCount: 0,
      firstTryCount: 0,
      finishOrder: null,
      finishedAt: null,
      elapsedMs: null,
      joinedAt: now
    };

    // 將玩家資料寫入 players 集合
    players.set(socket.id, playerState);
    // 回傳加入成功確認訊息與本局開始時間給該玩家
    socket.emit("joined", { id: socket.id, roundStartTime: roundStartTime });
    // 因為玩家名單有變化，廣播最新排行榜給所有人
    broadcastRank();
  });

  // 2. 監聽玩家發送 "move" 事件（包含 x、z 座標與面向角度 facing）
  socket.on("move", (data = {}) => {
    // 從記憶體取得該玩家資料，若尚未執行 join 則忽略
    const player = players.get(socket.id);
    if (!player) return;

    // 檢查並限制 x 座標在合法範圍內
    player.x = clampNumber(data.x, MIN_COORD, MAX_COORD, player.x);
    // 檢查並限制 z 座標在合法範圍內
    player.z = clampNumber(data.z, MIN_COORD, MAX_COORD, player.z);
    // 檢查面向數值（允許角度 -360~360 或方向代碼，限制在合理數值區間內）
    player.facing = clampNumber(data.facing, -360, 360, player.facing);
  });

  // 4. 監聽玩家發送 "progress" 事件（包含答對題數、第一次就答對題數）
  socket.on("progress", (data = {}) => {
    // 從記憶體取得該玩家資料，若尚未執行 join 則忽略
    const player = players.get(socket.id);
    if (!player) return;

    // 檢查「答對題數」必須是 0 到 6 之間的整數
    const validCorrect = clampNumber(Math.floor(Number(data.correctCount)), 0, TOTAL_QUESTIONS, player.correctCount);
    // 檢查「第一次就答對題數」必須是 0 到目前答對題數之間的整數
    const validFirstTry = clampNumber(Math.floor(Number(data.firstTryCount)), 0, validCorrect, player.firstTryCount);

    // 判斷數值是否真的有變化（避免重複送相同資料觸發多餘廣播）
    const hasChanged = validCorrect !== player.correctCount || validFirstTry !== player.firstTryCount;
    if (!hasChanged) return;

    // 更新玩家的答題進度
    player.correctCount = validCorrect;
    player.firstTryCount = validFirstTry;

    // 若玩家剛好達成「六題全對」，且尚未記錄過完成時間
    if (player.correctCount === TOTAL_QUESTIONS && player.finishOrder === null) {
      // 取得伺服器的精準當下時間（不信任客戶端時間，防止作弊）
      const serverNow = Date.now();
      // 完成順位加 1
      finishedCount += 1;
      // 記錄該玩家的完成順序（第幾位全對）
      player.finishOrder = finishedCount;
      // 記錄伺服器完成時間戳記
      player.finishedAt = serverNow;
      // 計算從本局開始（或玩家加入）到全對所花的毫秒數（確保不小於 0）
      const baseTime = Math.max(roundStartTime, player.joinedAt);
      player.elapsedMs = Math.max(0, serverNow - baseTime);
    }

    // 因為進度與排行榜有變化，立即廣播最新排行榜
    broadcastRank();
  });

  // 6. 監聽老師發送 "reset" 事件（需附上正確密碼才能清空開新一局）
  socket.on("reset", (data = {}) => {
    // 檢查傳入的密碼是否與環境變數 TEACHER_KEY 相符
    const inputKey = typeof data.key === "string" ? data.key : "";
    if (inputKey !== TEACHER_KEY) {
      // 若密碼錯誤，僅通知發送者驗證失敗，不執行重置
      socket.emit("resetError", { message: "老師密碼錯誤，無法重置遊戲。" });
      return;
    }

    // 重置本局的伺服器開始時間與完成人數計數器
    roundStartTime = Date.now();
    finishedCount = 0;

    // 清空所有線上玩家的答題成績與完成紀錄，但保留連線與角色位置
    for (const player of players.values()) {
      player.correctCount = 0;
      player.firstTryCount = 0;
      player.finishOrder = null;
      player.finishedAt = null;
      player.elapsedMs = null;
      player.joinedAt = roundStartTime;
    }

    // 通知所有玩家遊戲已由老師重置並開啟新一局
    io.emit("roundReset", { roundStartTime: roundStartTime });
    // 廣播歸零後的最新排行榜
    broadcastRank();
    console.log(`老師已驗證密碼並開啟新一局（時間：${new Date(roundStartTime).toISOString()}）`);
  });

  // 監聽玩家斷線事件
  socket.on("disconnect", () => {
    // 若該玩家存在於記憶體中，將其移除並更新排行榜
    if (players.has(socket.id)) {
      players.delete(socket.id);
      broadcastRank();
    }
    console.log(`玩家已離線：${socket.id}`);
  });
});

// 3. 每 0.1 秒（100 毫秒）定時把所有玩家的位置與基本資訊送給大家
setInterval(() => {
  // 若目前沒有任何玩家在線上，則跳過本次廣播以節省效能
  if (players.size === 0) return;

  // 整理所有線上玩家的位置與外觀資料陣列
  const allPositions = Array.from(players.values()).map((player) => ({
    id: player.id,
    nickname: player.nickname,
    avatarId: player.avatarId,
    x: player.x,
    z: player.z,
    facing: player.facing
  }));

  // 透過 "players" 事件廣播給所有連線中的玩家
  io.emit("players", allPositions);
}, 100);

// 啟動伺服器並監聽指定的 PORT
server.listen(PORT, () => {
  console.log(`多人遊戲伺服器已啟動：http://localhost:${PORT}`);
  console.log(`允許的跨網域來源 (ALLOW_ORIGIN)：${ALLOW_ORIGIN}`);
});