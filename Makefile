
TOPLEVEL_LANG = verilog

VERILOG_SOURCES = $(PWD)/rtl/uart_tx.v

TOPLEVEL = uart_tx
COCOTB_TEST_MODULES = test_uart_tx

export PYTHONPATH := $(PWD)/tb:$(PYTHONPATH)

SIM = icarus
COMPILE_ARGS += -g2012

include $(shell cocotb-config --makefiles)/Makefile.sim
