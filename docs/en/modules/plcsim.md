# PLCSim Advanced module (Windows)

[Documentation](../README.md) · [All modules](../README.md#modules) · **English** · [Français](../../fr/modules/plcsim.md)

Drives the S7-1500 virtual PLCs of **S7-PLCSIM Advanced** through its Simulation Runtime API (.NET
assembly `Siemens.Simatic.Simulation.Runtime.Api`), loaded by Windows PowerShell 5.1 in a background
process: no native module to compile. The API folder is detected automatically (latest version in
`C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\<version>`) or set in the module.

- Connection to the API (optionally when Sulfur starts): API version, Runtime Manager availability,
  network mode (Softbus or TCP/IP).
- **Several Runtime Managers at once**: the one of this PC and those of remote PCs (IP address or
  name, port opened in the PLCSIM Advanced control panel, 50000 by default), each connected,
  disconnected and reconnected on startup on its own. The instances of all of them are shown
  together; those of a remote PC are named "PC/name" ("PC:port/name" for a non-default port). The
  loss of a connection is reported without closing the others.
- **Without PLCSIM Advanced installed**: the module asks for the folder containing the API DLLs
  (copied from a PC where it is installed). The API is a native Windows library (C++/CLI): it cannot
  be loaded on Linux or macOS, where the module stays unavailable.
- **Instances**: creation (CPU type), power on / off, RUN / STOP, memory reset, deletion, IP address
  of each interface. The program is downloaded from TIA Portal.
- **Variables**: tag table of the downloaded program, as a filtered list or as a **tree** (data
  blocks, structures, arrays and arrays of structures expanded, at most 1024 elements per array), or
  addresses of the inputs, outputs and markers; **monitoring** of several instances, written from the
  list and published as points: a simulator flow can drive the inputs of the virtual PLC to simulate
  the process. Monitored variables are kept across restarts. The tag table read is shared by the
  Variables and Bulk tabs (dropped when the instance is powered off).
- **Bulk** (bulk edit): the tags whose name matches a **regular expression** (type filter, case)
  receive a value, which can reuse the captured groups (`$1`, `$<name>`), are inverted (Booleans) or
  incremented (numeric), in one request, after confirmation (Esc to cancel). Preview of current and
  new values, match highlighted, filters (to change, unchanged, skipped, written, errors).
  - **Undo** of the last bulk change (values read just before writing).
  - **All instances** (option): tags, addressed by name, are also written to every other powered-on
    instance on all connected PCs; Toggle and Add start from each instance's own value. Results are
    detailed per instance; undo covers them all.
  - **Presets**: expression, type, operation and value saved under a name.
  - **CSV**: "Name;DataType;Value" export of the selected tags, import of tag / value pairs
    (separator ; , or tab, optional header) to write.
  - **Help writing expressions**: clickable cheat sheet and examples, wildcard pattern
    (`Motor_*.Speed`) converted, pick of a block, structure, array or tag in the tree (numbers
    generalized as `(\d+)` if needed).
- Real-API test: `SULFUR_PLCSIM_LIVE=1 npm test` (creates, powers on and deletes a test instance).
