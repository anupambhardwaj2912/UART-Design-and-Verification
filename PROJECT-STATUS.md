# UART Design and Verification — Project Status

**Project:** UART Transmitter Design and Verification
**Status:** Active Development
**Current Milestone:** Regression Testing Completed

## 1. Project Overview

This project implements and verifies a UART transmitter using Verilog RTL and Python-based Cocotb verification.

The project uses Icarus Verilog for simulation and includes a Flask-based dashboard for running simulations, viewing results, and inspecting UART waveforms.

## 2. Implemented Components

- UART transmitter RTL (`rtl/uart_tx.v`)
- Simulation wrapper (`tb/uart_tx_tb.v`)
- Cocotb verification testbench (`tb/test_uart_tx.py`)
- Configurable clock frequency and baud rate through the Makefile
- Icarus Verilog simulation
- Flask-based UART Verification Studio dashboard
- Simulation history tracking
- Regression campaign execution

## 3. Regression Testing Results

**Latest verified regression campaign: 20 December 2026**

| Metric                | Result |
| --------------------- | -----: |
| Configurations        |      5 |
| Total test executions |     30 |
| Passed                |     30 |
| Failed                |      0 |
| Skipped               |      0 |

All five configurations passed:

| Configuration | Baud Rate | Data |
| ------------- | --------: | ---- |
| R01           |      9600 | 0xA5 |
| R02           |     19200 | 0x3C |
| R03           |     38400 | 0x55 |
| R04           |     57600 | 0xAA |
| R05           |    115200 | 0xFF |

## 4. Technology Stack

- Verilog HDL
- Python
- Cocotb
- Icarus Verilog
- Flask
- HTML, CSS and JavaScript
- Git and GitHub

## 5. Upcoming Milestones

- [ ] Mutation testing
- [ ] Mutation detection analysis
- [ ] Functional coverage improvements
- [ ] Automated test reports
- [ ] CI workflow validation
- [ ] Final project documentation

## 6. Development Principle

Each milestone will be implemented, simulated, verified and documented before proceeding to the next stage.

The passing regression configuration will be preserved as the reference baseline for mutation testing.
