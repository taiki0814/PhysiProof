# foope repository working notes

Read `.agent/rules/architecture.md`, `tasks/todo.md`, and `tasks/lessons.md` before implementation. Preserve the running game rules, privacy and the supplied icon. The user authorizes routine commit/push/deployment without asking again; paid services, payment registration and store publication are not authorized.

## Android更新APKの引き継ぎ（2026-12-15完了）

通信復帰修正 `da59f35` を含む0.3.8（versionCode12）を学校PCで作成済み。ビルド元は `72e7b72`。Android8・15検証に合格し、既存鍵で署名した完全版は `output/android/foope-0.3.8.apk`。署名証明書・パッケージIDは従来版と一致する。実機の上書き更新とWi-Fi／モバイル切替は未検証。詳細は `docs/android-background-and-battle-operations.md`。

- 同じ修正を含む検証済みの同一署名APKがあれば、重複して作らず既存成果物を案内する。
- 次のネイティブ更新では現在の配布版よりversionCode/versionNameを上げ、そのソースから単体テストとassembleを行う。旧バージョンのCI試験APKを再利用しない。
- `.android-local/foope-pilot.keystore` と `.android-local/signing.json` の両方を確認する。欠けていれば新しい配布鍵を作らず、必要なものを報告する。鍵・パスワードをGit／Drive／チャット／ログへ出さない。
- 公式apksignerで署名、aaptでパッケージ・バージョンを照合し、新規・上書き更新共通の完全版1本とチェックサムを既存の非公開引き継ぎ先へ保存する。

## Home-PC handoff: automatic updates stopped

User instruction (2026-12-22): do not automatically update the handoff Drive. This replaces the2026-12-09 instruction. Do not rebuild or upload the handoff after routine development tasks. Preserve existing private files and archives. Perform the workflow below only when the user explicitly requests a handoff update. Routine commit/push/deployment remains authorized.

1. Finish checks, commit/push the requested changes and verify any production deployment first. Update `docs/home-pc-handoff.md` and the relevant specifications when behavior changes.
2. Write a brief sanitized update note with the request, final behavior, commit and checks. Keep previous sanitized chat records; never replace them with an empty archive. Do not include credentials, internal reasoning/tool logs, signing keys, local DBs or actual GPS records.
3. Run `python scripts/build-home-handoff.py --note <local-note-path>`. The script reads committed HEAD, redacts sensitive source settings, includes the verified current complete APK and checks the ZIP. On a new PC, obtain the existing private Drive ZIP and pass `--previous <zip-path>` to restore its sanitized chat records before rebuilding. Obtain a missing verified APK from the previous package; do not generate a new signing key to fill the package.
4. Use the connected Google Drive tools to replace the **existing** file IDs in `docs/handoff-drive.json` using `update_file(fileId=..., file_uri=...)`. Update the ZIP, guide, resumption prompt, manifest, checksum and latest update note. Stable file IDs preserve links. Do not create new public links, change sharing, or save Google credentials in Git. If the Drive connector is unavailable, retain the verified local package and report that cloud sync remains incomplete.
5. Read back Drive metadata. Compare remote ZIP size and MD5 with the local file; record the source commit and verification result in `tasks/todo.md`. A receipt-only documentation commit may use `[skip ci]` and does not require rebuilding the identical source package again.

When explicitly requested, these updates are performed by the coding agent, not a scheduled polling service. Application development uses a local checkout, not a live Git working tree on Drive. Signing secrets require a separate safe transfer for future native releases.
