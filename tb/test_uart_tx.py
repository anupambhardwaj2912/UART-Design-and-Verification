
import os
import cocotb
from cocotb.clock import Clock
from cocotb.triggers import RisingEdge, Timer


# ==================================================
# 1. UART CONFIGURATION
# ==================================================

CLK_FREQ = int(os.getenv("UART_CLK_FREQ", "50000000"))
BAUD_RATE = int(os.getenv("UART_BAUD_RATE", "9600"))

CUSTOM_TEST_DATA = int(
    os.getenv("UART_TEST_DATA", "0xA5"),
    16
)

# Validate configuration
if CLK_FREQ <= 0:
    raise ValueError("Clock frequency must be positive")

if BAUD_RATE <= 0:
    raise ValueError("Baud rate must be positive")

if CLK_FREQ < BAUD_RATE * 2:
    raise ValueError(
        "Clock frequency must be at least twice the baud rate"
    )

if not 0 <= CUSTOM_TEST_DATA <= 0xFF:
    raise ValueError(
        "UART_TEST_DATA must be between 0x00 and 0xFF"
    )

# Calculate UART timing
CLKS_PER_BIT = CLK_FREQ // BAUD_RATE

# Clock period in picoseconds
CLK_PERIOD_PS = round(1_000_000_000_000 / CLK_FREQ)

if CLK_PERIOD_PS <= 0:
    raise ValueError(
        "Clock frequency is too high for picosecond resolution"
    )

BIT_PERIOD_PS = CLK_PERIOD_PS * CLKS_PER_BIT


# ==================================================
# 2. COMMON UART TRANSMISSION VERIFICATION
# ==================================================

async def run_uart_test(dut, test_data):

    dut._log.info("------------------------------------")
    dut._log.info("UART TRANSMITTER VERIFICATION")
    dut._log.info("------------------------------------")

    dut._log.info("Clock frequency: %d Hz", CLK_FREQ)
    dut._log.info("Baud rate: %d bps", BAUD_RATE)
    dut._log.info("Clock cycles per bit: %d", CLKS_PER_BIT)
    dut._log.info("Clock period: %d ps", CLK_PERIOD_PS)

    dut._log.info("Test data: 0x%02X", test_data)

    # --------------------------------------------------
    # 1. Generate configurable clock
    # --------------------------------------------------

    clock = Clock(
        dut.clk,
        CLK_PERIOD_PS,
        unit="ps"
    )

    cocotb.start_soon(clock.start())

    # --------------------------------------------------
    # 2. Initialize inputs
    # --------------------------------------------------

    dut.rst.value = 1
    dut.tx_start.value = 0
    dut.tx_data.value = 0

    # --------------------------------------------------
    # 3. Apply reset
    # --------------------------------------------------

    for _ in range(3):
        await RisingEdge(dut.clk)

    dut.rst.value = 0

    await RisingEdge(dut.clk)
    await Timer(1, unit="ps")

    # --------------------------------------------------
    # 4. Verify UART idle state
    # --------------------------------------------------

    assert int(dut.tx.value) == 1, (
        "UART idle state failed"
    )

    assert int(dut.tx_busy.value) == 0, (
        "UART busy during idle"
    )

    dut._log.info("Idle state: PASS")

    # --------------------------------------------------
    # 5. Request transmission
    # --------------------------------------------------

    dut.tx_data.value = test_data
    dut.tx_start.value = 1

    await RisingEdge(dut.clk)
    await Timer(1, unit="ps")

    dut.tx_start.value = 0

    dut._log.info(
        "Transmission requested: 0x%02X",
        test_data
    )

    # --------------------------------------------------
    # 6. Verify start bit
    # --------------------------------------------------

    await Timer(
        BIT_PERIOD_PS // 2,
        unit="ps"
    )

    assert int(dut.tx.value) == 0, (
        "Start bit failed"
    )

    dut._log.info("Start bit: PASS")

    # --------------------------------------------------
    # 7. Verify 8 data bits (LSB first)
    # --------------------------------------------------

    for bit_index in range(8):

        await Timer(
            BIT_PERIOD_PS,
            unit="ps"
        )

        expected_bit = (
            test_data >> bit_index
        ) & 1

        actual_bit = int(dut.tx.value)

        assert actual_bit == expected_bit, (
            f"Data bit {bit_index} failed for "
            f"0x{test_data:02X}: "
            f"expected {expected_bit}, "
            f"got {actual_bit}"
        )

        dut._log.info(
            "Data bit %d: PASS (value=%d)",
            bit_index,
            actual_bit
        )

    # --------------------------------------------------
    # 8. Verify stop bit
    # --------------------------------------------------

    await Timer(
        BIT_PERIOD_PS,
        unit="ps"
    )

    assert int(dut.tx.value) == 1, (
        "Stop bit failed"
    )

    dut._log.info("Stop bit: PASS")

    # --------------------------------------------------
    # 9. Wait for transmission completion
    # --------------------------------------------------

    for _ in range(CLKS_PER_BIT + 5):

        await RisingEdge(dut.clk)
        await Timer(1, unit="ps")

        if int(dut.tx_done.value) == 1:
            break

    # --------------------------------------------------
    # 10. Verify completion signals
    # --------------------------------------------------

    assert int(dut.tx_done.value) == 1, (
        "tx_done was not asserted"
    )

    assert int(dut.tx_busy.value) == 0, (
        "tx_busy should be LOW"
    )

    dut._log.info("tx_done: PASS")
    dut._log.info("tx_busy: PASS")

    dut._log.info("------------------------------------")
    dut._log.info(
        "UART TEST PASSED FOR DATA: 0x%02X",
        test_data
    )
    dut._log.info("------------------------------------")


# ==================================================
# 3. STANDARD REGRESSION TESTS
# ==================================================

@cocotb.test()
async def test_uart_00(dut):
    """Test transmission of 0x00."""
    await run_uart_test(dut, 0x00)


@cocotb.test()
async def test_uart_FF(dut):
    """Test transmission of 0xFF."""
    await run_uart_test(dut, 0xFF)


@cocotb.test()
async def test_uart_55(dut):
    """Test transmission of 0x55."""
    await run_uart_test(dut, 0x55)


@cocotb.test()
async def test_uart_AA(dut):
    """Test transmission of 0xAA."""
    await run_uart_test(dut, 0xAA)


@cocotb.test()
async def test_uart_A5(dut):
    """Test transmission of 0xA5."""
    await run_uart_test(dut, 0xA5)


# ==================================================
# 4. CUSTOM USER DATA TEST
# ==================================================

@cocotb.test()
async def test_uart_custom_data(dut):
    """Test transmission of user-configured data."""
    await run_uart_test(
        dut,
        CUSTOM_TEST_DATA
    )
