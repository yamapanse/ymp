# YMP お小遣いアプリ 全体仕様・運用手順

最終更新: 2026-12-30

## 1. アプリの目的

家庭内のお手伝い実績とお小遣いを、親・子供のロールに分けて管理するWebアプリ。
子供は日々のお手伝いを記録し、親は子供、単価、実績、月次支給を管理する。

## 2. 技術構成

| 項目 | 構成 |
|---|---|
| Web | Next.js 14 App Router / React 18 / TypeScript |
| UI | Tailwind CSS / shadcn系コンポーネント |
| 認証・DB | Supabase Auth / PostgreSQL / RLS |
| ホスティング | Vercel（Production branch: `main`） |
| PWA | `@ducanh2912/next-pwa`、manifest、アイコン |
| 定期実行 | GitHub Actionsから6時間ごとにVercel APIを呼び出す |

```text
利用者のブラウザ
    ↓
Vercel / Next.js
    ├─ Middleware: セッション更新・ログイン制御
    ├─ Server Components / Server Actions
    └─ /api/keep-alive: 定期疎通専用API
              ↓
Supabase
    ├─ Auth
    └─ PostgreSQL（RLSで親・子供の権限を分離）

GitHub Actions ──6時間ごと──> /api/keep-alive ──SELECT──> Supabase
```

## 3. 主要ディレクトリ

```text
app/
├─ page.tsx                    ロール別の入口
├─ login/                      ログイン画面・処理
├─ child/                      子供向け画面
│  ├─ today/                   当日のお手伝い入力
│  ├─ bulk/                    今月のお手伝い一括入力
│  ├─ calendar/                月間カレンダー
│  └─ history/                 履歴
├─ parent/                     親向け画面
│  ├─ dashboard/               月次集計・支給処理
│  ├─ children/                子供アカウント管理
│  ├─ masters/                 お手伝い・単価管理
│  └─ records/                 実績確認
└─ api/
   ├─ keep-alive/route.ts      Supabaseスリープ防止
   └─ quote/route.ts           一言表示用API
lib/supabase/
├─ client.ts                   ブラウザ用クライアント
├─ server.ts                   Server Component/Action用
├─ admin.ts                    Service Role用（サーバー限定）
└─ database.types.ts           DB型定義
supabase/migrations/           スキーマ・RLSマイグレーション
scripts/                       保守スクリプト
.github/workflows/             GitHub Actions
middleware.ts                  認証・ルーティング保護
```

## 4. 認証と画面遷移

1. `middleware.ts`が通常のリクエストでSupabaseのユーザーを検証する。
2. 未ログインなら`/login`へ移動する。
3. ログイン後、`profiles.role`に従って次へ移動する。
   - `parent`: `/parent`
   - `child`: `/child/today`
4. `/api/keep-alive`はユーザーセッションを持たないため、middlewareのログイン判定を通さない。
   代わりにAPI自身がBearerトークンを検証する。

Service RoleクライアントはRLSを回避できる。`lib/supabase/admin.ts`をクライアント側へ
importしたり、Service Roleキーを`NEXT_PUBLIC_`変数に入れたりしないこと。

## 5. データモデル

### `profiles`

Supabase Authのユーザーと1対1のプロフィール。

- `role`: `parent`または`child`
- `base_allowance`: 子供の月額基本お小遣い
- Authユーザー作成時にトリガーで自動作成

### `chore_masters`

子供ごとのお手伝い名・単価・有効期間。

- 単価変更は旧行の`valid_to`設定と新行追加で履歴管理
- `is_active=false`は論理削除

### `chore_records`

日々のお手伝い実績。

- `child_id + chore_master_id + date`が一意
- 記録時点の単価を`unit_price_snapshot`へ保存
- 後日マスタ単価を変えても過去金額は変わらない

### `monthly_summaries`

子供・年月単位の支給確定情報。

- 基本額、お手伝い合計、総額をスナップショットとして保存
- `paid_at`が入ると支給済み
- 支給済み月について、子供は実績を変更できない

RLSの正式な定義は`supabase/migrations/`を参照する。初期ポリシーの再帰問題は
`20260324000001_fix_rls_recursion.sql`で修正済み。

## 6. 主な処理

### 子供のお手伝い保存

`app/child/today/actions.ts`の`saveChoreRecords`が担当する。

1. ログインユーザーを確認
2. 対象月が支給済みでないことを確認
3. チェック済み実績をupsert
4. チェックを外した実績を削除

### 子供の一括入力

「今日」と「月別」の間の「一括入力」で、日本時間の今月全日を行、お手伝いを列に表示する。
チェックで1回、プルダウンで0〜10回を選び、チェック解除または0回で削除する。
上部の「更新」で変更した欄だけを保存する。支給済み月は閲覧のみ。
既存の単価は維持し、新規入力はその日に有効なお手伝いに限る。

### 月次支給

`app/parent/dashboard/actions.ts`の`markAsPaid`が担当する。

親ダッシュボードと月次明細確認の初期表示月は、先月分が全ての子供について支給済みなら今月、
1人でも未支給なら先月とする。月選択後は選択した月を表示する。

1. 操作者が親であることを確認
2. 対象月の実績を集計
3. 現在の基本額を取得
4. `monthly_summaries`へ総額と`paid_at`をupsert

## 7. Supabaseスリープ防止

Supabase Freeプロジェクトが低利用で停止するのを防ぐため、GitHub Actionsから
6時間ごとに実際のDB問い合わせを行う。

### 実行フロー

1. `.github/workflows/keep-supabase-active.yml`がUTCの`17 */6 * * *`で起動
2. GitHub Secretsの`YMP_URL`へ`GET /api/keep-alive`を送信
3. `Authorization: Bearer <KEEP_ALIVE_SECRET>`を付加
4. APIがVercel環境変数の秘密値と比較
5. Service Roleクライアントで`profiles`を最大1件SELECT
6. 成功時は`200 {"ok":true}`、DB失敗時は`503`を返す

データの追加・更新は行わない。GitHub Actionsは通信エラーを最大3回再試行する。

### 必要な設定

| 設定場所 | 名前 | 内容 |
|---|---|---|
| GitHub Actions Secrets | `YMP_URL` | ProductionのURL。例: `https://example.vercel.app` |
| GitHub Actions Secrets | `KEEP_ALIVE_SECRET` | 十分に長いランダム値 |
| Vercel Production Environment Variables | `KEEP_ALIVE_SECRET` | GitHubと同じ値 |

秘密値はコード、ログ、Markdown、`.env`サンプルへ記載しない。変更した場合はGitHubと
Vercelを同時に更新し、Vercelを再デプロイする。

## 8. デプロイ手順

1. `main`へpushする。
2. VercelのDeploymentsで対象コミットが`Ready`かつ`Production`になったことを確認する。
3. 環境変数を変更した場合は、変更後に対象コミットをRedeployする。
4. GitHub Actionsの`Keep Supabase Active`を`Run workflow`で手動実行する。
5. `ping`ジョブが緑になれば完了。

ローカル確認:

```bash
npm install
npm run dev
npm run build
```

## 9. 障害対応

### 最初に見る場所

| 問題 | 最初に見る場所 |
|---|---|
| 定期実行が赤い | GitHub → Actions → Keep Supabase Active → 対象run → `ping` → `Query Supabase through the app` |
| 新コードが反映されない | Vercel → YMPプロジェクト → Deployments |
| APIや画面の実行時エラー | Vercel → 対象Deployment → Functions / Runtime Logs |
| DB、Auth、RLSの問題 | Supabase → Logs（Postgres / API / Auth） |
| 環境変数の有無 | Vercel → Settings → Environment Variables |
| GitHub定期実行の設定値 | GitHub → Settings → Secrets and variables → Actions |
| DB構造・ポリシー | `supabase/migrations/`とSupabase SQL Editor |

### Keep-aliveのHTTPエラー

| 症状 | 意味 | 対処 |
|---|---|---|
| `200` / `{"ok":true}` | 正常 | 対処不要 |
| `401 Unauthorized` | 秘密値なし、またはGitHubとVercelで不一致 | 両方の`KEEP_ALIVE_SECRET`を同じ値にし、Vercelを再デプロイ |
| `404` | 古いDeployment、または`YMP_URL`が別のDeploymentを参照 | Vercelで対象コミットとProductionドメインを確認し、`YMP_URL`を修正 |
| `503` | APIには到達したがSupabase SELECTが失敗 | Vercel Runtime LogsとSupabase API/Postgres Logsを確認 |
| `Could not resolve host` | URLのホスト名が不正 | `YMP_URL`の綴りとドメインを確認 |
| `URL rejected` | `YMP_URL`が空、またはURL形式でない | GitHub Secretを`https://...`形式で登録 |
| タイムアウト | VercelまたはSupabaseが応答しない | 両サービスの状態とログを確認し、手動再実行 |

ブラウザで`<YMP_URL>/api/keep-alive`を直接開くと、Bearerヘッダーがないため、
最新コードへ到達している場合は`Unauthorized`になる。`404`ならURLまたはDeploymentが違う。

### アプリ全体の問題

| 症状 | 主な確認点 |
|---|---|
| ログインできない | Supabase Auth Logs、ユーザー有無、URL/Anon Key、Cookie |
| ログイン後に誤った画面へ行く | `profiles.role`、`app/page.tsx`、ログインAction |
| 子供のデータが見えない | RLS、`profiles.role`、`child_id`、再帰修正migrationの適用状況 |
| お手伝いが保存できない | 支給済み月か、Vercel Runtime Logs、`chore_records`制約/RLS |
| 金額が合わない | `unit_price_snapshot`、対象年月、`monthly_summaries`、支給確定時点 |
| GitHubへpushしても反映されない | Vercel Git連携、Production Branch=`main`、対象commit hash |

## 10. 環境変数

値ではなく名前だけを管理する。

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `KEEP_ALIVE_SECRET`

環境によってSupabaseのPublishable Key名も存在する。実際にコードが参照する変数名を変更する場合は、
Vercel設定とローカル`.env.local`を同時に更新する。

## 11. 変更時の保守ルール

- DB変更はSupabase Dashboardだけで済ませず、migrationを追加する。
- `database.types.ts`をスキーマと同期する。
- 金額計算では過去単価のスナップショットを維持する。
- 親・子供の認可は画面表示だけでなく、Server ActionとRLSでも守る。
- keep-alive APIにDB内容を返さない。
- API、認証、テーブル、デプロイ方法を変更したら、この文書も更新する。

