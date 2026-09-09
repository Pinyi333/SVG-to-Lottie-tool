# SVGMotion

把靜態 SVG 圖示變成動畫，並匯出成 **Lottie JSON、`.lottie` 封存檔、CSS、獨立 SVG，或 React / Vue 元件**。

[English](./README.md)

在你自己的機器上執行，可以當命令列工具，也可以當函式庫。檔案不會上傳——
解析、動畫與匯出全部在本機完成。
不想安裝的話，也有[瀏覽器版本](https://pinyi333.github.io/SVG-to-Lottie-tool/)。

```
上傳 SVG  →  選擇效果  →  預覽  →  匯出
                                    ├── Lottie JSON
                                    ├── .lottie 封存檔
                                    ├── CSS ＋ 標記
                                    ├── 獨立 .svg
                                    ├── React 元件
                                    └── Vue 元件
```

另外還有一個 **Lottie 遊樂場**：拖進任何 `.json` 或 `.lottie`，調整速度、方向、循環、尺寸與背景，
再複製 HTML、iframe、React 或 Vue 的嵌入程式碼。在第一個工作區做好的動畫可以直接送過去。

## 安裝

```bash
npm install -g svgmotion    # 命令列工具
npm install svgmotion       # 函式庫
```

## 命令列

```bash
svgmotion icon.svg -o icon.json                        # Lottie
svgmotion icon.svg --effect wipe --direction up -o icon.css
svgmotion icons/*.svg --effect fade --out-dir dist/    # 整個資料夾
svgmotion icon.svg --format react > Icon.tsx           # 或輸出到 stdout
```

不想安裝就跑一次：

```bash
npx svgmotion icon.svg -o icon.json
```

輸出格式跟著你寫入的副檔名走——`.json` 是 Lottie、`.lottie` 是封存檔，
`.css`、`.svg`、`.tsx`、`.vue` 各自對應——所以只有輸出到 stdout
或用特殊檔名時才需要 `--format`。

警告走 stderr、動畫走 stdout，所以重導向是安全的。`--strict` 會讓出現警告時
以非零狀態結束，這正是 CI 要的行為：有人改了圖稿導致圖示不再會動，
應該讓建置失敗，而不是安靜地送出去。

`svgmotion --help` 會列出所有選項。

## 同一個引擎，也可以當函式庫

命令列工具和網頁版都只是 [`svgmotion`](https://www.npmjs.com/package/svgmotion)
的使用者。這個 TypeScript 套件不綁定任何框架、不含 UI 相依，
可以直接用在建置腳本或伺服器上。

```ts
import { parseSvg, createSpec, createTrack, toLottie, toCss } from 'svgmotion';

const parsed = parseSvg(svgMarkup);

const spec = createSpec(parsed, { fps: 60 });
spec.tracks = [createTrack('tick', 'strokeDraw', { duration: 1.2 })];

const { animation, warnings } = toLottie(spec);
const { css, html } = toCss(spec);

// warnings 會列出這個格式承載不了的東西，請務必讀它。
for (const warning of warnings) console.warn(warning.message);
```

Node 環境沒有全域的 `DOMParser`，需要自己傳入。命令列工具用的是[`@xmldom/xmldom`](https://www.npmjs.com/package/@xmldom/xmldom)——比 jsdom 輕很多，也是套件實際帶的相依；任何提供 `getAttribute`、`children`、`attributes` 與 `removeChild` 的實作都可以：

```ts
import { JSDOM } from 'jsdom';
const { window } = new JSDOM();
const parsed = parseSvg(svgMarkup, { domParser: new window.DOMParser() });
```

## 匯出 `.lottie` 封存檔

`toDotLottie` 會把同一份動畫打包成 dotLottie 容器格式：一個 ZIP，裡面放 Lottie
JSON 與一份 manifest。值得改用它的理由就是那份 manifest——單純的 `.json` 沒有
地方記「這支動畫要循環播放」，所以每次嵌入都得再講一次，而且檔案一離開這個工具，
設定就消失了。

```ts
import { toDotLottie } from 'svgmotion';

const { file, filename, manifest } = toDotLottie(spec, { name: 'check' });
await writeFile(filename, file); // file 是 Uint8Array
```

JSON 會被 deflate 壓縮，一個圖示通常會縮到原本的二十分之一左右。封存檔是
**位元組層級可重現**的：每一筆項目都寫入固定時間戳，所以把產物一起 commit 的
建置腳本，只有在圖稿真的改變時才會看到 diff。

## 各效果可以匯出到哪些格式

不是每種動畫都能存活在每種格式裡，而且限制來自格式本身，不是這個工具。
Lottie 沒有「輸入事件」這個概念，所以 hover 與 scroll 動畫永遠不可能變成 Lottie，
只能是 CSS 與 JavaScript。把這件事講清楚，比匯出一個什麼都不會做的檔案好。

| 效果       | CSS            | SVG | Lottie                      | React | Vue |
| ---------- | -------------- | --- | --------------------------- | ----- | --- |
| 線條描繪   | ✅ dash offset | ✅  | ✅ Trim Paths               | ✅    | ✅  |
| 淡入       | ✅             | ✅  | ✅                          | ✅    | ✅  |
| 縮放       | ✅             | ✅  | ✅                          | ✅    | ✅  |
| 旋轉       | ✅             | ✅  | ✅                          | ✅    | ✅  |
| 彈跳       | ✅             | ✅  | ✅                          | ✅    | ✅  |
| 擦除       | ✅ `clip-path` | ✅  | ✅ 圖層遮罩                 | ✅    | ✅  |
| 滑入       | ✅ `translate` | ✅  | ✅ 位置關鍵格               | ✅    | ✅  |
| 循環／來回 | ✅             | ✅  | ✅                          | ✅    | ✅  |
| 路徑變形   | ✅ `d: path()` | ✅  | ✅ 形狀關鍵格               | ✅    | ✅  |
| Hover      | ✅ `:hover`    | ✅  | ❌ 無法表達                 | ✅    | ✅  |
| Scroll     | ✅ `view()`    | ❌  | ❌ 無法表達                 | ✅    | ✅  |
| 漸層填色   | ✅ `<defs>`    | ✅  | ⚠️ `gf`／`gs`，拉伸時為近似 | ✅    | ✅  |

## SVG 裡哪些內容會被保留

支援：`path`、`rect`、`circle`、`ellipse`、`line`、`polygon`、`polyline`、
巢狀 `g`、上述元素的 `transform`、單色填色與線條、線性與放射漸層、
`stroke-width`、`stroke-linecap`、`stroke-linejoin`、透明度、presentation 屬性與行內 `style`。

不會轉換，而且會以警告呈現而非默默丟掉：圖樣（pattern）、`clipPath` 與遮罩、
濾鏡、`text`、`image`、`use` 參照，以及 `<style>` 區塊。請先在設計工具裡把它們展平。

漸層在 CSS／SVG／React／Vue 匯出中完整保留——色標、`stop-opacity`、兩種座標系統、
`gradientTransform`、`href` 繼承都在。Lottie 本身有漸層，但只用兩個點描述，
因此被非正方形邊界框拉伸、或被 transform 傾斜的漸層在那裡是近似值，
`pad` 以外的 `spreadMethod` 也無法帶過去；兩者都會出現警告。
無法解析的 `url(#id)` 會退回它後面指定的顏色，與 SVG 的規定一致。

圓形與橢圓使用精確的四分之一圓貝茲曲線建構，而不是通用的 120 度弧線轉換，
半徑誤差因此從約 0.15% 降到 0.005% 以下。

## 安全性

上傳的 SVG 是不可信任的輸入，而且會被畫進頁面裡。在任何東西碰到 DOM 之前，
`parseSvg` 會移除 `<script>`、`<foreignObject>`、所有 `on*` 事件屬性，
以及任何不是本地片段或內嵌 data 圖片的 `href`。
應用程式內的預覽另外跑在 `sandbox=""` 的 iframe 裡，
所以產生出來的樣式表碰不到周圍的介面。

## 開發

需要 Node 20+ 與 pnpm 10+。

```bash
pnpm install
pnpm dev            # 啟動網頁
pnpm test           # 單元測試（核心套件共 111 個）
pnpm test:e2e       # 針對正式建置版本執行 Playwright 測試
pnpm typecheck
pnpm lint
pnpm build
```

Lottie 的輸出不只做 JSON 快照比對，還會實際載入 `lottie-web` 逐格播放驗證——
因為錯誤的屬性代碼可以通過所有快照測試，卻什麼都畫不出來。

## 參與貢獻

歡迎開 issue 與 pull request。[CONTRIBUTING.md](./CONTRIBUTING.md)
說明了專案結構，以及如何新增一個效果（通常只需要改一個檔案）。
標記 `good first issue` 的項目適合作為起點。

## 授權

[MIT](./LICENSE)
