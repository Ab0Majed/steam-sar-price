import json,unicodedata,re,sys
from pathlib import Path
from collections import defaultdict
data=json.loads(Path(sys.argv[1]).read_text(encoding="utf8"))
groups=defaultdict(list)
for gid,g in data["games"].items():
    key=unicodedata.normalize("NFKC",re.sub("[\u2122\u00ae]","",g["title"])).lower()
    key=" ".join(re.sub("[\u2018\u2019]","'",key).split())
    if not key: continue
    groups[key].append([int(gid),g["year"],g["main_story"],g["main_plus_sides"],g["completionist"],g["all_styles"],g["single_player"],g["co_op"],g["versus"]])
with (Path(__file__).parent/"backend/playtimes.tsv").open("w",encoding="utf8",newline="\n") as f:
    for key,rows in sorted(groups.items()):
        f.write(key+"\t"+json.dumps(rows,separators=(",",":"))+"\n")
    # The ID section follows the title section and reuses its numeric records.
    seen=set()
    for line in (Path(__file__).parent/"steam_mapping.tsv").read_text(encoding="utf8").splitlines():
        app,gid,kind=line.split("\t")
        assert app.isdigit() and app not in seen and kind in ("review","direct","base")
        assert (kind=="review" and gid=="-") or gid in data["games"]
        seen.add(app)
        f.write("@steam:"+app+"\t"+kind+":"+gid+"\n")
print(len(groups),len(seen))

# Keep the download tag and integrity checks in sync with the packaged snapshot.
import zlib
from datetime import datetime,timezone
backend=Path(__file__).parent/"backend"
version=json.loads((backend.parent/"plugin.json").read_text(encoding="utf8"))["version"]
payload=(backend/"playtimes.tsv").read_bytes()
checksum=zlib.adler32(payload)
main=backend/"main.lua"
line=f'local DATA_TAG, DATA_SIZE, SUM_A, SUM_B = "v{version}", {len(payload)}, {checksum & 65535}, {checksum >> 16}'
updated,count=re.subn(r'(?m)^local DATA_TAG, DATA_SIZE, SUM_A, SUM_B = .*$',line,main.read_text(encoding="utf8"))
if count!=1:
    raise RuntimeError("Cannot update the playtime snapshot metadata.")
# A changed snapshot gets a new release number, so an older download never replaces it.
if updated!=main.read_text(encoding="utf8"):
    stamp=datetime.now(timezone.utc).strftime("%Y%m%d%H")
    updated,count=re.subn(r'(?m)^local DATA_VERSION = \d+$','local DATA_VERSION = '+stamp,updated)
    if count!=1:
        raise RuntimeError("Cannot update the playtime data version.")
main.write_bytes(updated.encode("utf8"))
