"""Post-process the generated deck: fade transitions on every slide, and the 3D videos
start automatically, muted, looping until the slide changes."""
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

TRANSITION = '<p:transition spd="slow"><p:fade/></p:transition>'


def timing(spids, dur_ms=8000):
    ids = iter(range(1, 1000))
    root, seq, outer, inner = next(ids), next(ids), next(ids), next(ids)
    effects = []
    for k, spid in enumerate(spids):
        e, c = next(ids), next(ids)
        node = "afterEffect" if k == 0 else "withEffect"
        effects.append(
            f'<p:par><p:cTn id="{e}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="{node}">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
            f'<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="{c}" dur="{dur_ms}" fill="hold"/>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>')
    media = []
    for spid in spids:
        m = next(ids)
        media.append(
            f'<p:video><p:cMediaNode vol="80000" mute="1"><p:cTn id="{m}" repeatCount="indefinite" fill="hold" display="0">'
            f'<p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cMediaNode></p:video>')
    return (f'<p:timing><p:tnLst><p:par><p:cTn id="{root}" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
            f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="{seq}" dur="indefinite" nodeType="mainSeq"><p:childTnLst>'
            f'<p:par><p:cTn id="{outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>'
            f'<p:cond evt="onBegin" delay="0"><p:tn val="{seq}"/></p:cond></p:stCondLst><p:childTnLst>'
            f'<p:par><p:cTn id="{inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
            + "".join(effects) +
            '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn>'
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
            + "".join(media) +
            '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>')


def main(src, dst):
    tmp = Path(tempfile.mkdtemp())
    with zipfile.ZipFile(src) as z:
        z.extractall(tmp)
    n_tr = n_vid = 0
    for f in sorted((tmp / "ppt" / "slides").glob("slide*.xml")):
        x = f.read_text(encoding="utf-8")
        if "<p:transition" in x or "<p:timing" in x:
            continue
        spids = []
        for pic in re.findall(r"<p:pic>.*?</p:pic>", x, flags=re.S):
            if "<a:videoFile" in pic:
                spids.append(re.search(r'<p:cNvPr id="(\d+)"', pic).group(1))
        add = TRANSITION + (timing(spids) if spids else "")
        anchor = "</p:clrMapOvr>" if "</p:clrMapOvr>" in x else "</p:cSld>"
        x = x.replace(anchor, anchor + add, 1)
        f.write_text(x, encoding="utf-8")
        n_tr += 1
        n_vid += len(spids)
    out = Path(dst)
    if out.exists():
        out.unlink()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        ct = tmp / "[Content_Types].xml"
        z.write(ct, "[Content_Types].xml")
        for p in sorted(tmp.rglob("*")):
            if p.is_file() and p != ct:
                arc = p.relative_to(tmp).as_posix()
                z.write(p, arc, compress_type=zipfile.ZIP_STORED if p.suffix in (".mp4", ".jpg", ".png") else zipfile.ZIP_DEFLATED)
    shutil.rmtree(tmp)
    print(f"{n_tr} slides with fade transitions, {n_vid} videos set to autoplay and loop -> {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
