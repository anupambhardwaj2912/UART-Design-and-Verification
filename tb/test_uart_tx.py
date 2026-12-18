
import cocotb
from cocotb.clock import Clock
from cocotb.triggers import RisingEdge, Timer

CLK_PERIOD_NS = 20
CLKS_PER_BIT = 5208
BIT_PERIOD_NS = CLK_PERIOD_NS * CLKS_PER_BIT


@cocotb.test()
async def test_uart_transmission(dut):

    # Start continuous 50 MHz clock
    clock = Clock(dut.clk, CLK_PERIOD_NS, unit="ns")
    cocotb.start_soon(clock.start())

    # Reset
    dut.rst.value = 1
    dut.tx_start.value = 0
    dut.tx_data.value = 0

    for _ in range(3):
        await RisingEdge(dut.clk)

    dut.rst.value = 0
    await RisingEdge(dut.clk)

    # Request transmission
    test_data = 0xA5
    dut.tx_data.value = test_data
    dut.tx_start.value = 1

    await RisingEdge(dut.clk)
    dut.tx_start.value = 0

    dut._log.info("Transmission requested: 0x%02X", test_data)

    # Check start bit
    await Timer(BIT_PERIOD_NS // 2, unit="ns")
    assert int(dut.tx.value) == 0, "Start bit failed"
    dut._log.info("Start bit: PASS")

    # Check eight data bits
    for bit_index in range(8):
        await Timer(BIT_PERIOD_NS, unit="ns")

        expected_bit = (test_data >> bit_index) & 1
        actual_bit = int(dut.tx.value)

        assert actual_bit == expected_bit, (
            f"Data bit {bit_index} failed: "
            f"expected {expected_bit}, got {actual_bit}"
        )

        dut._log.info("Data bit %d: PASS", bit_index)

    # Check stop bit
    await Timer(BIT_PERIOD_NS, unit="ns")
    assert int(dut.tx.value) == 1, "Stop bit failed"
    dut._log.info("Stop bit: PASS")

    # Wait for completion
    for _ in range(CLKS_PER_BIT + 5):
        await RisingEdge(dut.clk)
        await Timer(1, unit="ns")

        if int(dut.tx_done.value) == 1:
            break

    assert int(dut.tx_done.value) == 1, "tx_done was not asserted"
    assert int(dut.tx_busy.value) == 0, "tx_busy should be LOW"

    dut._log.info("tx_done: PASS")
    dut._log.info("UART TRANSMISSION TEST PASSED")
