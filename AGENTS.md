# foope repository working notes

Read `.agent/rules/architecture.md`, `tasks/todo.md`, and `tasks/lessons.md` before implementation. Preserve the running game rules, privacy and the supplied icon. The user authorizes routine commit/push/deployment without asking again; paid services, payment registration and store publication are not authorized.

## 学校PCでの次の作業：Android更新APK

学校PCでユーザーから「Android更新APKを作って」と依頼されたら、この項目を実行する。現在の配布版は0.3.7（versionCode 11）。通信切断からの復帰修正は `da59f35` に入り、本番のWeb側の対応とAndroid 8・15のエミュレーター検証は完了している。

1. 未コミットの変更を確認し、上書きせずにGitHubの `main` を取り込む。`git merge-base --is-ancestor da59f35 HEAD` で修正が入っていることを確認する。修正を含む同一署名の配布版が既に作成済みなら、重複して作らず検証済みの成果物を案内する。
2. 学校PCの `.android-local/foope-pilot.keystore` と `.android-local/signing.json` がそろっていることを確認する。どちらかがなければ、配布用の鍵を新規生成せず、上書き更新版の作成に必要なものを報告する。鍵やパスワードをGit、Drive、チャット、ログに出さない。
3. `packages/mobile-native/android/runner/build.gradle` の `versionCode` を直近の配布版より大きくし、`versionName` も更新する。後続の配布がなければ0.3.8（versionCode 12）を使う。更新後のソースから `:runner:testDebugUnitTest :runner:assembleDebug` を実行し、そのAPKを `npm run android:package -- <ビルド済みAPKのパス>` で既存鍵により署名する。バージョン更新前のCI試験APKは再利用しない。
4. `apksigner verify --verbose --print-certs` で確認し、署名証明書のSHA-256を従来配布APKと照合する。パッケージID `com.physiproof.runner` とAPK内のバージョンも照合する。実機を使える場合は既存アプリを残したまま上書きし、Wi‑Fiとモバイル通信の切替後の計測復帰、終了、距離と領域の保存を確認する。実機がない場合は未検証と記録する。
5. 新規・上書き更新共通の完全版APKを1本と、SHA-256を既存の非公開配布先へ保存する。コードのバージョン更新と検証結果を記録し、以下の手順で引き継ぎDriveも更新する。完了後はこの「次の作業」を完了済みの記録に移す。

## Keep the home-PC handoff current

User instruction (2026-12-09): after each completed development task, automatically update the existing private handoff Drive files. This applies to future work in this repository too.

1. Finish checks, commit/push the requested changes and verify any production deployment first. Update `docs/home-pc-handoff.md` and the relevant specifications when behavior changes.
2. Write a brief sanitized update note with the request, final behavior, commit and checks. Keep previous sanitized chat records; never replace them with an empty archive. Do not include credentials, internal reasoning/tool logs, signing keys, local DBs or actual GPS records.
3. Run `python scripts/build-home-handoff.py --note <local-note-path>`. The script reads committed HEAD, redacts sensitive source settings, includes the verified current complete APK and checks the ZIP. On a new PC, obtain the existing private Drive ZIP and pass `--previous <zip-path>` to restore its sanitized chat records before rebuilding. Obtain a missing verified APK from the previous package; do not generate a new signing key to fill the package.
4. Use the connected Google Drive tools to replace the **existing** file IDs in `docs/handoff-drive.json` using `update_file(fileId=..., file_uri=...)`. Update the ZIP, guide, resumption prompt, manifest, checksum and latest update note. Stable file IDs preserve links. Do not create new public links, change sharing, or save Google credentials in Git. If the Drive connector is unavailable, retain the verified local package and report that cloud sync remains incomplete.
5. Read back Drive metadata. Compare remote ZIP size and MD5 with the local file; record the source commit and verification result in `tasks/todo.md`. A receipt-only documentation commit may use `[skip ci]` and does not require rebuilding the identical source package again.

These are task-completion updates by the coding agent, not a scheduled polling service. Application development uses a local checkout, not a live Git working tree on Drive. Signing secrets require a separate safe transfer for future native releases.
