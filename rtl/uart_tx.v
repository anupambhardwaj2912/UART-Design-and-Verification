
module uart_tx #(
    parameter CLK_FREQ = 50000000,
    parameter BAUD_RATE = 9600
)(
    input wire clk,
    input wire rst,

    input wire tx_start,
    input wire [7:0] tx_data,

    output reg tx,
    output reg tx_busy,
    output reg tx_done
);

    // Number of clock cycles required for one UART bit
    localparam integer CLKS_PER_BIT = CLK_FREQ / BAUD_RATE;
    localparam integer COUNTER_WIDTH = $clog2(CLKS_PER_BIT);

    // FSM state definitions
    localparam IDLE  = 2'b00;
    localparam START = 2'b01;
    localparam DATA  = 2'b10;
    localparam STOP  = 2'b11;

    // Internal registers
    reg [1:0] state;
    reg [7:0] data_reg;
    reg [2:0] bit_index;

    reg [COUNTER_WIDTH-1:0] baud_count;

    // Sequential logic
    always @(posedge clk) begin

        if (rst) begin
            state      <= IDLE;
            tx         <= 1'b1;
            tx_busy    <= 1'b0;
            tx_done    <= 1'b0;
            data_reg   <= 8'b0;
            bit_index  <= 3'b0;
            baud_count <= 0;
        end

        else begin

            // Default: done is a one-clock-cycle pulse
            tx_done <= 1'b0;

            case (state)

                // IDLE STATE
                IDLE: begin
                    tx         <= 1'b1;
                    tx_busy    <= 1'b0;
                    baud_count <= 0;
                    bit_index  <= 0;

                    if (tx_start) begin
                        data_reg <= tx_data;
                        tx       <= 1'b0;
                        tx_busy  <= 1'b1;
                        state    <= START;
                    end
                end

                // START BIT
                START: begin
                    tx_busy <= 1'b1;

                    if (baud_count < CLKS_PER_BIT - 1) begin
                        baud_count <= baud_count + 1'b1;
                    end

                    else begin
                        baud_count <= 0;
                        tx         <= data_reg[0];
                        data_reg   <= {1'b0, data_reg[7:1]};
                        bit_index  <= 0;
                        state      <= DATA;
                    end
                end

                // DATA BITS
                DATA: begin
                    if (baud_count < CLKS_PER_BIT - 1) begin
                        baud_count <= baud_count + 1'b1;
                    end

                    else begin
                        baud_count <= 0;

                        if (bit_index < 7) begin
                            tx        <= data_reg[0];
                            data_reg  <= {1'b0, data_reg[7:1]};
                            bit_index <= bit_index + 1'b1;
                        end

                        else begin
                            tx    <= 1'b1;
                            state <= STOP;
                        end
                    end
                end

                // STOP BIT
                STOP: begin
                    if (baud_count < CLKS_PER_BIT - 1) begin
                        baud_count <= baud_count + 1'b1;
                    end

                    else begin
                        baud_count <= 0;
                        tx         <= 1'b1;
                        tx_busy    <= 1'b0;
                        tx_done    <= 1'b1;
                        state      <= IDLE;
                    end
                end

                default: begin
                    state      <= IDLE;
                    tx         <= 1'b1;
                    tx_busy    <= 1'b0;
                    baud_count <= 0;
                end

            endcase
        end
    end

endmodule
