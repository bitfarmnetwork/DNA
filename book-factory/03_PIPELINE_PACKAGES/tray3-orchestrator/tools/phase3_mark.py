#!/usr/bin/env python3
"""Mark phase3 plan items done after MD5 verification.
stdin lines: <rel> <drive_id> <drive_md5>
Refuses to mark an item whose Drive md5 differs from the planned md5."""
import json, sys, datetime
p = '.drive-sync-plan.json'
d = json.load(open(p))
idx = {i['rel']: i for i in d['phase3']['items']}
ok = bad = 0
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
for line in sys.stdin:
    if not line.strip():
        continue
    rel, did, md5 = line.split()
    it = idx[rel]
    if it['md5'] != md5:
        print('MD5 MISMATCH', rel, it['md5'], md5); bad += 1; continue
    it.update(status='done', drive_id=did, drive_md5=md5, verified_at=now)
    it.pop('drive_id_reserved', None)
    ok += 1
json.dump(d, open(p, 'w'), indent=2); open(p, 'a').write('\n')
items = d['phase3']['items']
print(f'marked {ok}, mismatches {bad}; done {sum(i["status"]=="done" for i in items)}/{len(items)}')
sys.exit(1 if bad else 0)
