# Repository guidance

このリポジトリで調査・設計・実装を行うAIエージェントは、作業前に
[`SYSTEM_SPEC.md`](./SYSTEM_SPEC.md) を読むこと。

- 実装と仕様書が食い違う場合は、実装を確認したうえで仕様書も同時に更新する。
- 認証、データ構造、デプロイ、定期実行を変更した場合は、障害対応手順も更新する。
- `.env.local`、GitHub Secrets、Vercel環境変数の値を表示・コミットしない。

