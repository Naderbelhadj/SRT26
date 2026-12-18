# -*- coding: utf-8 -*-
"""Writes notes_fr.json (speaker notes of the deck) from script_data.SLIDES, with cumulative timestamps."""
import json
from script_data import SLIDES

def mmss(t): return f"{t//60:02d}:{t%60:02d}"
t, notes = 0, []
for _, d, txt in SLIDES:
    notes.append(f"[{mmss(t)} – {mmss(t+d)}]  {txt}")
    t += d
json.dump(notes, open('notes_fr.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(notes), 'notes, total', mmss(t))
