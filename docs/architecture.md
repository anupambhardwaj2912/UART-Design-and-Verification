# UART Architecture — Initial Plan

## Top-level view

```text
             +------------------+
parallel --> | UART Transmitter | --> TX serial line
data         +------------------+          |
                                           | loopback / external link
             +------------------+          |
parallel <-- |  UART Receiver   | <-- RX serial line
data         +------------------+
```

## Transmitter responsibilities

Planned internal functions:
- Capture a byte when a valid start request is accepted.
- Generate a start bit.
- Shift or select data bits LSB first.
- Hold each bit for the configured bit period.
- Generate the stop bit.
- Indicate completion and return TX to idle HIGH.

## Receiver responsibilities

Planned internal functions:
- Synchronize the asynchronous RX input to the local clock.
- Detect a possible start bit.
- Confirm the start bit at an appropriate sampling point.
- Sample eight data bits near their bit centers.
- Check the stop bit.
- Present the received byte and a data-valid indication.

## Verification plan

- Transmitter frame format and bit order
- Transmitter bit timing
- Receiver start-bit detection
- Receiver data reconstruction
- Stop-bit handling
- Back-to-back frames where supported
- Reset behavior
- Loopback integration
- Randomized payloads
- Invalid or malformed frame behavior, as defined by the eventual RTL specification

Exact module ports and reset polarity will be documented when the RTL interface is designed.
