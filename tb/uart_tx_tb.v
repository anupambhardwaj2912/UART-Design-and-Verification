
`timescale 1ns/1ps

module uart_tx_tb #(
    parameter integer CLK_FREQ = 50000000,
    parameter integer BAUD_RATE = 9600
);

    // Testbench input signals
    reg clk;
    reg rst;
    reg tx_start;
    reg [7:0] tx_data;

    // Testbench output signals
    wire tx;
    wire tx_busy;
    wire tx_done;

    // Instantiate UART transmitter using configurable parameters
    uart_tx #(
        .CLK_FREQ(CLK_FREQ),
        .BAUD_RATE(BAUD_RATE)
    ) uart_tx_inst (
        .clk(clk),
        .rst(rst),
        .tx_start(tx_start),
        .tx_data(tx_data),
        .tx(tx),
        .tx_busy(tx_busy),
        .tx_done(tx_done)
    );

    // Generate VCD waveform
    initial begin
        $dumpfile("uart_tx.vcd");
        $dumpvars(0, uart_tx_tb);
    end

endmodule
