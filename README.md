# UART Design and Verification

A beginner-friendly VLSI portfolio project to design an **8N1 UART transmitter and receiver** in Verilog and verify the RTL using Cocotb and Icarus Verilog.

> **Project status:** Planning and learning stage. RTL implementation, simulation results, and verification coverage will be added as the project progresses. No completed test results are claimed yet.

## Design specification

| Parameter | Initial target |
|---|---|
| System clock | 50 MHz |
| Target baud rate | 9600 |
| Data width | 8 bits |
| Parity | None |
| Stop bits | 1 |
| Frame format | 8N1 |
| Bit order | LSB first |
| RTL language | Verilog |
| Verification | Python + Cocotb |
| Simulator | Icarus Verilog |
| Waveform viewer | GTKWave |
| CI | GitHub Actions |

For the initial integer divider:

`CLKS_PER_BIT = round(50,000,000 / 9600) = 5208`

The actual baud rate resulting from this divider is approximately 9600.61 baud. The RTL will make this divider configurable where practical.

## UART frame

An 8N1 frame consists of:
1. Idle line: logic HIGH
2. Start bit: logic LOW
3. Eight data bits, least-significant bit first
4. No parity bit
5. One stop bit: logic HIGH

## Planned architecture

- `uart_tx`: accepts a parallel byte and serializes it onto TX.
- `uart_rx`: detects a frame on RX and reconstructs a parallel byte.
- `uart_top`: integrates transmitter and receiver; a loopback path will be used for integration testing.

The receiver should synchronize its asynchronous input to the local clock and sample data near the center of each bit period. The design will be developed and verified incrementally.

## Repository layout

```text
UART-Design-and-Verification/
├── rtl/                  # Synthesizable Verilog RTL
├── tb/                   # Cocotb testbenches
├── sim/                  # Simulation Makefile and run instructions
├── docs/                 # Theory notes and architecture
├── .github/workflows/    # Continuous integration
├── README.md
└── .gitignore
```

## Development milestones

- [ ] Review UART framing, baud rate, and asynchronous communication
- [ ] Review clocks, registers, counters, shift registers, and FSMs
- [ ] Implement and simulate UART transmitter
- [ ] Verify transmitter with Cocotb
- [ ] Implement and simulate UART receiver
- [ ] Verify receiver with Cocotb
- [ ] Integrate TX and RX
- [ ] Run loopback and randomized tests
- [ ] Inspect waveforms and document results
- [ ] Add CI regression workflow
- [ ] Record final verification results and known limitations

## Getting started

Install the required tools on your machine:
- Python 3
- Icarus Verilog
- Cocotb
- GNU Make
- GTKWave (optional, for waveform viewing)
- Git

The RTL and testbench files are starter placeholders at this stage. Simulation targets will be enabled as the modules and testbenches are implemented.

## Learning and verification approach

Each milestone follows this sequence:

**Understand the concept → draw the architecture → write RTL → compile/simulate → verify with Cocotb → inspect waveforms → document findings.**

## License

No license has been selected yet. Add a license before distributing or accepting contributions.
