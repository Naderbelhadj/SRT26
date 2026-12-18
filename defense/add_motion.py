"""Post-process the generated deck: fade transitions on every slide; the 3D videos start
automatically, muted, looping until the slide changes. On a slide with a 3D story (videos named
story|<name>|<step>|tr|idle|<ms>), each click plays the next step: its transition fades in and plays
once, then the idle loop of that step takes over until the next click."""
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


def story_timing(vids):
    """vids: list of (spid, step, kind, ms) in z-order (tr0, idle0, tr1, idle1, ...)."""
    ids = iter(range(1, 10000))
    root, seq = next(ids), next(ids)
    by = {(st, kd): (sp, ms) for sp, st, kd, ms in vids}
    nsteps = max(st for _, st, _, _ in vids) + 1

    def vis(spid, node, delay, val, cls, preset, fade=0):
        e, c = next(ids), next(ids)
        anim = ""
        if fade:
            a = next(ids)
            anim = (f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{a}" dur="{fade}"/>'
                    f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>')
        return (f'<p:par><p:cTn id="{e}" presetID="{preset}" presetClass="{cls}" presetSubtype="0" fill="hold" grpId="0" nodeType="{node}">'
                f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>'
                f'<p:set><p:cBhvr><p:cTn id="{c}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
                f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>'
                f'</p:cBhvr><p:to><p:strVal val="{val}"/></p:to></p:set>{anim}</p:childTnLst></p:cTn></p:par>')

    def play(spid, node, delay, dur):
        e, c = next(ids), next(ids)
        return (f'<p:par><p:cTn id="{e}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="{node}">'
                f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>'
                f'<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="{c}" dur="{dur}" fill="hold"/>'
                f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>')

    groups = []
    for k in range(nsteps):
        tr, trms = by[(k, "tr")]
        idle, idlems = by[(k, "idle")]
        hand = trms + 150                       # the idle loop takes over just after the transition ends
        effs = []
        if k == 0:
            effs.append(play(tr, "afterEffect", 0, trms))
        else:
            effs.append(vis(tr, "clickEffect", 0, "visible", "entr", 10, fade=250))
            effs.append(play(tr, "withEffect", 0, trms))
            effs.append(vis(by[(k - 1, "idle")][0], "withEffect", 400, "hidden", "exit", 1))
        effs.append(vis(idle, "withEffect", hand, "visible", "entr", 1))
        effs.append(play(idle, "withEffect", hand, idlems))
        outer, inner = next(ids), next(ids)
        cond = (f'<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="{seq}"/></p:cond>'
                if k == 0 else '<p:cond delay="indefinite"/>')
        groups.append(f'<p:par><p:cTn id="{outer}" fill="hold"><p:stCondLst>{cond}</p:stCondLst><p:childTnLst>'
                      f'<p:par><p:cTn id="{inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
                      + "".join(effs) + '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>')
    media = []
    for sp, st, kd, ms in vids:
        m = next(ids)
        rep = ' repeatCount="indefinite"' if kd == "idle" else ""
        media.append(f'<p:video><p:cMediaNode vol="80000" mute="1"><p:cTn id="{m}"{rep} fill="hold" display="0">'
                     f'<p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>'
                     f'<p:tgtEl><p:spTgt spid="{sp}"/></p:tgtEl></p:cMediaNode></p:video>')
    return (f'<p:timing><p:tnLst><p:par><p:cTn id="{root}" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
            f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="{seq}" dur="indefinite" nodeType="mainSeq"><p:childTnLst>'
            + "".join(groups) +
            '</p:childTnLst></p:cTn>'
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
        spids, story = [], []
        for pic in re.findall(r"<p:pic>.*?</p:pic>", x, flags=re.S):
            if "<a:videoFile" in pic:
                m = re.search(r'<p:cNvPr id="(\d+)" name="([^"]*)"', pic)
                if m.group(2).startswith("story|"):
                    _, _, st, kd, ms = m.group(2).split("|")
                    story.append((m.group(1), int(st), kd, int(ms)))
                else:
                    spids.append(m.group(1))
        if story:
            # clicking on a story video must advance the sequence, not pause the video
            x = re.sub(r'(<p:cNvPr id="\d+" name="story\|[^"]*")><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr>', r"\1/>", x)
            add = TRANSITION + story_timing(story)
        else:
            add = TRANSITION + (timing(spids) if spids else "")
        anchor = "</p:clrMapOvr>" if "</p:clrMapOvr>" in x else "</p:cSld>"
        x = x.replace(anchor, anchor + add, 1)
        f.write_text(x, encoding="utf-8")
        n_tr += 1
        n_vid += len(spids) + len(story)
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
