# UART and Digital Design Theory Notes

These notes capture the concepts covered before RTL implementation. They are introductory notes, not a substitute for the protocol and device specifications used in a production design.

## 1. Serial and parallel communication

**Parallel communication** transfers multiple bits at the same time over multiple data wires.

**Serial communication** transfers bits sequentially over a data path. It generally uses fewer data wires, but requires a timing method so the receiver knows when to sample each bit.

UART is a serial communication method.

## 2. UART: asynchronous serial communication

UART means Universal Asynchronous Receiver/Transmitter. A UART transmitter converts parallel data into a serial frame. A UART receiver reconstructs parallel data from a serial frame.

A basic connection between two devices is:

- Device A TX → Device B RX
- Device A RX ← Device B TX
- GND ↔ GND (common reference)

UART is called asynchronous because the data link does not carry a separate clock signal. Both ends must be configured for compatible communication settings, including baud rate and frame format.

## 3. UART 8N1 frame

The initial project uses 8N1:

- 8 data bits
- N = no parity
- 1 stop bit

The line is normally HIGH when idle. A frame begins with a LOW start bit, followed by eight data bits (LSB first), then a HIGH stop bit.

For a byte `8'b10110010`, the data-bit transmission order is:

`D0, D1, D2, D3, D4, D5, D6, D7` = `0, 1, 0, 0, 1, 1, 0, 1`.

The byte itself is not changed; only the order in which its bits are sent is LSB-first.

## 4. Baud rate and bit duration

Baud rate is the number of symbols transmitted per second. In this basic UART configuration, one symbol represents one bit, so baud rate numerically equals bits per second.

Bit duration:

`T_bit = 1 / baud_rate`

At 9600 baud:

`T_bit = 1 / 9600 ≈ 104.167 microseconds`

## 5. Clock frequency and clock period

A clock is a periodic digital signal used to coordinate sequential logic.

- Frequency (`f`) is the number of cycles per second, measured in hertz.
- Period (`T`) is the time for one complete cycle.
- Relationship: `T = 1/f`.

At 50 MHz:

`T_clk = 1 / 50,000,000 = 20 ns`

A rising edge is a transition from logic 0 to logic 1. A falling edge is a transition from logic 1 to logic 0.

In Verilog, `always @(posedge clk)` describes a procedural block triggered by a rising edge of `clk`.

## 6. Clock cycles per UART bit

For a simple integer clock divider:

`CLKS_PER_BIT = round(clock_frequency / baud_rate)`

For 50 MHz and 9600 baud:

`CLKS_PER_BIT = round(50,000,000 / 9600) = 5208`

The resulting actual baud rate is:

`50,000,000 / 5208 ≈ 9600.61 baud`

The receiver should detect the start bit and sample data near the center of each bit period. This provides tolerance to small timing differences.

## 7. SPI compared with UART

SPI means Serial Peripheral Interface. It is a synchronous serial interface. A common four-signal SPI connection uses:

- MOSI: Master Out, Slave In
- MISO: Master In, Slave Out
- SCLK: Serial Clock
- CS/SS: Chip Select / Slave Select

The SPI controller provides a clock to coordinate transfers. UART does not send a separate clock on its serial data connection.

SPI and UART are different protocols and have different framing and timing rules.

## 8. Concepts to study before RTL

- Combinational logic: outputs depend on current inputs.
- Sequential logic: state is stored and updated over time, commonly on a clock edge.
- Flip-flop/register: stores a bit or group of bits.
- Counter: register-based logic used to count clock cycles or events.
- Shift register: moves bits left or right, useful for parallel-to-serial and serial-to-parallel conversion.
- FSM (finite state machine): represents control behavior using a finite set of states and transitions.

## 9. Receiver design note

The external RX signal is asynchronous to the local system clock. A practical synchronous RTL receiver normally uses a synchronizer before state-machine and sampling logic. The design must also validate the start bit and check the stop bit.

## References to consult

- A UART peripheral or microcontroller datasheet for implementation-specific timing details.
- The Icarus Verilog documentation.
- The Cocotb documentation.
- The Verilog language reference used by your course or toolchain.
