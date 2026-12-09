# foope repository working notes

Read `.agent/rules/architecture.md`, `tasks/todo.md`, and `tasks/lessons.md` before implementation. Preserve the running game rules, privacy and the supplied icon. The user authorizes routine commit/push/deployment without asking again; paid services, payment registration and store publication are not authorized.

## Keep the home-PC handoff current

User instruction (2026-12-09): after each completed development task, automatically update the existing private handoff Drive files. This applies to future work in this repository too.

1. Finish checks, commit/push the requested changes and verify any production deployment first. Update `docs/home-pc-handoff.md` and the relevant specifications when behavior changes.
2. Write a brief sanitized update note with the request, final behavior, commit and checks. Keep previous sanitized chat records; never replace them with an empty archive. Do not include credentials, internal reasoning/tool logs, signing keys, local DBs or actual GPS records.
3. Run `python scripts/build-home-handoff.py --note <local-note-path>`. The script reads committed HEAD, redacts sensitive source settings, includes the verified current complete APK and checks the ZIP. On a new PC, obtain the existing private Drive ZIP and pass `--previous <zip-path>` to restore its sanitized chat records before rebuilding. Obtain a missing verified APK from the previous package; do not generate a new signing key to fill the package.
4. Use the connected Google Drive tools to replace the **existing** file IDs in `docs/handoff-drive.json` using `update_file(fileId=..., file_uri=...)`. Update the ZIP, guide, resumption prompt, manifest, checksum and latest update note. Stable file IDs preserve links. Do not create new public links, change sharing, or save Google credentials in Git. If the Drive connector is unavailable, retain the verified local package and report that cloud sync remains incomplete.
5. Read back Drive metadata. Compare remote ZIP size and MD5 with the local file; record the source commit and verification result in `tasks/todo.md`. A receipt-only documentation commit may use `[skip ci]` and does not require rebuilding the identical source package again.

These are task-completion updates by the coding agent, not a scheduled polling service. Application development uses a local checkout, not a live Git working tree on Drive. Signing secrets require a separate safe transfer for future native releases.
