# Sulfur — brag plan

**What it is:** a free, open-source desktop simulator for industrial and IT protocols (OPC UA, Modbus, Siemens S7, MQTT…).
**For whom:** automation engineers, SCADA/MES integrators, anyone who must test against machines they don't have yet.
**What sets it apart:** simulated servers *and* clients for industrial and IT protocols in one app, plus faults on demand.
**Angle:** You can't break a real plant to see if your software copes. Here you can.
**Hook:** "The plant isn't built yet." / "Break it anyway." — a live signal crosses the screen, then flatlines.
**Punchline:** "Break it here first."
**Tone:** polished with a dry streak. **Format:** 1920x1080, 30 fps, 22 s. **Music:** 120 BPM, 11 bars, every cut on a beat.
**Identity:** graphite #0a0c10 / #0f1218, sulfur yellow #ecc937, the app's own fonts and components.

| # | Time | Scene | On screen | Move |
|---|---|---|---|---|
| 1 | 0–4 s | Hook | "The plant isn't built yet." → "Break it anyway." | A sine signal draws itself; at 2 s it flatlines |
| 2 | 4–6 s | Reveal | Logo, "Sulfur", "A simulator for industrial protocols" | Flatline folds into the logo tile |
| 3 | 6–10 s | Start | Real OPC UA page. "Start a server. No hardware." → "Or start eight." | Cursor clicks Start; values run; other modules light up |
| 4 | 10–16 s | Break | Real fault row + real Trends chart. "Now freeze a sensor." → "Would your software notice?" | Click Activate; the temperature curve goes flat while the level keeps moving |
| 5 | 16–19 s | Automate | Real flow editor. "Or script the whole bad day." | Nodes and wires run |
| 6 | 19–22 s | Outro | "Break it here first." Logo, Windows · Linux · macOS, open source, GitHub URL | Hold |

**Data:** everything shown is replayed from a real run of the app with a demo configuration
("Boiler house", "Pump PLC"). The machine's host name and IP address are replaced by `plant-sim` and `192.0.2.10`.
The chart scene is a time-lapse of that run, the flow plays 1.5x faster, and the seven extra servers start closer together than they really did.

## Long cut (`brag-long.mp4`, 40 s, 20 bars)

0–4 hook · 4–6 logo · 6–10 start one, then eight servers · 10–14 "Eight endpoints. Zero machines." (Overview) · 14–20 frozen sensor ·
20–24 "Or unplug a PLC. For ten seconds." (the music cuts out for a beat) · 24–28 flow · 28–32 "22 modules, one shortcut." (Ctrl K) ·
32–36 "Speaks English. / Parle français." (dark to light) · 36–40 outro. Built with `work/make-long.py`.
