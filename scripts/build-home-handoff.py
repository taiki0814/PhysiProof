from pathlib import Path, PurePosixPath
import argparse, hashlib, json, re, subprocess, zipfile
from datetime import datetime, timezone, timedelta

parser=argparse.ArgumentParser(description='Build a private, credential-redacted home-PC handoff; upload via the connected Drive tools.')
parser.add_argument('--previous',type=Path,help='Previous verified Drive ZIP to restore sanitized chat records on a new PC')
parser.add_argument('--note',type=Path,help='Sanitized summary of the current completed work')
args=parser.parse_args()
root = Path(__file__).resolve().parents[1]
stage = root / '.android-local/home-handoff'
out = root / 'output/home-handoff'
out.mkdir(parents=True, exist_ok=True)
commit = subprocess.check_output(['git','rev-parse','HEAD'], cwd=root, text=True).strip()
if subprocess.run(['git','diff','--quiet','HEAD'],cwd=root).returncode:
    raise SystemExit('Commit tracked changes before packaging; the handoff must match committed HEAD.')
now=datetime.now(timezone(timedelta(hours=9)))
if args.previous:
    with zipfile.ZipFile(args.previous) as previous:
        assert previous.testzip() is None
        for item in previous.infolist():
            if '/チャット記録/' in item.filename:
                leaf=item.filename.split('/チャット記録/',1)[1]
                if item.is_dir():continue
                p=PurePosixPath(leaf)
                if p.is_absolute() or '..' in p.parts or len(p.parts)!=1 or p.suffix not in {'.md','.txt','.json'}:raise ValueError('Unsafe chat archive member')
                dest=stage/'chat-archive'/leaf
            elif item.filename.endswith('/関連リンク.txt'):dest=stage/'関連リンク.txt'
            else:continue
            if item.file_size>2_000_000:raise ValueError('Oversized archived note')
            dest.parent.mkdir(parents=True,exist_ok=True)
            if not dest.exists():dest.write_bytes(previous.read(item))
if not (stage/'chat-archive/収録範囲.json').is_file():
    raise SystemExit('Chat archive missing. Obtain the existing private Drive ZIP and pass --previous; never silently discard earlier chats.')
if args.note:
    note=args.note.read_text(encoding='utf-8-sig')
    if len(note)>100000:raise ValueError('Update note too large')
    (stage/'chat-archive'/f'更新_{now:%Y%m%d}_{commit[:7]}.md').write_text(note,encoding='utf-8')
tree = subprocess.check_output(['git','ls-tree','-r','-z',commit], cwd=root).split(b'\0')
entries = {}
excluded = []
redacted = []
def sha(b): return hashlib.sha256(b).hexdigest()
def put(name, data):
    p = PurePosixPath(name)
    assert not p.is_absolute() and '..' not in p.parts
    assert name not in entries
    entries[name] = data.encode('utf-8') if isinstance(data,str) else data
def sanitize(name, data):
    try: text = data.decode('utf-8')
    except UnicodeDecodeError: return data
    original = text
    text = re.sub(r'AIza[0-9A-Za-z_-]{35}', '[REDACTED_API_KEY]', text)
    text = re.sub(r'(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-proj-[A-Za-z0-9_-]{20,})','[REDACTED_TOKEN]',text)
    text = re.sub(r'-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----','[REDACTED_PRIVATE_KEY]',text)
    text = text.replace('admin123', '[REDACTED_OLD_CREDENTIAL]')
    if name.endswith(('wrangler.toml','.env.example','.dev.vars.example')):
        text = re.sub(r'(?im)^(\s*[A-Z0-9_]*(?:API_KEY|SECRET|PASSWORD|TOKEN)[A-Z0-9_]*\s*=)[^\r\n]*',r'\1 "" # excluded from portable snapshot',text)
    if text != original: redacted.append(name)
    return text.encode('utf-8')

legacy = {'presentation.pptx','presentation.pdf','presentation.html','presentation.md','SPEAKER_NOTES.md'}
for row in tree:
    if not row: continue
    header,path = row.split(b'\t',1)
    mode,kind,oid = header.decode().split()
    name = path.decode('utf-8')
    p = PurePosixPath(name)
    forbidden = any(part in {'.git','node_modules','.wrangler','.android-local','dist','build','.gradle'} for part in p.parts)
    forbidden |= bool(re.search(r'(?i)(?:^|/)(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?|signing\.json|local\.properties|credentials[^/]*|.*\.(?:keystore|jks|pem|p12|pfx|sqlite|sqlite3|db))$',name))
    if forbidden or mode=='120000' or name.endswith('.docx'):
        excluded.append(name); continue
    data = subprocess.check_output(['git','cat-file','blob',oid],cwd=root)
    target = '旧発表資料/'+name if name in legacy else 'source/PhysiProof/'+name
    put(target,sanitize(name,data))

report = json.loads((stage/'chat-archive/収録範囲.json').read_text(encoding='utf-8'))
for p in sorted((stage/'chat-archive').glob('*')):
    if p.is_file(): put('チャット記録/'+p.name,sanitize(p.name,p.read_bytes()))
update_notes=sorted((stage/'chat-archive').glob('更新_*.md'),key=lambda p:p.stat().st_mtime)
update_body=update_notes[-1].read_bytes() if update_notes else b''
put('02_最新の更新.txt',sanitize('update-note',f'収録元コミット：{commit}\n更新日時：{now.isoformat()}\n\n'.encode('utf-8')+update_body))
put('関連リンク.txt',(stage/'関連リンク.txt').read_bytes())
guide = (root/'docs/home-pc-handoff.md').read_text(encoding='utf-8')
readme = f'foope 開発引き継ぎ / 更新：{now:%Y年%m月%d日 %H:%M}（日本時間）\n\n最初にこのファイルを読んでください。\n\n'
readme += '収録：初回の関連5チャット（190ターン、ユーザー発言と最終回答436件。認証関連41発言の本文は非収録）と、その後の更新要約、ソース参照用スナップショット、仕様資料、完成版APK、アイコン原画、旧発表資料。画像添付・ツール実行ログ・認証情報・DB・署名鍵は含めません。\n'
readme += 'コードはGitHubをcloneして開発する方法を優先します。source/PhysiProofは秘密設定を除いたバックアップで、Git履歴がなく、設定・一部の旧認証例を置換しています。過去のチャットは当時の記録であり、現行仕様はこの資料と最新コードを優先します。\n'
readme += '本パッケージだけでCodexのチャット一覧を自動復元するものではありません。新しいチャットに01_再開用プロンプト.txtを貼って再開してください。\n'
readme += '旧発表資料/ は既存の発表ファイルの保全で、現在の全実装を反映した最新版ではありません。資料の原本は関連リンクも参照してください。\n\n'
readme += 'ソースの収録元コミット：'+commit+'\n\n'+guide
put('00_はじめに.txt',readme)
prompt=(root/'docs/continue-on-home-pc.txt').read_bytes()
put('01_再開用プロンプト.txt',prompt)
for p in sorted((root/'docs').glob('*')):
    if p.is_file(): put('仕様と検証資料/'+p.name,sanitize(str(p.relative_to(root)),p.read_bytes()))
for name in ['API.md','BATTLE_MAP_RULES.md','Codebase_Guide.md','README.md','README_TECH.md','PhysiProof_Architecture_DeepDive.md']:
    put('仕様と検証資料/'+name,sanitize(name,(root/name).read_bytes()))
gradle=(root/'packages/mobile-native/android/runner/build.gradle').read_text(encoding='utf-8')
version=re.search(r'versionName\s+[\'\"]([0-9.]+)[\'\"]',gradle).group(1)
apk = root/f'output/android/foope-{version}.apk'
apk_bytes = apk.read_bytes()
assert sha(apk_bytes)==apk.with_suffix('.apk.sha256').read_text(encoding='utf-8-sig').split()[0].lower(),'APK checksum mismatch'
put('Android/'+apk.name,apk_bytes)
put('Android/'+apk.name+'.sha256',sha(apk_bytes)+'  '+apk.name+'\n')
for p in sorted((root/'packages/frontend/public/brand').glob('*')):
    if p.is_file(): put('アイコン/'+p.name,p.read_bytes())

# Verify contents before compression; never package local secrets or real databases.
bad = re.compile(rb'AIza[0-9A-Za-z_-]{35}|-----BEGIN [^-]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-proj-[A-Za-z0-9_-]{20,}|admin123')
for name,data in entries.items():
    assert not re.search(r'(?i)\.(?:keystore|jks|pem|p12|pfx|sqlite|db)$',name),name
    if not name.endswith(('.apk','.pptx','.pdf','.png','.jpg','.jpeg','.webp','.ico')):
        assert not bad.search(data),'Sensitive value remains in '+name
manifest={'createdDateJST':now.isoformat(),'sourceCommit':commit,'repository':'https://github.com/taiki0814/PhysiProof','archiveScope':report,
          'privateCredentialsAndSigningKeysIncluded':False,'realDatabaseOrGpsExportsIncluded':False,
          'sourceSnapshotReferenceOnly':True,'sourceFilesWithValuesRedacted':redacted,'excludedTrackedFiles':excluded,
          'files':[{'path':name,'bytes':len(data),'sha256':sha(data)} for name,data in sorted(entries.items())]}
put('MANIFEST.json',json.dumps(manifest,ensure_ascii=False,indent=2))
put('SHA256SUMS.txt',''.join(sha(data)+'  '+name+'\n' for name,data in sorted(entries.items())))
zip_path=out/'foope-引き継ぎ-最新版.zip'
with zipfile.ZipFile(zip_path,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for name,data in sorted(entries.items()): z.writestr('foope_引き継ぎ/'+name,data)
with zipfile.ZipFile(zip_path) as z:
    assert z.testzip() is None
    for f in manifest['files']:
        assert sha(z.read('foope_引き継ぎ/'+f['path']))==f['sha256']
(out/'00_はじめに.txt').write_text(readme,encoding='utf-8-sig')
(out/'01_再開用プロンプト.txt').write_bytes(prompt)
(out/'02_最新の更新.txt').write_bytes(entries['02_最新の更新.txt'])
(out/'MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
(out/'foope-引き継ぎ-最新版.zip.sha256').write_text(sha(zip_path.read_bytes())+'  '+zip_path.name+'\n',encoding='utf-8')
print(json.dumps({'zip':str(zip_path),'bytes':zip_path.stat().st_size,'entries':len(entries),'sourceCommit':commit,'sha256':sha(zip_path.read_bytes()),'redactedSourceFiles':len(set(redacted)),'excludedFiles':len(excluded),'allEntryHashesVerified':True},ensure_ascii=False))
