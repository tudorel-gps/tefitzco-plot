# Sample LTspice files

Real output of **LTspice 26.1.1 for Windows**, made in batch mode from the
netlists next to them. The tests in `tests/raw.test.ts` read every file.

| File | Made with | Contents |
|---|---|---|
| `rc_tran.raw` | `LTspice.exe -b rc_tran.cir` | RC charge, R = 1 kΩ, C = 1 µF, 5 V step, 5 ms; binary |
| `rc_tran_ascii.raw` | `LTspice.exe -b -ascii rc_tran_ascii.cir` | the same, ASCII |
| `rc_tran_double.raw` | `-b`, netlist has `.options numdgt=15` | the same, all values float64 (flag `double`) |
| `rc_tran_fastaccess.raw` | `LTspice.exe -FastAccess` on a copy of `rc_tran.raw` | the same, column-major (flag `fastaccess`) |
| `rc_ac.raw`, `rc_ac_ascii.raw` | `-b` / `-b -ascii` | RC low-pass, R = 1 kΩ, C = 1 µF, `.ac dec 50 1 100k`; complex |
| `rc_step.raw`, `rc_step_ascii.raw` | `-b` / `-b -ascii` | RC charge with `.step param R list 1k 2k 5k`, 10 ms |
| `rc_step.log` | written by LTspice with `rc_step.raw` | the `.step` values (they are not in the .raw file) |
| `divider_dc.raw`, `divider_dc_ascii.raw` | `-b` / `-b -ascii` | `.dc V1 0 5 0.01`, 1 kΩ/2 kΩ divider and a diode |
| `divider_op.raw` | `-b` | `.op`, 9 V across 1 kΩ + 2 kΩ |
| `rc_step10.raw` + `.log` | `-b` | RC charge with `.step param R 1k 10k 1k`: 10 runs, more than the 7 palette colours |
| `waves_tran.raw` | `-b` | 1 kHz sine (0.5 V offset, 1 V amplitude) and 1 kHz pulse 0 to 2 V, 25 % duty, 10 ms: known mean, RMS, frequency |
| `rlc_bandpass.raw` | `-b` | series RLC, output across R (10 mH, 1 µF, 100 Ω): two −3 dB points |
| `filters_sk_butter_ac.raw` | `-b` | Sallen-Key low-pass designed by Filter Studio (Butterworth, fc = 1 kHz, E12: 15k, 8.2k, 22n, 10n), ideal buffer, `.ac dec 20 10 100k`; exported to `tests/fixtures/plot-filters_sk_butter_ac.csv` |
| `divider47_dc.raw` | `-b` | `.dc V1 0 5 0.05`, 4.7 kΩ/2.2 kΩ divider, no load; exported to `tests/fixtures/plot-divider47_dc.csv` |
| `loop3.raw` | `-b` | loop gain 100 / ((1 + jf/1k)(1 + jf/10k)(1 + jf/100k)), buffered RC poles: gain and phase margins |

Two edits after LTspice wrote them, both outside the data:

- The `Title:` line held the full path of the netlist on the computer that
  made it; it was shortened to `* <netlist name>`. The rest of each file is
  untouched (`.gitattributes` keeps the bytes exactly, CRLF included).
- Lines with local paths were removed from `rc_step.log`.

LTspice refuses to convert complex (AC) files to FastAccess ("Can't convert
complex data files to Fast Access format"), so there is no AC FastAccess
sample.

To regenerate (Windows, LTspice installed in the default place):

```
"%LOCALAPPDATA%\Programs\ADI\LTspice\LTspice.exe" -b rc_tran.cir
"%LOCALAPPDATA%\Programs\ADI\LTspice\LTspice.exe" -b -ascii rc_tran_ascii.cir
```

The Title line of `filters_sk_butter_ac.raw` and `divider47_dc.raw` was
rewritten to `* <name>.cir`: LTspice writes the full local path of the
netlist there.
