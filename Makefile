
# HDL language
TOPLEVEL_LANG = verilog

# Verilog source files
VERILOG_SOURCES = $(PWD)/rtl/uart_tx.v \
                  $(PWD)/tb/uart_tx_tb.v

# Simulation top module
TOPLEVEL = uart_tx_tb

# Cocotb test module
COCOTB_TEST_MODULES = test_uart_tx

# Python testbench directory
export PYTHONPATH := $(PWD)/tb:$(PYTHONPATH)

# Simulator
SIM = icarus

# Default UART configuration
UART_CLK_FREQ ?= 50000000
UART_BAUD_RATE ?= 9600

# Icarus Verilog compiler options
COMPILE_ARGS += -g2012
COMPILE_ARGS += -Puart_tx_tb.CLK_FREQ=$(UART_CLK_FREQ)
COMPILE_ARGS += -Puart_tx_tb.BAUD_RATE=$(UART_BAUD_RATE)

# Cocotb simulator Makefile
include $(shell cocotb-config --makefiles)/Makefile.sim
